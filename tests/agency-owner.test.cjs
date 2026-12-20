// Run with Node 24+. No production credentials, mail or customer records.
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs'),{stripTypeScriptTypes}=require("node:module");
const source=file=>fs.readFileSync(file,"utf8");
const front=source('owner.js').replace(/init\(\);\s*$/,'');
const edge=source('supabase/functions/agency-owner/index.ts').replace(/^import .*;$/gm,'');
test('IST dates, manual contacts, rebooking, cancellation, spam and campaign grouping',()=>{
  const {summary,flatten,stamp,pct}=vm.runInNewContext(front+';({summary,flatten,stamp,pct})');
  const now=Date.parse('2026-12-20T00:03:00+05:30');
  assert.equal(stamp(now),'2026-12-20T00:03');
  assert.equal(pct(0,0),'—');
  const leads=flatten({enquiries:[1,2,3,4].map(id=>({id,received_at:new Date(now-(id===4?86400000:0)),utm_campaign:'gbp_02_kitchen'})),
    tracking:[{id:1,stage:'booked',channel:'website',appointment:'2026-12-20T08:00:00Z'},{id:2,stage:'cancelled',channel:'website'},{id:3,stage:'test',channel:'website'},{id:5,channel:'phone',created_at:new Date(now),stage:'new'}]});
  const a=summary(leads,1,now);assert.equal(a.valid.length,3);assert.equal(a.booked,1);assert.equal(a.groups.get('gbp_02_kitchen')[0],2);
  assert.equal(pct(a.booked,a.valid.length),'33.3%');
  leads.find(x=>x.id===1).appointment=new Date(now+3600000);
  assert.equal(summary(leads,1,now).booked,1);
  leads.find(x=>x.id===1).stage='cancelled';
  assert.equal(summary(leads,1,now).booked,0);
  assert.equal(summary(leads,0,now).valid.length,4);
});
test('no optional activity until permission; calls and WhatsApp never count as bookings',()=>{
  const calls=[],listeners={};
  const ctx={location:new URL("https://digitalavalokan.com/contact?utm_source=google&utm_campaign=gbp_01_followup"),
    URL,URLSearchParams,performance:{getEntriesByType:()=>[]},
    localStorage:{getItem:()=>"decline",setItem(){}},sessionStorage:{setItem(){},removeItem(){}},
    document:{cookie:"",referrer:"",querySelector:()=>null,head:{append(){}},createElement:()=>({}),
      addEventListener:(name,l)=>(listeners[name]??=[]).push(l)},window:{},
    fetch:async (url,opts)=>calls.push(JSON.parse(opts.body))};
  vm.runInNewContext(source("analytics.js"),ctx);
  const hit=(selector,data)=>{for (const l of [...listeners.click]) l({target:{closest:q=>q===selector?{dataset:data}:null}})};
  hit("a[data-event]",{event:"agency_call_click"});assert.equal(calls.length,0);
  hit("button[data-consent]",{consent:"allow"});
  for (const event of ["agency_whatsapp_click","agency_call_click","google_review_click","salessetu_demo_click"])hit("a[data-event]",{event});
  hit("button[data-consent]",{consent:"decline"});hit("a[data-event]",{event:"agency_call_click"});
  assert.deepEqual(calls.map(c=>c.event),["landing","whatsapp","call"]);assert(calls.every(x=>x.channel==="gbp"&&x.action==="count"));
});
test('server rejects anonymous, wrong-account or unverified sessions and checks booking updates',async()=>{
  const requests=[];
  let handle;
  const ctx={recordBooking:async()=>{},EdgeRuntime:{waitUntil(){}},URL,Response,TextDecoder,createRemoteJWKSet:()=>({}),
    jwtVerify:async(k,j,opts)=>{
      assert.equal(opts.algorithms.join(','),'RS256');assert(opts.audience.endsWith('.apps.googleusercontent.com'));
      if(k==="invalid") throw Error();
      return {payload:{email:k==="other"?"wrong@example.org":"owner@example.org",email_verified:k!=="unverified"}};
    },Deno:{env:{get:()=>"fixture"},serve:f=>handle=f},
    fetch:async(url,opts)=>{if(url.includes("/agency_owner_access?"))return Response.json([{mailbox:"owner@example.org"}]);requests.push([url,opts]);return Response.json([{id:'fixture'}])}};
  vm.runInNewContext(stripTypeScriptTypes(edge),ctx);
  const send=(token,body={action:'list'},origin="https://digitalavalokan.com")=>handle(new Request('https://example.org',{method:'POST',headers:{origin,'Content-Type':'application/json',authorization:token?'Bearer '+token:''},body:JSON.stringify(body)}));
  assert.equal((await send("")).status,401);assert.equal((await send("invalid")).status,401);
  assert.equal((await send("other")).status,403);assert.equal((await send("unverified")).status,403);
  assert.equal((await send("valid",{},"https://other.example.org")).status,403);
  const id='00000000-0000-4000-8000-000000000001';
  const update={action:'update',id,stage:"booked",version:null};
  assert.equal((await send('valid',update)).status,422);
  assert.equal((await send('',{action:'count',event:'booked',channel:'gbp'})).status,400);
  assert.equal(requests.length,0);
  assert.equal((await send('valid')).status,200);assert.equal(requests.length,3);
  assert.equal((await send('valid',{...update,appointment:'2026-12-20T12:00:00+05:30'})).status,200);
  const manual={action:"manual",channel:"phone",label:"Example",id};
  assert.equal((await send("valid",manual)).status,200);
  const whatsapp_brief={business:"Studio",area:"Noida",need:"Video ads",budget:"To discuss",start:"Later"};
  assert.equal((await send("valid",{...manual,whatsapp_brief})).status,422);
  const contact={...manual,channel:"whatsapp",whatsapp_brief};
  assert.equal((await send("",contact)).status,401);
  assert.equal((await send("valid",{...contact,whatsapp_brief:{rawChat:"disallowed"}})).status,422);
  assert.equal((await send("valid",{...contact,whatsapp_brief:{need:"a".repeat(71)}})).status,422);
  assert.equal((await send("valid",contact)).status,200);
  const saved=JSON.parse(requests.at(-1)[1].body);
  assert.equal(saved.stage,"new");assert.deepEqual(saved.whatsapp_brief,whatsapp_brief);
  const review={...update,stage:"contacted",version:"2026-12-19T10:30:00Z",whatsapp_brief,review_at:"2026-12-20T12:00:00+05:30"};
  assert.equal((await send("valid",{...review,stage:"booked"})).status,422);
  assert.equal((await send("valid",{...review,review_at:"bad"})).status,422);
  assert.equal((await send("valid",review)).status,200);
  assert.match(requests.at(-1)[0],/channel=eq.whatsapp/);
  assert.equal(JSON.parse(requests.at(-1)[1].body).appointment,null);
});

test('follow-ups use IST, keep old open leads, prioritise due times and respect custom reviews',()=>{
  const {followUps,flatten}=vm.runInNewContext(front+';({followUps,flatten})');
  const now=Date.parse('2026-12-20T21:30:00+05:30');
  const received_at=new Date(now-40*86400000);
  const data={enquiries:Array.from({length:9},(_,id)=>({id,received_at})),tracking:[
    {id:1,stage:"contacted",review_at:"2026-12-20T23:59:00+05:30"},
    {id:2,stage:"contacted",review_at:"2026-12-21T00:00:00+05:30"},
    {id:3,stage:"booked",appointment:new Date(now-3600000)},
    {id:4,stage:"closed"},{id:5,stage:"test"},{id:6,stage:"cancelled"},
    {id:7,stage:"contacted",client_won:true},
    {id:8,stage:"contacted",updated_at:new Date(now-86400000)}
  ].map(x=>({...x,channel:"website"}))};
  const tasks=followUps(flatten(data),now);
  assert.equal(tasks.map(t=>t.lead.id).join(","),"0,3,8,1");
  assert.equal(tasks[0].action,"Reply overdue");
  assert.equal(tasks[1].action,"Record outcome");
  assert.equal(tasks[2].due,now);
});
