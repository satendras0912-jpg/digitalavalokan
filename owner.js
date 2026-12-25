"use strict";
const byId = id => document.getElementById(id);
const api = "https://fgtxbwvpghpkurpabvor.supabase.co/functions/v1/agency-owner";
const clientId = "1071616217585-kvuqnvu10o3a1f5eqnn64k1blh60rv6l.apps.googleusercontent.com";
const stages = {new:"New",contacted:"Contacted",booked:"Booked",cancelled:"Cancelled",closed:"Closed",test:"Test / spam"};
const labels = {website:"Website",phone:"Phone",whatsapp:"WhatsApp",instagram:"Instagram",messenger:"Facebook Messenger"};
const node = (tag, text, style) => {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (style) el.className = style;
  return el;
};
let queueLimit=5;
let token = "", records = [], counts = [], current = null, expiry, poll, serial = 0, manualId;
const stamp = time => new Date(new Date(time).getTime()+19800000).toISOString().slice(0,16);
const date = time => stamp(time).replace("T"," ")+" IST";
const pct = (x,y) => y ? (100*x/y).toFixed(1)+"%" : "—";
const isBooked = lead => lead.stage==="booked" && Boolean(lead.appointment);
const rupees = n => "₹"+(n/100).toLocaleString("en-IN",{maximumFractionDigits:2});
const outcome = x => ({won:x?.client_won===true,paise:x?.client_won?Math.round(Number(x.revenue_inr||0)*100):0});
const isAudit = lead => lead.channel==="website" &&
  lead.workflow?.split("\n",1)[0]==="Automation audit | Consultation request";
const isDM=lead=>lead.channel==="instagram"||lead.channel==="messenger";
function matchesType(rec,type){
  if(!type)return true;
  if(type==="dm")return isDM(rec);
  if(type==="audit")return isAudit(rec);
  if(type==="other")return !isAudit(rec)&&!isDM(rec);
  return rec.channel===type;
}
function dmDetail(rec){
  return "Latest keyword · "+rec.dm_latest+" · "+date(rec.dm_received_at);
}
function dmLink(){
  const link=node("a","Open Meta Inbox ↗");
  link.href="https://business.facebook.com/latest/inbox?business_id=346919729688787&asset_id=110397348218957";
  link.target="_blank";
  link.rel="noopener noreferrer";
  return link;
}
const steps={new:"New",qualified:"Qualified",meeting:"Meeting",proposal:"Proposal",won:"Won",lost:"Lost"};
const packages={
  video:["AI video ads",14999,"per batch","Two 15-second vertical ads, including script, AI voiceover, captions, editing and one revision."],
  meta:["Meta Ads",14999,"per month","Meta campaign setup, copy, tracking review, weekly optimisation and monthly reporting."],
  google:["Google Ads",14999,"per month","Google campaign setup, copy, tracking review, weekly optimisation and monthly reporting."],
  both:["Meta + Google Ads",22999,"per month","Management of both platforms, copy, tracking review, weekly optimisation and monthly reporting."],
  workflow:["AI workflow setup",24999,"one time","One enquiry source connected to a CRM or sheet, AI summary, assignment, follow-up reminder, testing and handover."],
  growth:["Complete Growth",49999,"per month","Meta and Google Ads management, four 15-second videos a month, one follow-up workflow at onboarding and a monthly performance review."],
  enterprise:["Enterprise automation",0,"custom scope",""]
};
function salesStep(r){
  if(r.won)return "won";
  if(["closed","cancelled"].includes(r.stage))return r.deal?.step==="lost"?"lost":"inactive";
  const step=r.deal?.step;
  if(["qualified","meeting","proposal"].includes(step))return step;
  return step==="new"?"new":isBooked(r)?"meeting":"new";
}
function priority(r){
  const d={...r.whatsapp_brief,...r.deal};
  const known=v=>Boolean(v?.trim()&&!/^(unknown|later|to discuss|unsure|tbd|n\/?a|not sure|undecided|-)$/i.test(v.trim()));
  const score=(known(d.business)?10:0)+(known(d.need)?25:0)+(known(d.budget)?20:0)+(known(d.start)?15:0)
    +({qualified:10,meeting:20,proposal:30,won:30}[salesStep(r)]||0);
  return {score,heat:score>=70?"Hot":score>=35?"Warm":"Cold"};
}
function drawPipeline(leads){
  const totals=byId("totals"), lanes=byId("pipeline");
  totals.replaceChildren();lanes.replaceChildren();
  const open=leads.filter(r=>!["won","lost","inactive"].includes(salesStep(r)));
  const value=a=>rupees(a.reduce((s,r)=>s+(r.deal?.value||0),0));
  const won=leads.filter(r=>r.won);
  const inactive=leads.filter(r=>salesStep(r)==="inactive").length;
  byId("inactiveInfo").textContent=inactive?inactive+" cancelled or closed without a sales outcome. These remain in the register and are excluded from open value and Lost.":"";
  byId("inactiveInfo").hidden=!inactive;
  for(const [label,n] of [["Open pipeline",value(open)],["Collected",rupees(won.reduce((s,r)=>s+r.paise,0))],["Hot · open",open.filter(r=>priority(r).heat==="Hot").length],["Win rate",pct(won.length,leads.length)]]){
    const c=node("div");c.append(node("small",label),node("strong",n));totals.append(c);
  }
  for(const [key,title] of Object.entries(steps)){
    const group=leads.filter(r=>salesStep(r)===key);
    const b=node("button",undefined,"lane "+key);
    b.append(node("span",title),node("strong",group.length),node("small",value(group)+" quoted"));
    b.setAttribute("aria-pressed",String(byId("salesFilter").value===key));
    b.onclick=()=>{
      for(const name of ["search","type-filter","stage","heat"])byId(name).value="";
      byId("salesFilter").value=byId("salesFilter").value===key?"":key;
      draw();byId("register").scrollIntoView();
    };
    lanes.append(b);
  }
}
function dealData(){
  const d={step:current&&byId("step").value!=="inactive"&&byId("newStage").value!=="test"?byId("step").value:"new",
    service:byId("service").value,value:Math.round(Number(byId("value").value)*100)};
  for(const k of ["client","scope","business","area","need","budget","start"]){
    const t=byId(["client","scope"].includes(k)?k:"wa-"+k).value.trim();
    if(t)d[k]=t;
  }
  return d;
}
function showRating(){
  const d=dealData(),p=priority({deal:d,stage:byId("newStage").value,won:d.step==="won"});
  byId("rating").textContent=p.heat+" · "+p.score+"/100";
}
function quoteTerms(){
  const key=byId("service").value;
  return key?(packages[key][2]+(["meta","google","both","growth"].includes(key)?" · Media spend is separate.":"")):"";
}
function previewProposal(){
  const d=dealData(),client=d.client;
  if(!client||!d.service||!d.scope||!(d.value>0)||!byId("value").checkValidity()){
    byId("editError").textContent="Add a client, service, positive fee and scope to preview.";
    byId("editError").scrollIntoView({block:"nearest"});return;
  }
  byId("editError").textContent="";
  const sheet=byId("sheet");
  sheet.replaceChildren(node("b","Digital Avalokan AI   /   Service proposal","eyebrow"),
    node("p",stamp(Date.now()).slice(0,10)+"   ·   Prepared for "+client,"muted"),
    node("h2",packages[d.service][0]),node("p",d.scope,"scope"),
    node("strong",rupees(d.value)+" "+quoteTerms()),
    node("p","Next step · Confirm the scope and agree a start date before work begins."),
    node("small","contact@digitalavalokan.com   ·   digitalavalokan.com"));
  byId("proposal").showModal();
}
function setupSales(){
  for(const [k,v] of Object.entries(steps))for(const id of ["step","salesFilter"])byId(id).add(new Option(v,k));
  byId("salesFilter").add(new Option("No outcome","inactive"));
  byId("step").add(new Option("No outcome","inactive"));
  for(const [k,v] of Object.entries(packages))byId("service").add(new Option(v[0],k));
  byId("service").onchange=()=>{
    const pack=packages[byId("service").value];
    byId("terms").textContent=quoteTerms();
    byId("value").value=pack?.[1]||"";
    byId("scope").value=pack?.[3]||"";
  };
  byId("preview").onclick=previewProposal;
  byId("back").onclick=()=>byId("proposal").close();
  byId("print").onclick=()=>window.print();
  byId("goRegister").onclick=()=>byId("register").scrollIntoView();
  byId("edit").oninput=showRating;
  byId("proposal").onclose=()=>byId("sheet").replaceChildren();
  byId("step").onchange=()=>{
    const step=byId("step").value,s=byId("newStage");
    if(step==="inactive"){toggleTime();return;}
    if(step==="lost"){
      s.value=s.value==="booked"?"cancelled":"closed";
    }else if(["closed","cancelled","test"].includes(s.value)||step==="won"&&s.value==="new")s.value=step==="new"?"new":"contacted";
    toggleTime();
  };
  byId("newStage").onchange=()=>{
    const s=byId("newStage").value,d=byId("step");
    if(s==="test")d.value="new";
    else if(["cancelled","closed"].includes(s))d.value=d.value==="lost"?"lost":"inactive";
    else if(["lost","inactive"].includes(d.value)||s==="new"&&d.value==="won")d.value="new";
    if(s==="booked"&&["new","qualified"].includes(d.value))d.value="meeting";
    toggleTime();
  };
  for(const b of document.querySelectorAll("[data-hours]"))b.onclick=()=>byId("reviewAt").value=stamp(Date.now()+Number(b.dataset.hours)*3600000);
}

function flatten(data) {
  const map = new Map(data.tracking.map(x=>[x.id,x]));
  const leads = data.enquiries.map(x=>{
    const follow=map.get(x.id);
    const campaign=[x.utm_source,x.utm_medium,x.utm_campaign].filter(Boolean).join(" / ");
    return {...x,...outcome(follow),deal:follow?.deal,contacted_at:follow?.contacted_at,stage:follow?.stage||"new",appointment:follow?.appointment,review_at:follow?.review_at,version:follow?.updated_at||null,
      channel:"website",campaign:campaign||"Website · untagged"};
  });
  for(const x of data.tracking) if(x.channel!=="website"){
    leads.push({...x,...outcome(x),received_at:x.created_at,business:x.label,campaign:labels[x.channel]+" · "+(isDM(x)?x.dm_keyword:"manual"),version:x.updated_at});
  }
  return leads.sort((a,b)=>Date.parse(b.received_at)-Date.parse(a.received_at));
}
function summary(list, range, now) {
  const from=range?stamp(now-(range-1)*86400000).slice(0,10):"";
  const all=list.filter(x=>stamp(x.received_at).slice(0,10)>=from);
  const valid=all.filter(x=>x.stage!=="test");
  const groups=new Map();
  for (const lead of valid) {
    const g=groups.get(lead.campaign)||[0,0,0,0];
    g[0]++; if(isBooked(lead)) g[1]++;
    if(lead.won){g[2]++;g[3]+=lead.paise;}
    groups.set(lead.campaign,g);
  }
  return {from,all,valid,groups,booked:valid.filter(isBooked).length};
}
// Use the full register so an older open lead cannot drop off a short reporting period.
function followUps(list, now) {
  const day=stamp(now).slice(0,10);
  const tasks=[];
  for(const lead of list){
    if(lead.won&&!isBooked(lead))continue;
    let due,kind,action;
    if(lead.stage==="new"){
      due=Date.parse(lead.received_at)+3600000;
      kind="new";
      action=due<=now?"Reply overdue":"First reply";
    }else if(lead.stage==="contacted"){
      due=lead.review_at?Date.parse(lead.review_at):Date.parse(lead.contacted_at||lead.version||lead.received_at)+86400000;
      kind="contacted";
      action="Review follow-up";
    }else if(isBooked(lead)){
      due=Date.parse(lead.appointment);
      kind="booked";
      action=due<=now?"Record outcome":"Consultation";
    }else continue;
    if(!Number.isFinite(due)||(kind!=="new"&&stamp(due).slice(0,10)>day))continue;
    tasks.push({lead,due,kind,action});
  }
  return tasks.sort((a,b)=>a.due-b.due);
}
function drawQueue(){
  const now=Date.now(), tasks=followUps(records,now);
  const filter=byId("queueFilter").value;
  const matches=tasks.filter(x=>!filter||x.kind===filter);
  const queue=byId("queue");
  queue.replaceChildren();
  byId("queueCount").textContent=matches.length+(matches.length===1?" task · ":" tasks · ")+matches.filter(x=>x.due<=now).length+" due now";
  for(const {lead,due,kind,action} of matches.slice(0,queueLimit)){
    const card=node("article"), info=node("div");
    info.append(node("b",lead.deal?.client||lead.business),node("p",labels[lead.channel]+" · "+stages[kind],"muted"));
    if(!lead.won)info.append(node("span",priority(lead).heat+" · "+steps[salesStep(lead)],"pill "+priority(lead).heat));
    const detail=isDM(lead)?dmDetail(lead):lead.workflow||briefText(lead);
    if(detail)info.append(node("p",detail.slice(0,180),"brief"));
    const time=node("div");
    time.append(node("span",action,"pill "+(due<=now?"due":"")),node("p",date(due),"muted"));
    const button=node("button","Review","light");
    button.setAttribute("aria-label","Review "+lead.business);
    button.onclick=()=>editRecord(lead);
    card.append(info,time,button);
    queue.append(card);
  }
  if(!matches.length)queue.append(node("p","No outstanding tasks for this view today.","muted"));
  byId("moreTasks").hidden=matches.length<=queueLimit;
}
function logout(message=""){
  if(byId("revenueGate")){window.revenueLogout(message);return;}
  token=""; serial++; records=[];counts=[];current=null;
  clearTimeout(expiry);clearInterval(poll);
  byId("proposal").close();byId("sheet").replaceChildren();
  byId("editor").close();
  byId("edit").reset();
  byId("salesFilter").value=byId("heat").value=byId("search").value="";
  byId("type-filter").value="";
  byId("stage").value="";
  queueLimit=5;
  byId("queueFilter").value="";
  for(const field of ["inactiveInfo","pipeline","totals","queue","queueCount","context","rows","campaigns","activity","metrics","sync","editTitle","editError"])byId(field).replaceChildren();
  byId("logout").hidden=byId("dashboard").hidden=true;
  byId("gate").hidden=false;
  byId("status").textContent=message;
  window.google?.accounts.id.disableAutoSelect();
}
async function request(body){
  const credential=token;
  if(!credential)throw Error("Sign in to continue.");
  const response=await fetch(api,{method:"POST",cache:"no-store",credentials:"omit",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+credential},
    body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  if(token!==credential)throw Error("Session changed.");
  if(response.status===401||response.status===403){
    const msg=response.status===403?"This Google account has no owner access.":"Please sign in again.";
    logout(msg);throw Error(msg);
  }
  if(response.status===409) throw Error("The record changed. Close this window and refresh before editing.");
  if(!response.ok)throw Error("Request failed. Check your entries or retry.");
  return response.json();
}
function row(parent,values){
  const tr=node("tr"); for(const value of values)tr.append(node("td",value));parent.append(tr);
}
function draw(){
  drawQueue();
  const {from,all,valid,groups,booked}=summary(records,Number(byId("range").value),Date.now());
  drawPipeline(valid);
  const metrics=byId("metrics");metrics.replaceChildren();
  const tally=k=>counts.filter(c=>c.day>=from&&c.event===k).reduce((n,c)=>n+Number(c.total),0);
  const audits=valid.filter(isAudit);
  for(const [title,total] of [["Landings",tally("landing")],["Audits started",tally("audit_start")],
      ["Reports viewed",tally("audit_complete")],["Audit requests",audits.length],
      ["Audit requests booked",audits.filter(isBooked).length],["All enquiries",valid.length],["New",valid.filter(x=>x.stage==="new").length],
      ["Agency DMs",valid.filter(isDM).length],["Clients won",valid.filter(x=>x.won).length],["Collected",rupees(valid.reduce((n,x)=>n+x.paise,0))],
      ["Consultations booked",booked],["Conversion",pct(booked,valid.length)]]){
    const card=node("article");card.append(node("small",title),node("strong",total,title==="Collected"?"amount":""));metrics.append(card);
  }
  const activity=byId("activity");activity.replaceChildren();
  for(const [code,title] of [["gbp","Google Business Profile"],["google","Other Google traffic"],["google_ads","Google Ads tags"],["meta","Facebook / Instagram"],["linkedin","LinkedIn"],["other","Other / direct"]]){
    const bucket=counts.filter(c=>c.day>=from && c.channel===code);
    row(activity,[title,...["landing","audit_start","audit_complete","consultation_click","email","call","whatsapp"].map(k=>bucket.filter(x=>x.event===k).reduce((n,x)=>n+Number(x.total),0))]);
  }
  const table=byId("campaigns");table.replaceChildren();
  for(const [source,[n,b,w,r]] of groups)row(table,[source,n,b,pct(b,n),w,rupees(r)]);
  if(!groups.size)row(table,["No enquiries",0,0,"—"]);
  const q=byId("search").value.toLowerCase().trim(), stage=byId("stage").value;
  const type=byId("type-filter").value;
  const rows=byId("rows");rows.replaceChildren();
  for(const rec of all){
    if(stage?rec.stage!==stage:rec.stage==="test")continue;
    if(!matchesType(rec,type))continue;
    const step=salesStep(rec),rating=priority(rec);
    if(byId("salesFilter").value&&byId("salesFilter").value!==step)continue;
    if(byId("heat").value&&byId("heat").value!==rating.heat)continue;
    if(![rec.name,rec.business,rec.deal?.client,rec.deal?.service,rec.email,rec.campaign,rec.id,rec.dm_latest,rec.dm_sender,briefText(rec)].join(" ").toLowerCase().includes(q))continue;
    const item=node("article"),head=node("div",undefined,"toolbar");
    const btn=node("button","Update","light");btn.onclick=()=>editRecord(rec);
    head.append(node("b",rec.deal?.client||rec.business),node("span",stages[rec.stage],"pill "+rec.stage),btn);
    if(isAudit(rec))head.insertBefore(node("span","Automation audit","pill"),btn);
    item.append(head,node("p",date(rec.received_at)+" · "+rec.campaign,"muted"));
    if(rec.stage!=="test"){
      const line=node("div",undefined,"signals");
      line.append(node("span",steps[step]||"No outcome","pill"));
      if(!["won","lost","inactive"].includes(step))line.append(node("span",rating.heat+" · "+rating.score,"pill "+rating.heat));
      if(packages[rec.deal?.service])line.append(node("span",packages[rec.deal.service][0]));
      if(rec.deal?.value)line.append(node("b",rupees(rec.deal.value)+" quoted"));
      item.append(line);
    }
    if(isDM(rec)){
      item.append(node("p",dmDetail(rec),"muted"),node("p","Sender reference · "+rec.dm_sender,"muted"),dmLink());
    }
    if(rec.review_at)item.append(node("p","Next follow-up · "+date(rec.review_at)));
    if(briefText(rec))item.append(node("p",briefText(rec),"muted"));
    if(rec.won)item.append(node("p","Client won · "+rupees(rec.paise)+" collected","pill booked"));
    if(isBooked(rec))item.append(node("strong","Consultation · "+date(rec.appointment)));
    if(rec.channel==="website"){
      const details=node("details");
      details.append(node("summary","View request"),node("p",rec.name+" · "+rec.email),node("p",rec.workflow));
      item.append(details);
    }
    rows.append(item);
  }
  if(!rows.childElementCount)rows.append(node("p","No matching enquiries.","muted"));
}
async function refresh(){
  if(!token)return;
  const round=++serial;
  try{
    const data=await request({action:"list"});
    if(round!==serial||!token)return;
    records=flatten(data); counts=data.counts;
    draw();byId("gate").hidden=true;byId("dashboard").hidden=false;
    byId("sync").textContent="Updated "+date(Date.now())+" · Auto-refresh every 60 seconds";
    byId("status").textContent="";
  }catch(e){if(round===serial)byId("status").textContent="Refresh failed. Check your connection and try again.";}
}
const briefFields=["business","area","need","budget","start"];
function briefText(rec){
  return briefFields.map(key=>rec.deal?.[key]||rec.whatsapp_brief?.[key]).filter(Boolean).join(" · ");
}
function toggleTime(){
  const stage=byId("newStage").value;
  const inactiveOption=byId("step").querySelector('[value="inactive"]');
  inactiveOption.disabled=inactiveOption.hidden=!["closed","cancelled"].includes(stage);
  byId("shortcuts").hidden=byId("reviewWhen").hidden=byId("reviewAt").disabled=!current||stage!=="contacted";
  byId("outcome").hidden=byId("amount").disabled=!current||byId("step").value!=="won";
  const needed=Boolean(current)&&stage==="booked";
  byId("slot").required=needed;byId("slot").disabled=byId("when").hidden=byId("bookingHelp").hidden=!needed;
  showRating();
}
function editRecord(rec){
  current=rec;manualId=crypto.randomUUID();
  byId("edit").reset(); byId("manual").hidden=Boolean(rec);byId("existing").hidden=!rec;
  byId("label").required=!rec;
  byId("qualify").disabled=byId("qualify").hidden=false;
  byId("step").value=rec?salesStep(rec):"new";
  byId("service").value=rec?.deal?.service||"";
  byId("terms").textContent=quoteTerms();
  byId("value").value=rec?.deal?.value?rec.deal.value/100:"";
  byId("scope").value=rec?.deal?.scope||"";
  byId("client").value=rec?.deal?.client||(rec?.channel==="website"?rec.business.slice(0,90):"");
  for(const key of briefFields)byId("wa-"+key).value=rec?.deal?.[key]||rec?.whatsapp_brief?.[key]||"";
  byId("reviewAt").value=rec?.review_at?stamp(rec.review_at):"";
  byId("context").textContent=rec?.channel==="website"
    ? [rec.name,rec.email,rec.workflow].filter(Boolean).join("\n") : "";
  byId("editTitle").textContent=rec?rec.business:"New phone or WhatsApp enquiry";
  if(rec&&isDM(rec)){
    byId("context").textContent=labels[rec.channel]+" · "+date(rec.received_at)+"\n"+dmDetail(rec)+"\n";
    byId("context").append(dmLink());
  }
  byId("newStage").value=rec?.stage||"new";

  byId("amount").value=(rec?.paise||0)/100;
  byId("slot").value=rec?.appointment?stamp(rec.appointment):"";
  byId("editor").scrollTop=0;
  byId("editError").textContent="";toggleTime();byId("editor").showModal();
}
async function submitEdit(event){
  event.preventDefault();
  if(byId("save").disabled)return;
  const stage=byId("newStage").value;
  const body=current?{action:"update",id:current.id,version:current.version,stage,
    appointment:stage==="booked"?byId("slot").value+":00+05:30":null}
    :{action:"manual",id:manualId,channel:byId("channel").value,label:byId("label").value.trim()};
  body.deal=dealData();
  if(current){
    body.review_at=stage==="contacted"&&byId("reviewAt").value?byId("reviewAt").value+":00+05:30":null;
    body.won=body.deal.step==="won";
    if(current.won&&!body.won&&!window.confirm("Remove this sale and its recorded amount from reports?"))return;
    body.paise=body.won?Math.round(Number(byId("amount").value)*100):0;
  }
  if((current?.channel||body.channel)==="whatsapp"){
    const entries=briefFields.map(k=>[k,byId("wa-"+k).value.trim()]).filter(([,v])=>v);
    body.whatsapp_brief=entries.length?Object.fromEntries(entries):null;
  }
  if(current && stage==="booked" && (!isBooked(current)||stamp(current.appointment)!==byId("slot").value)
    && !window.confirm("Confirm the consultation agreed with the customer for "+date(body.appointment)+"?"))return;
  if(current && isBooked(current) && stage!=="booked" && !window.confirm("Remove the confirmed consultation from bookings?"))return;
  byId("save").disabled=true;
  try{await request(body);byId("editor").close();await refresh();}
  catch(e){byId("editError").textContent=e.message;}
  finally{byId("save").disabled=false;}
}
function connect({credential}){
  if(token)logout();
  token=credential;
  byId("logout").hidden=false;
  byId("status").textContent="Checking owner access…";
  expiry=setTimeout(()=>logout("Session expired. Sign in to continue."),55*60000);
  poll=setInterval(()=>{if(!document.hidden&&!byId("editor").open)refresh();},60000);
  refresh();
}
function init(){
  if(byId("revenueGate"))return;
  for(const key of Object.keys(stages)){
    for(const field of ["stage","newStage"])byId(field).add(new Option(stages[key],key));
  }
  byId("logout").onclick=()=>logout();
  byId("refresh").onclick=refresh;
  byId("queueFilter").onchange=()=>{queueLimit=5;drawQueue();};
  byId("moreTasks").onclick=()=>{queueLimit+=5;drawQueue();};
  byId("add").onclick=()=>editRecord(null);
  byId("cancel").onclick=()=>byId("editor").close();
  setupSales();
  byId("edit").onsubmit=submitEdit;
  for(const field of ["range","stage","search","type-filter","heat","salesFilter"])byId(field).oninput=draw;
  window.addEventListener("pagehide",()=>logout());
  const script=node("script");
  script.src="https://accounts.google.com/gsi/client";
  script.onload=()=>{
    google.accounts.id.initialize({client_id:clientId,callback:connect,auto_select:false});
    google.accounts.id.renderButton(byId("google"),{type:"standard",theme:"outline",size:"large",text:"signin_with"});
  };
  script.onerror=()=>{byId("status").textContent="Google sign-in could not load. Check your connection and reload.";};
  document.head.append(script);
}
init();
