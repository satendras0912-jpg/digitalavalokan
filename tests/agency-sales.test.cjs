// Node 24, offline fixtures. Never contacts a customer or an external service.
const {test}=require("node:test"),assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),vm=require("node:vm"),{stripTypeScriptTypes}=require("node:module");
const read=f=>readFileSync(f,"utf8");
const front=read("owner.js").replace(/init\(\);\s*$/,"");
const {salesStep,priority,followUps,summary,flatten,packages}=vm.runInNewContext(front+";({salesStep,priority,followUps,summary,flatten,packages})");
test("Sales priority, indexed quote plans and bookings are independent",()=>{
  const deal={step:"proposal",service:"growth",need:"More leads",business:"Studio",budget:"50000",start:"Now",value:4999900};
  assert.equal(packages.growth[1]*100,deal.value);
  const now=Date.now(),data=flatten({enquiries:[{id:1,received_at:new Date(now).toISOString()}],tracking:[
    {id:1,channel:"website",stage:"contacted",deal,updated_at:new Date(now).toISOString()},
    {id:2,channel:"messenger",stage:"test",created_at:new Date(now).toISOString()},
    {id:3,channel:"instagram",stage:"new",created_at:new Date(now).toISOString(),deal:{step:"meeting"}}]});
  const {valid,booked}=summary(data,30,now);
  assert.equal(valid.length,2);assert.equal(booked,0);
  assert.equal(priority(valid[0]).heat,"Hot");assert.equal(priority({deal:{need:"SEO",start:"Later",budget:"To discuss"}}).heat,"Cold");
  assert.equal(priority({deal:{need:"SEO",business:"Studio"}}).heat,"Warm");
  assert.equal(salesStep(valid[0]),"proposal");assert.equal(salesStep(valid[1]),"meeting");
  assert.equal(salesStep({stage:"closed"}),"inactive");
  assert.equal(salesStep({stage:"cancelled"}),"inactive");
  assert.equal(salesStep({stage:"cancelled",deal:{step:"lost"}}),"lost");
  assert.equal(followUps(data,now).find(t=>t.kind==="new").due,now+3600000);
  assert.equal(followUps([{stage:"contacted",won:true},{stage:"closed"},{stage:"test"}],now).length,0);
});
test("Owner API enforces typed deal, accepted fields, won revenue and optimistic locking",async()=>{
  const edge=read("supabase/functions/agency-owner/index.ts").replace(/^import .*;$/gm,"");
  let handler,saved,stale=false,measured=0;
  const ctx={URL,TextDecoder,Response,Deno:{env:{get:()=>"test"},serve:f=>handler=f},createRemoteJWKSet:()=>({}),
    jwtVerify:async()=>({payload:{email:"owner@example.org",email_verified:true}}),
    recordBooking:async()=>measured++,EdgeRuntime:{waitUntil(){}},
    fetch:async(url,opts)=>{
      if(url.includes("agency_owner_access"))return Response.json([{mailbox:"owner@example.org"}]);
      assert.match(url,/updated_at=eq/);saved=JSON.parse(opts.body);return Response.json(stale?[]:[{id:"saved"}]);
    }};
  vm.runInNewContext(stripTypeScriptTypes(edge),ctx);
  const body={action:"update",id:"00000000-0000-4000-8000-000000000001",version:new Date().toISOString(),stage:"contacted",won:false,paise:0};
  const deal={step:"meeting",business:"Studio",area:"Noida",need:"Video",budget:"20000",service:"video",value:1499900};
  const run=async(d,patch={})=>(await handler(new Request("https://example.org",{method:"POST",headers:{origin:"https://digitalavalokan.com",authorization:"Bearer fixture","Content-Type":"application/json"},body:JSON.stringify({...body,...patch,deal:d})}))).status;
  for(const diff of [{step:"won"},{step:"lost"},{value:-1},{value:"10"},{service:"book"},{rawChat:"No"},{scope:"a".repeat(651)}])
    assert.equal(await run({...deal,...diff}),422);
  assert.equal(saved,undefined);assert.equal(await run(deal),200);assert.deepEqual(saved.deal,deal);
  assert.equal(saved.appointment,null);assert.equal(measured,0);
  assert.equal(await run({...deal,step:"won"},{won:true,paise:1200075}),200);
  assert.equal(saved.revenue_inr,12000.75);
  assert.equal(await run({...deal,step:"new"},{stage:"cancelled"}),200);
  assert.equal(await run({...deal,step:"lost"},{stage:"closed"}),200);
  stale=true;assert.equal(await run(deal),409);
});
