"use strict";
(() => {
  const dialog=document.getElementById("waDialog");
  if(!dialog?.showModal)return;
  const launch=document.getElementById("prepareBrief");
  const direct=document.getElementById("directChat");
  const form=document.getElementById("waBrief");
  const query=new URLSearchParams(location.search);
  const services={
    video:"Video ads",meta:"Meta Ads",google:"Google Ads",both:"Meta and Google Ads",
    automation:"AI automation",growth:"Growth package",enterprise:"AI automation",
    "ad-video-production":"Video ads","meta-ads":"Meta Ads","google-ads":"Google Ads",
    "business-ai-automation":"AI automation"
  };
  const key=query.get("package")||query.get("service");
  if(Object.hasOwn(services,key))form.elements.need.value=services[key];
  launch.onclick=()=>dialog.showModal();
  document.getElementById("waClose").onclick=()=>dialog.close();
  form.onsubmit=event=>{
    event.preventDefault();
    const data=new FormData(form);
    const lines=["Hi Digital Avalokan AI, I’d like to discuss a project."];
    for(const [field,title] of [["business","Business"],["area","Area"],["need","Service"],
      ["budget","Service budget"],["start","Start"]]){
      lines.push(title+" – "+data.get(field).trim());
    }
    // Keep the draft out of page URLs, analytics payloads and persistent storage.
    const url=new URL(direct.href);
    url.searchParams.set("text",lines.join("\n"));
    window.open(url.href,"_blank","noopener,noreferrer");
    document.dispatchEvent(new Event("agency:whatsapp-draft"));
  };
  window.addEventListener("pagehide",()=>{dialog.close();form.reset();});
  direct.hidden=true;
  launch.hidden=false;
})();
