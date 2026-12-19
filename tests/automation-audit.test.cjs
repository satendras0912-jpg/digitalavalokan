const test=require("node:test"), assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"),vm=require("node:vm");
const model=require("../audit-model.js");
const sample={sector:"property",tool:"sheet",people:"3",volume:"120",minutes:"10",share:"30",
  capture:"1",owner:"0",reply:"2",follow:"1"};
test("all 81 readiness combinations, gap and priority ordering",()=>{
  for(let n=0;n<81;n++){
    const levels=model.checks.map((_,i)=>Math.floor(n/3**i)%3);
    const r=model.evaluate({...sample,...Object.fromEntries(model.checks.map((c,i)=>[c.key,levels[i]]))});
    assert.equal(r.score,Math.round(levels.reduce((a,b)=>a+b,0)*12.5));
    assert.equal(r.gaps.length,levels.filter(v=>v!==2).length);
    if(r.gaps.length)assert.equal(r.gaps[0].level,Math.min(...levels));
    assert(r.action.length>5 && r.verify.length>5);
  }
});
test("time estimate is a scenario for the team and independent of readiness",()=>{
  const r=model.evaluate(sample);
  assert.deepEqual([r.score,r.hours,r.saved],[50,20,6]);
  for(const {key,val,expected} of [
    {key:"people",val:1,expected:6},{key:"volume",val:0,expected:0},
    {key:"minutes",val:0,expected:0},{key:"share",val:100,expected:20},
    {key:"share",val:0,expected:0}
  ]){
    const result=model.evaluate({...sample,[key]:val});
    assert.deepEqual([result.saved,result.score],[expected,50]);
  }
  for(const [key,value] of Object.entries({sector:"__proto__",tool:"fake",people:0,volume:"-1",minutes:"1.5",share:101,reply:"",owner:"3"}))
    assert.throws(()=>model.evaluate({...sample,[key]:value}));
});
test("preferred consultation is optional and checked against IST business hours",()=>{
  const now=Date.parse("2026-12-19T14:00:00Z");
  for(const value of ["","2026-12-21T09:00","2026-12-21T17:59"])assert(model.validSlot(value,now));
  for(const value of ["2026-12-20T12:00","2026-12-21T18:00","2026-12-21T08:59","2026-12-18T14:00","2027-02-30T15:00","bad"])
    assert(!model.validSlot(value,now));
});
test("no audit answers without sharing, maximum brief fits agency limits",()=>{
  const r=model.evaluate(sample);
  assert.equal(model.brief(r,"",false,""),"Automation audit | Consultation request");
  for(const sector of Object.keys(model.sectors))for(const tool of Object.keys(model.tools)){
    const detail=model.evaluate({...sample,sector,tool,volume:1000000,minutes:480,people:100000});
    const s=model.brief(detail,"2027-01-04T10:15",true,"x".repeat(650));
    assert(s.includes("unconfirmed") && s.includes("10:15 IST"));
    assert(s.includes(detail.summary) && s.length<=2000);
  }
});
test("audit requests appear separately and only confirmed bookings convert",()=>{
  const src=readFileSync("owner.js","utf8").replace(/init\(\);\s*$/,"");
  const {flatten,isAudit,summary}=vm.runInNewContext(src+";({flatten,isAudit,summary})");
  const time=Date.now(), appointment=new Date(time+86400000).toISOString();
  const enquiries=[{id:"a",received_at:appointment,workflow:model.brief(model.evaluate(sample),"2027-01-04T10:15",true,"")},
    {id:"b",received_at:appointment,workflow:"Normal request"}];
  const first=flatten({enquiries,tracking:[]});
  assert(isAudit(first[0]));assert(!isAudit(first[1]));
  assert.equal(summary(first,0,time).booked,0);
  const later=flatten({enquiries,tracking:[{channel:"website",id:"a",stage:"booked",appointment}]});
  assert.equal(summary(later,0,time).booked,1);
});
test("audit routes to the agency form and retains consent and campaign attribution with a mock transport",async()=>{
  let submit,sent;
  const workflow=model.brief(model.evaluate(sample),"",true,"");
  const form={action:"mock-only",querySelector:()=>({}),elements:{namedItem:()=>({value:workflow})},
    addEventListener:(type,cb)=>submit=cb,reset(){}};
  const nodes={"workflow-review":form,"enquiry-status":{focus(){}}};
  vm.runInNewContext(readFileSync("workflow-review.js","utf8"),{
    document:{getElementById:id=>nodes[id],dispatchEvent(){}},
    sessionStorage:{getItem:()=>'{"utm_campaign":"gbp_audit"}'},
    location:{search:"?service=meta-ads"},crypto,Event,URLSearchParams,AbortSignal,
    FormData:class {constructor(){return [["workflow",workflow],["consent","yes"],["consent_version","workflow-review-v2"]]}},
    fetch:async(url,opts)=>{assert.equal(url,"mock-only");sent=opts.body;return Response.json({reference:sent.get("request_id")})}
  });
  await submit({preventDefault(){}});
  assert.equal(sent.get("workflow"),workflow);
  assert.equal(sent.get("utm_campaign"),"gbp_audit");
  assert.equal(sent.get("consent_version"),"workflow-review-v2");
});
