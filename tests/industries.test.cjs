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
    assert(page.includes('class="film-cover" href="/assets/industries/'+key+'-hi.mp4"'));
    const video=page.match(/<video[^>]*>/)[0];
    assert.match(video,/controls playsinline preload="none"/);
    assert.doesNotMatch(video,/autoplay|src=|muted/);
    assert.match(page,/<p lang="hi">[\s\S]+?<\/p>/);
    const film=readFileSync("assets/industries/"+key+"-hi.mp4");
    assert(film.length<2200000);
    assert.equal(film.toString("ascii",4,8),"ftyp");
    assert(film.indexOf("moov")>0 && film.indexOf("moov")<film.indexOf("mdat"));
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
test("film loads on demand, pauses on hide and recovers from a media error",async()=>{
  const events={};
  function element(props){
    return {focus(){},addEventListener(type,fn){events[type]=fn;},...props};
  }
  const cover=element({href:"sample.mp4",hidden:false});
  const film=element({hidden:true,canPlayType:()=>"probably",
    play(){this.paused=false;return Promise.resolve();},pause(){this.paused=true;}});
  const message={hidden:true};
  const nodes={".film-cover":cover,".creative video":film,".film-error":message};
  const document=element({querySelector:key=>nodes[key]});
  vm.runInNewContext(read("industry-ad.js"),{document});
  assert.equal(film.src,undefined);
  events.click({ctrlKey:true});
  assert.equal(film.src,undefined);
  const click=()=>events.click({preventDefault(){}});
  click();
  assert.equal(film.src,cover.href);
  assert(cover.hidden&&!film.hidden&&!film.paused);
  document.hidden=true;
  events.visibilitychange();
  assert(film.paused);
  events.error();
  assert(!cover.hidden&&film.hidden&&!message.hidden);
  film.play=()=>Promise.reject(new Error("playback denied"));
  click();
  await Promise.resolve();
  assert(!cover.hidden&&film.hidden&&!message.hidden);
});
