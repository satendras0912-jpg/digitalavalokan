"use strict";
(() => {
const productionDomain = ["digitalavalokan.com","www.digitalavalokan.com"].includes(location.hostname);
const measurementId="G-7B8Y4SK4V4", container="GTM-NT26ZLCM";
const pixel="1238589571824106";
const api="https://fgtxbwvpghpkurpabvor.supabase.co/functions/v1/agency-owner";
function read(key){try{return localStorage.getItem(key);}catch{return null;}}
function store(key,v){try{localStorage.setItem(key,v);}catch{}}
let choice=read("agencyAnalytics"), marketing=read("agencyAdMeasurement");
let started=false, pixelLoaded=false, landingSent=false;
const analytics=()=>productionDomain&&choice==="allow";
const ads=()=>productionDomain&&marketing==="allow";
const query=new URLSearchParams(location.search);
let ref="";
try{ref=new URL(document.referrer).hostname;}catch{}
const internal=["digitalavalokan.com","www.digitalavalokan.com"].includes(ref);
const source=(query.get("utm_source")||"").toLowerCase(), medium=(query.get("utm_medium")||"").toLowerCase();
const campaign=(query.get("utm_campaign")||"").toLowerCase();
const tagged=!!(source||medium||campaign);
const entry=!internal||tagged;
function channel(){
  if(source==="google"&&/^(google_business_profile$|gbp_)/.test(campaign))return "gbp";
  if(query.has("gclid")||source==="google"&&/^(cpc|ppc|paid|paid_search)$/.test(medium))return "google_ads";
  if(/^(meta|ig|fb|instagram|facebook)$/.test(source)||(!tagged&&/(^|\.)(instagram|facebook)\.com$/.test(ref)))return "meta";
  if(source==="linkedin"||(!tagged&&/(^|\.)linkedin\.com$/.test(ref)))return "linkedin";
  if(source==="google"||(!tagged&&/(^|\.)google\.(com|co\.in)$/.test(ref)))return "google";
  return "other";
}
function post(data){
  return fetch(api,{method:"POST",credentials:"omit",keepalive:true,referrerPolicy:"no-referrer",
    headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}).catch(()=>null);
}
function countActivity(event){
  if(!analytics())return;
  let group=channel();
  try{
    if(entry)sessionStorage.setItem("agencyClickSource",group);
    else group=sessionStorage.getItem("agencyClickSource")||group;
  }catch{}
  if(event==="landing"){
    if(landingSent||!entry||performance.getEntriesByType("navigation")[0]?.type==="reload")return;
    landingSent=true;
  }
  post({action:"count",event,channel:group});
}
function script(src){
  const tag=document.createElement("script");
  tag.async=true;
  tag.referrerPolicy="no-referrer";
  tag.src=src;
  document.head.append(tag);
}
function gtag(){(window.dataLayer=window.dataLayer||[]).push(arguments);}
function consent(verb){
  gtag("consent",verb,{analytics_storage:analytics()?"granted":"denied",
    ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied"});
}
function start(){
  if(analytics()&&!started){
    started=true;
    window["ga-disable-"+measurementId]=false;
    consent("default");
    const fields={page_location:location.origin+location.pathname,page_referrer:ref?"https://"+ref+"/":"",
      allow_google_signals:false,allow_ad_personalization_signals:false};
    for(const key of ["source","medium","campaign"]){
      const v=query.get("utm_"+key);
      if(v&&/^[\w .-]{1,100}$/.test(v))fields[key==="campaign"?"campaign_name":"campaign_"+key]=v;
    }
    gtag("set",fields);
    window.dataLayer.push({"gtm.start":Date.now(),event:"gtm.js"});
    script("https://www.googletagmanager.com/gtm.js?id="+container);
    countActivity("landing");
  }
  if(ads()&&!pixelLoaded){
    pixelLoaded=true;
    const q=window.fbq=function(){q.callMethod?q.callMethod.apply(q,arguments):q.queue.push(arguments);};
    window._fbq=q;q.push=q;q.loaded=true;q.version="2.0";q.queue=[];
    q("set","autoConfig",false,pixel);
    q("init",pixel);
    q("trackSingle",pixel,"PageView");
    script("https://connect.facebook.net/en_US/fbevents.js");
  }
}
const map={agency_call_click:"call",agency_whatsapp_click:"whatsapp",agency_email_click:"email",audit_consultation_click:"consultation_click"};
function track(event,params={}){
  if(!analytics())return;
  gtag("event",event,{...params,send_to:measurementId});
}
function meta(name,id){
  if(ads()&&window.fbq)window.fbq("trackSingle",pixel,name,{}, {eventID:id});
}
document.addEventListener("click",e=>{
  const link=e.target.closest("a[data-event]");
  if(!link)return;
  const name=link.dataset.event;
  track(name);
  if(Object.hasOwn(map,name))countActivity(map[name]);
});
document.addEventListener("agency:whatsapp-draft",()=>{
  track("agency_whatsapp_click");
  countActivity("whatsapp");
});
document.addEventListener("agency:audit-start",()=>{track("audit_start");countActivity("audit_start");});
document.addEventListener("agency:audit-complete",()=>{track("audit_complete");countActivity("audit_complete");});
document.addEventListener("agency:review-received",e=>{
  track("agency_workflow_review_submitted",{lead_type:location.pathname==="/automation-audit"?"automation_audit":"agency_workflow_review"});
  if(e.measurementId)meta("Lead",e.measurementId);
});
const cookie=name=>document.cookie.split(";").map(k=>k.trim()).find(k=>k.startsWith(name+"="))?.slice(name.length+1)||"";
const ledger="agencyMeasurementReceipts";
function receipts(){
  try{return JSON.parse(read(ledger)||"[]").filter(x=>x.until>Date.now());}catch{return [];}
}
// An independent key lets the browser withdraw future measurement without exposing an enquiry ID.
window.agencyMeasurement=(payload,id,key)=>{
  const client=analytics()?cookie("_ga").match(/^GA\d+\.\d+\.(\d+\.\d+)$/)?.[1]:"";
  const fbp=ads()?cookie("_fbp"):"", fbc=ads()?cookie("_fbc"):"";
  if(client||fbp||fbc){
    store(ledger,JSON.stringify([...receipts().filter(x=>x.key!==key),{key,until:Date.now()+31*86400000}]));
    payload.set("withdrawal_key",key);
    payload.set("event_key",id);
    if(client)payload.set("ga_client",client);
    if(fbp)payload.set("fbp",fbp);
    if(fbc)payload.set("fbc",fbc);
  }
};
function clearCookies(pattern){
  for(const part of document.cookie.split(";")){
    const name=part.split("=")[0].trim();
    if(pattern.test(name))for(const domain of ["","; Domain="+location.hostname,"; Domain=digitalavalokan.com"])
      document.cookie=name+"=; Max-Age=0; Path=/"+domain;
  }
}
async function withdraw(field){
  for(const {key} of receipts()){
    const result=await post({action:"withdraw",field,key});
    if(!result?.ok){
      const status=document.querySelector("[data-consent-status]");
      if(status)status.textContent+=" Could not update a past request. Please retry or email contact@digitalavalokan.com.";
    }
  }
}
function show(){
  const status=document.querySelector("[data-consent-status]");
  if(status)status.textContent="Analytics "+(choice==="allow"?"on":"off")+" · Meta ad measurement "+(marketing==="allow"?"on":"off");
}
if((!choice||!marketing)&&!document.querySelector("[data-consent-status]")){
  const panel=document.createElement("aside");
  panel.className="consent-panel";
  panel.setAttribute("aria-label","Optional measurement");
  panel.innerHTML='<div class="wrap"><div><strong>Choose what to share</strong><p>Allow optional reporting of visits, audit progress, enquiries and confirmed bookings. Your answers and contact details stay out of these reports. <a href="/cookie-policy#prefs">Cookie settings</a></p><label><input type="checkbox" id="opt-stats"> Analytics (Google and our counters)</label> <label><input type="checkbox" id="opt-meta"> Ad measurement (Meta Pixel and server events)</label></div><div class="actions"><button type="button" class="button" data-consent="save">Save choices</button><button type="button" class="button secondary" data-consent="none">Reject optional</button></div></div>';
  document.querySelector("footer")?.before(panel);
  if(panel.querySelector){
    panel.querySelector("#opt-stats").checked=choice==="allow";
    panel.querySelector("#opt-meta").checked=marketing==="allow";
  }
}
document.addEventListener("click",e=>{
  const b=e.target.closest("button[data-consent]");
  if(!b)return;
  const action=b.dataset.consent;
  if(action==="save"||action==="none"){
    choice=action==="save"&&document.querySelector("#opt-stats").checked?"allow":"decline";
    marketing=action==="save"&&document.querySelector("#opt-meta").checked?"allow":"decline";
  }else if(action==="allow"||action==="decline")choice=action;
  else marketing=action==="meta-allow"?"allow":"decline";
  if(choice)store("agencyAnalytics",choice);
  if(marketing)store("agencyAdMeasurement",marketing);
  if(started){
    window["ga-disable-"+measurementId]=!analytics();
    consent("update");
  }
  if(choice==="decline"){
    try{sessionStorage.removeItem("agencyClickSource");}catch{}
    clearCookies(/^_ga(?:_|$)/);
    withdraw("ga");
  }
  if(marketing==="decline"){
    if(pixelLoaded)window.fbq("consent","revoke");
    clearCookies(/^_fb[cp]$/);
    withdraw("meta");
  }else if(pixelLoaded&&ads())window.fbq("consent","grant");
  document.querySelector(".consent-panel")?.remove();
  show();
  start();
});
show();
start();
// UTM attribution stays with the enquiry in the current tab only.
const keys=["utm_source","utm_medium","utm_campaign"];
try{
  if(tagged)sessionStorage.setItem("agencyCampaign",JSON.stringify(Object.fromEntries(keys.map(k=>[k,(query.get(k)||"").slice(0,100)]))));
  else if(ref&&!internal)sessionStorage.removeItem("agencyCampaign");
}catch{}
})();
