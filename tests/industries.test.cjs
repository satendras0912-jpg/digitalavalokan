const test=require("node:test");
const assert=require("node:assert/strict");
const {readFileSync,statSync}=require("node:fs");
const vm=require("node:vm");
const read=file=>readFileSync(file,"utf8");
const sectors={
  "real-estate":["Real estate","property"],
  "interior-designers":["Interior design","design"],
  "coaching-institutes":["Coaching institute","education"],
  "clinics":["Clinic marketing","clinic"],
  "local-businesses":["Local business","local"]
};
test("five canonical industry pages connect to their services, example and CTA routes",()=>{
  for(const [key,[,sector]] of Object.entries(sectors)){
    const path="/industries/"+key;
    const page=read(path.slice(1)+".html");
    const url="https://digitalavalokan.com"+path;
    assert.equal(read("sitemap.xml").split("<loc>"+url+"</loc>").length,2);
    for(const file of ["index.html","services.html"])assert(read(file).includes('href="'+path+'"'));
    assert.equal(page.split("<h1>").length,2);
    assert(page.includes('rel="canonical" href="'+url+'"'));
    assert(page.includes('href="/contact?industry='+key+'#workflow-review"'));
    assert(page.includes('href="/automation-audit?industry='+key+'"'));
    assert(page.includes('href="/case-studies/'));
    assert.equal(page.split('href="/services/').length,5);
    assert.equal(page.split('class="ad-copy"')[1].split('</div>')[0].split('<span').length,4);
    assert(page.includes('/assets/industries/'+key+'.webp'));
    assert(statSync("assets/industries/"+key+".webp").size<160000);
    assert(require("../audit-model.js").sectors[sector]);
    assert(read("automation-audit.js").includes('"'+key+'":"'+sector+'"'));
  }
});
test("industry brief is allowlisted, honours the workflow limit and keeps the original campaign",async()=>{
  for(const [key,[topic]] of [...Object.entries(sectors),["__proto__",[""]],["unknown",[""]]]){
    const brief={value:"Please contact our team",maxLength:2000};
    const title={textContent:"Your enquiry",nextElementSibling:{}};
    let submit,body;
    const form={action:"mock",querySelector:()=>({}),elements:{namedItem:()=>brief},reset(){},addEventListener:(_,f)=>submit=f};
    const nodes={"review-title":title,"workflow-review":form,"enquiry-status":{focus(){}}};
    vm.runInNewContext(read("workflow-review.js"),{
      document:{getElementById:id=>nodes[id],dispatchEvent(){}},
      sessionStorage:{getItem:()=>JSON.stringify({utm_source:"google",utm_medium:"organic",utm_campaign:"gbp_test"})},
      location:{search:"?industry="+key},crypto,Event,URLSearchParams,AbortSignal,
      FormData:class{constructor(){return [["workflow",brief.value]]}},
      fetch:async(url,opts)=>{assert.equal(url,"mock");body=opts.body;return Response.json({reference:body.get("request_id")});}
    });
    await submit({preventDefault(){}});
    const prefix=topic?topic+" — ":"";
    assert.equal(title.textContent,topic?topic+" enquiry":"Your enquiry");
    assert.equal(brief.maxLength+prefix.length,2000);
    assert.equal(body.get("workflow"),prefix+brief.value);
    if(key==="clinics")assert.match(title.nextElementSibling.textContent,/patient details/);
    assert.equal(body.get("utm_campaign"),"gbp_test");
  }
});
test("silent ad preview supports pause, seek and replay without autoplay",()=>{
  let now=0,next;
  const hooks={},frames=[{hidden:false},{hidden:true},{hidden:true}];
  function node(id){return {classList:{add(){},remove(){}},addEventListener:(type,f)=>hooks[id+type]=f};}
  const nodes={button:node("play"),input:{...node("seek"),max:"15"},time:{}};
  const panel={hidden:true,querySelector:k=>nodes[k]};
  vm.runInNewContext(read("industry-ad.js"),{document:{querySelector:()=>panel,querySelectorAll:()=>frames,addEventListener(){}},
    performance:{now:()=>now},requestAnimationFrame:f=>{next=f;return 1},cancelAnimationFrame:()=>{next=null;}});
  assert(!panel.hidden&&!next);
  hooks.playclick();now=5200;next(now);assert(!frames[1].hidden);
  hooks.playclick();assert.equal(nodes.button.textContent,"Resume");
  nodes.input.value="12";hooks.seekinput();assert(!frames[2].hidden);
  hooks.playclick();now=9000;next(now);assert.equal(nodes.button.textContent,"Replay");
  hooks.playclick();assert(!frames[0].hidden);
});
