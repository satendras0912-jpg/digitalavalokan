// No direct database access from the browser. Called after agency-owner verification.
const services = ['Digital Marketing','Automation Setup','Business Growth System','Business SEO','Other'];
const notes = 'optional', owner = 'owner', date = 'date', amount = 'amount';
type Field = string | string[];
const schema: Record<string, Record<string, Field>> = {
  prospects: {
    business:'text', contact:'optional', location:'text', source:['Existing network','Referral','LinkedIn','Research','Webinar','Organic content','Other'],
    service:services, stage:['Identified','Contacted','Interested','Qualified','Demo completed','Proposal sent','Won','Lost'],
    value:amount, owner, next:'optionalDate', created:date, notes
  },
  tasks: {
    title:'text', business:'text', date, time:'time', kind:['Follow-up','Meeting','Demo','Delivery review','Other'],
    owner, status:['Pending','Completed','Cancelled'], notes
  },
  proposals: {
    business:'text', service:services, amount, date, valid:date,
    stage:['Draft','Sent','Under review','Accepted','Rejected'], owner, notes
  },
  clients: {
    name:'text', service:services, owner, status:['Onboarding','Active','Paused','Churned'],
    fee:amount, setup:amount, start:date, renew:'optionalDate', notes
  },
  transactions: {
    date, type:['Income','Expense'], category:['Monthly retainer','Setup fee','Delivery','Software','Operations','Marketing','Other'],
    party:'text', amount, status:['Pending','Paid','Cancelled'], notes
  },
  team: {name:'text',role:'text',status:['Active','Planned','Inactive'],notes}
};
const uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function validField(type:Field, val:unknown, key:string) {
  if(type==='amount') return typeof val==='number' && val>=0 && val<=1e8 &&
    Math.round(val*100)/100===val;
  if(typeof val!=='string'||val.length>(key==='notes'?1200:180)||val!==val.trim()) return false;
  if(Array.isArray(type))return type.includes(val);
  if(!val)return type==='optional'||type==='optionalDate';
  if(type==='date'||type==='optionalDate')return /^20\d\d-\d\d-\d\d$/.test(val) &&
    Number.isFinite(Date.parse(val)) && new Date(val).toISOString().slice(0,10)===val;
  if(type==='time')return /^([01]\d|2[0-3]):[0-5]\d$/.test(val);
  if(type==='owner')return val==='Founder'||uuid4.test(val);
  return !(key==='notes'?/[\x00-\x09\x0b-\x1f]/:/[\x00-\x1f]/).test(val);
}
export function validRevenue(kind:string, payload:Record<string,unknown>) {
  if(!Object.hasOwn(schema,kind)||!payload||typeof payload!=='object'||Array.isArray(payload))return false;
  const fields=schema[kind];
  if(Object.keys(payload).length!==Object.keys(fields).length ||
    !Object.entries(fields).every(([k,t])=>validField(t,payload[k],k)))return false;
  if(kind==='transactions' && (!payload.amount || (payload.status==='Paid' &&
    String(payload.date)>new Date(Date.now()+19800000).toISOString().slice(0,10))))return false;
  if(kind==='proposals' && String(payload.valid)<String(payload.date))return false;
  if(kind==='clients' && payload.renew && String(payload.renew)<String(payload.start))return false;
  if(kind==='team' && String(payload.name).toLowerCase()==='founder')return false;
  return true;
}
