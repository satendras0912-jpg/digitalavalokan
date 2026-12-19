// Only approved browser identifiers reach this module. Never pass an enquiry object.
type Measurement={
  enquiry_id:string; event_key:string; page:string;
  fbp:string|null; fbc:string|null; ga_client:string|null; browser_agent:string|null;
};
const pixel="1238589571824106";
const measurementId="G-7B8Y4SK4V4";
const database=async(path:string,method:string,data:unknown)=>{
  const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const result=await fetch(Deno.env.get("SUPABASE_URL")+"/rest/v1/agency_measurement"+path,{
    method,headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",
      Prefer:"return=representation"+(method==="POST"?",resolution=ignore-duplicates":"")},
    body:JSON.stringify(data),signal:AbortSignal.timeout(4000)
  });
  if(!result.ok)throw Error("Measurement record unavailable");
  return (await result.json())[0] as Measurement|undefined;
};
async function deliver(url:string,body:unknown,meta:boolean){
  const result=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body),signal:AbortSignal.timeout(5000)});
  if(!result.ok || (meta&&(await result.json()).events_received!==1))throw Error("Event rejected");
}
async function sendMeta(item:Measurement,kind:"Lead"|"Schedule"){
  if(!(item.fbp||item.fbc)||!item.browser_agent)return;
  const token=Deno.env.get("DA_META_CAPI_TOKEN");
  if(!token)throw Error("Meta not configured");
  const event={
    event_name:kind,event_time:Math.floor(Date.now()/1000),
    event_id:kind==="Lead"?item.event_key:"booked-"+item.event_key,
    action_source:"website",event_source_url:"https://digitalavalokan.com/"+item.page,
    user_data:{client_user_agent:item.browser_agent,...(item.fbp?{fbp:item.fbp}:{}),...(item.fbc?{fbc:item.fbc}:{})}
  };
  await deliver("https://graph.facebook.com/v24.0/"+pixel+"/events",{access_token:token,data:[event]},true);
  await database("?enquiry_id=eq."+item.enquiry_id,"PATCH",kind==="Lead"?{meta_lead_sent:true}:{meta_booked_sent:true});
}
async function sendGoogle(item:Measurement){
  if(!item.ga_client)return;
  const key=Deno.env.get("DA_GA4_API_SECRET");
  if(!key)throw Error("Analytics not configured");
  const body={client_id:item.ga_client,consent:{ad_user_data:"DENIED",ad_personalization:"DENIED"},
    events:[{name:"consultation_booked",params:{lead_type:item.page==="automation-audit"?"automation_audit":"agency_workflow_review"}}]};
  await deliver("https://www.google-analytics.com/mp/collect?measurement_id="+measurementId+"&api_secret="+encodeURIComponent(key),body,false);
  await database("?enquiry_id=eq."+item.enquiry_id,"PATCH",{ga_booked_sent:true});
}
export async function recordLead(id:string,field:(s:string)=>string,agent:string){
  const ga=field("ga_client"),browser=field("fbp"),click=field("fbc");
  const ga_client=/^\d{1,20}\.\d{1,20}$/.test(ga)?ga:null;
  const fbp=/^fb\.\d{1,2}\.\d{10,14}\.\d{1,35}$/.test(browser)?browser:null;
  const fbc=/^fb\.\d{1,2}\.\d{10,14}\.[a-zA-Z0-9_-]{1,220}$/.test(click)?click:null;
  const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
  if(!(ga_client||fbp||fbc)||!uuid.test(field("event_key"))||!uuid.test(field("withdrawal_key")))return;
  const item=await database("","POST",{enquiry_id:id,event_key:field("event_key"),withdrawal_key:field("withdrawal_key"),
    ga_client,fbp,fbc,browser_agent:fbp||fbc?agent.slice(0,400):null,
    page:field("workflow").startsWith("Automation audit | Consultation request\n")||field("workflow")==="Automation audit | Consultation request"?"automation-audit":"contact"});
  if(item)await sendMeta(item,"Lead");
}
export async function recordBooking(id:string){
  // Claim a confirmed booking once, even across concurrent edits and reschedules.
  const cut=new Date(Date.now()-30*86400000).toISOString();
  const item=await database("?enquiry_id=eq."+id+"&first_booking=is.null&captured_at=gte."+cut,"PATCH",{first_booking:new Date().toISOString()});
  if(item)await Promise.all([sendGoogle(item),sendMeta(item,"Schedule")]);
}
