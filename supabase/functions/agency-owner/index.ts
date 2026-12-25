// The browser presents a Google ID token, not a Supabase user token.
// Only the bounded, unauthenticated counter is available without owner verification.
import { validRevenue } from "../_shared/agency-revenue.ts";
import { recordBooking } from "../_shared/measurement.ts";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@6.1.0";
const client = "1071616217585-kvuqnvu10o3a1f5eqnn64k1blh60rv6l.apps.googleusercontent.com";

const origins = new Set(["https://digitalavalokan.com","https://www.digitalavalokan.com"]);
const keys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function db(resource:string, opts:RequestInit = {}) {
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const result = await fetch(Deno.env.get("SUPABASE_URL")+"/rest/v1/"+resource,{
    ...opts, headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json",...opts.headers}
  });
  if(!result.ok) throw new Error("Storage unavailable");
  const data = await result.text();
  return data ? JSON.parse(data) : null;
}

async function pageAll(resource:string) {
  const rows:Record<string,unknown>[] = [];
  for(let offset=0; ;offset+=500) {
    const part = await db(resource+"&limit=500&offset="+offset);
    rows.push(...part);
    if(part.length<500) return rows;
  }
}

async function read(req:Request) {
  const reader=req.body?.getReader();
  if(!reader) throw Error();
  let size=0, text="";
  const decoder=new TextDecoder();
  while(true){
    const {value,done}=await reader.read();
    if(done) break;
    size+=value.length;
    if(size>12288){await reader.cancel();throw Error();}
    text+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(text+decoder.decode());
}

Deno.serve(async(req:Request)=>{
  const origin=req.headers.get("origin")||"";
  if(!origins.has(origin)) return new Response(null,{status:403});
  const headers={"Access-Control-Allow-Origin":origin,"Vary":"Origin","Cache-Control":"no-store",
    "Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, content-type",
    "Access-Control-Max-Age":"600","X-Content-Type-Options":"nosniff"};
  const reply=(data:unknown,status=200)=>Response.json(data,{headers,status});
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(req.method!=="POST") return reply({},405);
  if(!req.headers.get("content-type")?.startsWith("application/json"))return reply({},415);
  let body;
  try {body=await read(req);} catch {return reply({},400);}
  if(!body || typeof body!=="object") return reply({},400);
  if(body.action==="withdraw"){
    if(!uuid.test(body.key)||!["ga","meta"].includes(body.field))return reply({},400);
    const remove=body.field==="ga"?{ga_client:null}:{fbp:null,fbc:null,browser_agent:null};
    try{
      await db("agency_measurement?withdrawal_key=eq."+body.key,{method:"PATCH",body:JSON.stringify(remove)});
      return reply({ok:true});
    }catch{return reply({},503);}
  }
  if(body.action==="count"){
    if(!["gbp","google","google_ads","meta","linkedin","other"].includes(body.channel)||!["call","whatsapp","landing","audit_start","audit_complete","consultation_click","email"].includes(body.event))return reply({},400);
    try {
      await db("rpc/agency_count_event",{method:"POST",body:JSON.stringify({p_channel:body.channel,p_event:body.event})});
      return reply({ok:true});
    }catch{return reply({},503);}
  }
  const bearer=req.headers.get("authorization")||"";
  if(!bearer.startsWith("Bearer ")||bearer.length>6000)return reply({},401);
  try {
    const {payload}=await jwtVerify(bearer.slice(7),keys,{
      audience:client,issuer:["https://accounts.google.com","accounts.google.com"],
      algorithms:["RS256"],requiredClaims:["sub","exp","iat","email","email_verified"],maxTokenAge:"1h"
    });
    if(payload.email_verified!==true||typeof payload.email!=="string"||(payload.azp&&payload.azp!==client))return reply({},403);
    const allowed=await db("agency_owner_access?select=mailbox&limit=1");
    if(allowed.length!==1||payload.email!==allowed[0].mailbox)return reply({},403);
  }catch{return reply({},401);}
  try {
    if(body.action==="revenue_list"){
      const rows=await pageAll("agency_revenue_records?archived=eq.false&select=id,kind,payload,version&order=id");
      return reply({rows});
    }
    if(body.action==="revenue_save" || body.action==="revenue_archive"){
      const {id,kind,payload,version}=body;
      const archive=body.action==="revenue_archive";
      if(typeof id!=="string" || !uuid.test(id) || typeof kind!=="string" ||
        !["prospects","tasks","proposals","clients","transactions","team"].includes(kind) ||
        !Number.isSafeInteger(version) || version<0 || version>=2147483647 ||
        (archive ? version===0 : !validRevenue(kind,payload)))return reply({},422);
      if(!archive && payload.owner && payload.owner!=="Founder"){
        const member=await db("agency_revenue_records?kind=eq.team&archived=eq.false&select=id&id=eq."+payload.owner);
        if(member.length!==1)return reply({},422);
      }
      const table="agency_revenue_records";
      const changed=version===0
        ? await db(table,{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
            body:JSON.stringify({id,kind,payload})})
        : await db(table+"?id=eq."+id+"&kind=eq."+kind+"&version=eq."+version+"&archived=eq.false",{
            method:"PATCH",headers:{Prefer:"return=representation"},
            body:JSON.stringify({...(archive?{archived:true}:{payload}),version:version+1,updated_at:new Date().toISOString()})});
      if(changed?.length!==1)return reply({},409);
      return reply({ok:true});
    }
    if(body.action==="list"){
      const [enquiries,tracking,counts]=await Promise.all([
        pageAll("workflow_review_enquiries?lead_type=eq.agency_workflow_review&select=id,received_at,name,business,email,workflow,utm_source,utm_medium,utm_campaign&order=received_at.desc,id"),
        pageAll("agency_followups?select=*&order=id"),
        pageAll("agency_click_totals?select=*&order=day.desc,channel,event")
      ]);
      return reply({enquiries,tracking,counts});
    }
    const deal=body.deal;
    if(deal!==undefined){
      if(!deal || typeof deal!=="object" || Array.isArray(deal) ||
         !["new","qualified","meeting","proposal","won","lost"].includes(deal.step) ||
         !["","video","meta","google","both","workflow","growth","enterprise"].includes(deal.service) ||
         !Number.isSafeInteger(deal.value)||deal.value<0||deal.value>99999999999999 ||
         Object.entries(deal).some(([k,v])=> {
           if(["step","service","value"].includes(k))return false;
           if(!["business","area","need","budget","start","client","scope"].includes(k))return true;
           return typeof v!=="string" || v.length>(k==="scope"?650:k==="client"?90:70) ||
             /[\x00-\x09\x0b-\x1f]/.test(v) || (k!=="scope" && v.includes("\n"));
         }))return reply({},422);
      if(body.action==="manual" && deal.step!=="new")return reply({},422);
      if(body.action==="update" && ((deal.step==="won")!==body.won ||
          (deal.step==="lost"&&!["closed","cancelled"].includes(body.stage)) ||
          (["closed","cancelled"].includes(body.stage)&&!["new","lost","won"].includes(deal.step)) ||
          (body.stage==="test"&&deal.step!=="new")))return reply({},422);
    }
    const brief=body.whatsapp_brief;
    if(brief!=null && (typeof brief!=="object" || Array.isArray(brief) ||
      Object.entries(brief).some(([k,v])=>!["business","area","need","budget","start"].includes(k)
        || typeof v!=="string" || v.length>70 || !v.trim() || /[\x00-\x1f]/.test(v))))return reply({},422);
    if(body.action==="manual"){
      if(brief!=null && body.channel!=="whatsapp")return reply({},422);
      if(!["phone","whatsapp"].includes(body.channel)||typeof body.label!=="string"||
        !body.label.trim()||body.label.length>100||!uuid.test(body.id))return reply({},422);
      await db("agency_followups",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},
        body:JSON.stringify({id:body.id,channel:body.channel,label:body.label.trim(),stage:"new",deal,whatsapp_brief:brief??null})});
      return reply({ok:true});
    }
    if(body.action==="update"){
      if(!uuid.test(body.id)||!["new","contacted","booked","cancelled","closed","test"].includes(body.stage))return reply({},422);
      const sale=body.won!==undefined;
      if(sale&&(typeof body.won!=="boolean"||!Number.isSafeInteger(body.paise)||body.paise<0||
          body.paise>99999999999999||(!body.won&&body.paise!==0)||
          (body.won&&["test","cancelled","new"].includes(body.stage))))return reply({},422);
      if(body.review_at!=null && (body.stage!=="contacted" || typeof body.review_at!=="string" ||
        !/^20\d\d-\d\d-\d\dT\d\d:\d\d:00\+05:30$/.test(body.review_at) ||
        !Number.isFinite(Date.parse(body.review_at))))return reply({},422);
      if(body.version===null && brief!=null)return reply({},422);
      const patch={deal,
        ...(brief!==undefined?{whatsapp_brief:brief}:{}),
        ...(body.stage==="contacted"&&body.review_at===undefined?{}:{review_at:body.review_at??null}),
        ...(sale?{client_won:body.won,revenue_inr:body.paise/100}:{}),stage:body.stage,appointment:null as string|null,updated_at:new Date().toISOString()};
      if(body.stage==="booked"){
        if(typeof body.appointment!=="string"||!/^20\d\d-\d\d-\d\dT\d\d:\d\d:00\+05:30$/.test(body.appointment)||!Number.isFinite(Date.parse(body.appointment)))return reply({},422);
        patch.appointment=body.appointment;
      }
      if(body.version===null){
        const existing=await db("workflow_review_enquiries?select=id&lead_type=eq.agency_workflow_review&id=eq."+body.id);
        if(existing.length!==1)return reply({},404);
        const added=await db("agency_followups",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates,return=representation"},
          body:JSON.stringify({id:body.id,enquiry_id:body.id,channel:"website",...patch})});
        if(!added?.length)return reply({},409);
      }else{
        if(typeof body.version!=="string"||!Number.isFinite(Date.parse(body.version)))return reply({},422);
        const changed=await db("agency_followups?id=eq."+body.id+"&updated_at=eq."+encodeURIComponent(body.version)+(brief!==undefined?"&channel=eq.whatsapp":""),
          {method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(patch)});
        if(!changed?.length)return reply({},409);
      }
      if(body.stage==="booked"){
        EdgeRuntime.waitUntil(recordBooking(body.id).catch(()=>console.warn("Agency booking measurement failed")));
      }
      return reply({ok:true});
    }
    return reply({},400);
  }catch{return reply({},503);}
});
