"use strict";
(() => {
  const el = id => document.getElementById(id);
  const set = (id,value) => { el(id).textContent = value; };
  const make = (tag,value) => {
    const node=document.createElement(tag);
    if (value!==undefined) node.textContent=value;
    return node;
  };
  const quiz=el("questions"), request=el("workflow-review"), slot=el("preferred");
  const steps=Array.from(quiz.querySelectorAll("[data-step]"));
  const fields=quiz.elements;
  let current=0, result=null, submitted=false;
  for (const [name,items] of [["sector",auditModel.sectors],["tool",auditModel.tools]]) {
    for(const [key,[label]] of Object.entries(items)) fields.namedItem(name).add(new Option(label,key));
  }
  const sectorByPage = {
    "real-estate":"property", "interior-designers":"design", "coaching-institutes":"education",
    "clinics":"clinic", "local-businesses":"local"
  };
  const industry = new URLSearchParams(location.search).get("industry");
  if (Object.hasOwn(sectorByPage, industry)) {
    fields.namedItem("sector").value = sectorByPage[industry];
  }
  for(const check of auditModel.checks){
    const group=make("fieldset");
    group.className="choices";
    group.append(make("legend",check.ask));
    check.answers.forEach((answer,index)=>{
      const label=make("label");
      const radio=make("input");
      radio.type="radio";
      radio.name=check.key;
      radio.value=String(index);
      radio.required=true;
      label.append(radio,make("span",answer));
      group.append(label);
    });
    el("follow").append(group);
  }
  const value = name=>fields.namedItem(name).value;
  const model=()=>auditModel.evaluate(Object.fromEntries(
    ["sector","tool","people","volume","minutes","share",...auditModel.checks.map(c=>c.key)].map(key=>[key,value(key)])
  ));
  function focus(node){
    node.focus({preventScroll:true});
    node.scrollIntoView({block:"start"});
  }
  function estimate(){
    set("percentage", value("share")+"%");
    set("estimate","");
    if(fields.namedItem("minutes").validity.valid){
      const r=model();
      set("estimate",auditModel.format(r.saved)+" of "+auditModel.format(r.hours)+" team hours per month could be freed up.");
    }
  }
  function showStep(index){
    current=index;
    el("assessment").hidden=false;
    el("report").hidden=true;
    el("audit-info").hidden=false;
    steps.forEach((section,n)=>{section.disabled=section.hidden=n!==index;});
    Array.from(el("progress").children).forEach((li,n)=>{
      if(n===index)li.setAttribute("aria-current","step");
      else li.removeAttribute("aria-current");
      li.classList.toggle("done",n<index);
    });
    set("counter","Step "+(index+1)+" of 3");
    el("back").hidden=!index;
    set("next",index===2?"See my results →":"Continue →");
    if(index===2)estimate();
    focus(steps[index].querySelector("legend"));
  }
  function render(r){
    set("score",r.score);
    el("meter").style.setProperty("--score",r.score+"%");
    set("rating",r.score<50?"Build a consistent routine":r.score<80?"Tighten your follow-up":"Fine-tune your workflow");
    set("context",r.sector[0]+" · "+r.volume+" monthly enquiries · "+r.tool[0]+" · Team of "+r.people);
    const risks=el("risks"), breakdown=el("breakdown");
    risks.replaceChildren();
    breakdown.replaceChildren();
    if(!r.gaps.length)risks.append(make("li","Your answers show a consistent routine. Test what happens when someone is away or a customer changes plans."));
    for(const item of r.gaps)risks.append(make("li",item.gap));
    for(const item of r.entries){
      const row=make("div");
      row.append(make("strong",item.label),make("b",item.points+" / 25"),make("small",item.answer));
      breakdown.append(row);
    }
    set("saving",auditModel.format(r.saved)+" hours / month");
    set("math",r.volume+" enquiries × "+r.minutes+" manual minutes ÷ 60 = "+auditModel.format(r.hours)+" team hours each month. Your scenario assumes "+r.share+"% of that time can be saved.");
    set("priority",r.action);
    set("action",r.fix);
    set("measure",r.verify);
    set("team",r.team);
    set("sector-tip",r.sector[1]);
    set("tool-tip",r.tool[1]);
    set("preview",r.summary);
    el("include-report").checked=false;
    el("assessment").hidden=el("audit-info").hidden=true;
    el("report").hidden=false;
    focus(el("rating"));
    window.scrollTo(0,0);
  }
  let begun=false, completed=false;
  function begin(){
    if(!begun){
      begun=true;
      document.dispatchEvent(new Event("agency:audit-start"));
    }
  }
  quiz.addEventListener("input",begin);
  quiz.addEventListener("submit",event=>{
    event.preventDefault();
    begin();
    if(current<2) showStep(current+1);
    else {
      result=model();
      render(result);
      if(!completed){
        completed=true;
        document.dispatchEvent(new Event("agency:audit-complete"));
      }
    }
  });
  steps[2].addEventListener("input",estimate);
  el("back").onclick=()=>showStep(current-1);
  const inFlight = () => request.querySelector('button[type="submit"]').disabled;
  el("edit-answers").onclick=()=>{if(!inFlight())showStep(0);};
  el("adjust").onclick=()=>{if(!inFlight())showStep(2);};
  el("print").onclick=()=>window.print();
  el("restart").onclick=()=>{
    if(inFlight())return;
    quiz.reset();
    begun=completed=false;
    request.reset();
    submitted=false;
    result=null;
    set("enquiry-status","");
    set("preview","");
    set("estimate","");
    set("percentage","30%");
    el("contact-fields").hidden=false;
    el("request-link").hidden=false;
    request.elements.namedItem("workflow").value="";
    if(slot)slot.setCustomValidity("");
    showStep(0);
  };
  if(slot) {
    slot.min=new Date(Date.now()+19800000).toISOString().slice(0,16);
    slot.oninput=()=>slot.setCustomValidity("");
  }
  // The request is built only on submission and passed to the existing agency form handler.
  request.addEventListener("submit",event=>{
    const stop=()=>{event.preventDefault();event.stopImmediatePropagation();};
    if(!result || submitted || request.querySelector('button[type="submit"]').disabled) return stop();
    if(slot && !auditModel.validSlot(slot.value)){
      stop();
      slot.setCustomValidity("Choose a future time Monday to Saturday, from 9 am to before 6 pm IST, or leave the field blank.");
      slot.reportValidity();
      return;
    }
    request.elements.namedItem("workflow").value=auditModel.brief(
      result,slot?.value,el("include-report").checked,el("comments").value
    );
  },true);
  document.addEventListener("agency:review-received",()=>{
    submitted=true;
    el("contact-fields").hidden=true;
    el("request-link").hidden=true;
    request.elements.namedItem("workflow").value="";
    el("enquiry-status").append(" Your consultation time still needs confirmation.");
  });
  quiz.hidden=false;
})();
