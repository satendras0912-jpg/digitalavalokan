const test=require("node:test"),assert=require("node:assert/strict");
const vm=require("node:vm"),{readFileSync}=require("node:fs"),{stripTypeScriptTypes}=require("node:module");
const read=p=>readFileSync(p,"utf8");
function browser(stats,ads,host="digitalavalokan.com"){
  const listeners={},window={},scripts=[],posts=[],keys=new Map([["agencyAnalytics",stats],["agencyAdMeasurement",ads]]);
  const document={cookie:"_ga=GA1.1.101.102; _fbp=fb.1.1797700000000.111",referrer:"",
    head:{append:s=>scripts.push(s.src)},querySelector:()=>null,createElement:()=>({}),
    addEventListener:(e,f)=>(listeners[e]??=[]).push(f)};
  vm.runInNewContext(read("analytics.js"),{window,document,location:new URL("https://"+host+"/automation-audit?utm_source=instagram&secret=private"),
    performance:{getEntriesByType:()=>[]},URL,URLSearchParams,localStorage:{getItem:k=>keys.get(k),setItem:(k,v)=>keys.set(k,v)},
    sessionStorage:{setItem(){},removeItem(){}},fetch:async(u,o)=>{posts.push(JSON.parse(o.body));return {ok:true};}});
  const emit=(name,v={})=>listeners[name]?.forEach(f=>f(v));
  return {emit,window,scripts,posts};
}
test("consent is independent, domain restricted, and audit events omit answers",()=>{
  for(const [a,b,h,n] of [["decline","decline",undefined,0],["allow","decline",undefined,1],["decline","allow",undefined,1],["allow","allow","preview.pages.dev",0]]){
    const {window,emit,scripts,posts}=browser(a,b,h);
    emit("agency:audit-start");emit("agency:audit-complete");
    assert.equal(scripts.length,n);
    const data=new URLSearchParams();
    window.agencyMeasurement(data,"event","withdraw");
    assert.equal(data.has("ga_client"),a==="allow"&&!!n);
    assert.equal(data.has("fbp"),b==="allow"&&!!n);
    assert(!JSON.stringify(window.dataLayer||[]).includes("private"));
    if(a==="allow"&&n){
      assert.deepEqual(posts.map(p=>p.event),["landing","audit_start","audit_complete"]);
      assert(posts.every(p=>p.channel==="meta"));
    }else assert.equal(posts.length,0);
  }
});
test("a confirmed enquiry sends one Lead with the shared event ID and never a browser booking",()=>{
  const {window,emit}=browser("allow","allow");
  const id=crypto.randomUUID();
  emit("agency:review-received",{measurementId:id});
  const lead=window.fbq.queue.filter(x=>x[2]==="Lead");
  assert.equal(lead.length,1);assert.equal(lead[0][4].eventID,id);
  assert(!JSON.stringify(window.dataLayer).includes("consultation_booked"));
  assert(!JSON.stringify(window.fbq.queue).includes("Schedule"));
});
test("mock transport only: lead deduplication, single booking, withdrawal, no form content in outbound payloads",async()=>{
  let item;const events=[];
  const src=stripTypeScriptTypes(read("supabase/functions/_shared/measurement.ts").replaceAll("export async","async"));
  const {recordLead,recordBooking}=vm.runInNewContext(src+";({recordLead,recordBooking})",
    {Response,AbortSignal,Deno:{env:{get:k=>k==="SUPABASE_URL"?"https://mock.local":"fixture"}},
      fetch:async(url,o)=>{
        const body=JSON.parse(o.body);
        if(url.startsWith("https://mock.local")){
          if(o.method==="POST"&&item||url.includes("first_booking=is.null")&&item?.first_booking)return Response.json([]);
          item={...item,...body};return Response.json([item]);
        }
        events.push(body);return Response.json({events_received:1});
      }});
  const id=crypto.randomUUID(),data={event_key:crypto.randomUUID(),withdrawal_key:crypto.randomUUID(),
    email:"private@example.org",workflow:"Automation audit | Consultation request\nPrivate text",ga_client:"123.123",fbp:"fb.1.1797700000000.321"};
  const submit=()=>recordLead(id,k=>data[k]||"","test-browser");
  await submit();await submit();
  assert.equal(events.length,1);assert.equal(events[0].data[0].event_id,data.event_key);
  await recordBooking(id);await recordBooking(id);
  assert.equal(events.length,3);
  assert(events.some(x=>x.events?.[0].name==="consultation_booked"));
  assert(events.some(x=>x.data?.[0].event_name==="Schedule"));
  assert(!JSON.stringify(events).match(/private|@|withdrawal_key/i));
  item={...item,first_booking:null,ga_client:null,fbp:null,fbc:null};
  await recordBooking(id);assert.equal(events.length,3);
});
test("actual receipts and won customers are independent of bookings and exclude spam",()=>{
  const {flatten,summary}=vm.runInNewContext(read("owner.js").replace(/init\(\);\s*$/,"")+";({flatten,summary})");
  const leads=flatten({enquiries:[],tracking:["closed","test","booked"].map((stage,id)=>({id,stage,channel:"phone",created_at:Date.now(),appointment:Date.now(),client_won:id!==2,revenue_inr:id===2?0:1299.98}))});
  const report=summary(leads,0,Date.now());
  assert.equal(report.booked,1);
  assert.deepEqual([...report.groups.values()][0].join(","),"2,1,1,129998");
});
