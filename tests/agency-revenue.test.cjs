const test = require('node:test'), assert = require('node:assert/strict');
const vm = require('node:vm'), fs = require('node:fs');
const {stripTypeScriptTypes} = require('node:module');
const read = f => fs.readFileSync(f,'utf8');
const shared = stripTypeScriptTypes(read('supabase/functions/_shared/agency-revenue.ts').replace('export function','function'));
const endpoint = stripTypeScriptTypes(read('supabase/functions/agency-owner/index.ts').replace(/^import .*;$/gm,''));
const valid = vm.runInNewContext(shared+';validRevenue');
const payment = {type:'Income',amount:14999.75,date:'2025-01-01',status:'Paid',category:'Monthly retainer',party:'Fixture',notes:''};
const id = '00000000-0000-4000-8000-000000000123';
const crm = {tracking:[
  {id:'abc',stage:'contacted',client_won:true,revenue_inr:20000,channel:'phone',created_at:'2025-01-01',label:'Won'},
  {id:'test',stage:'test',channel:'phone',created_at:'2025-01-02',label:'Spam'},
  {id:'web',stage:'contacted',deal:{step:'proposal',value:10255},channel:'website',updated_at:'2025-02-10T22:05:00Z'}
],enquiries:[{id:'web',business:'<Fixture>',received_at:'2025-02-10'}]};
test('amounts, types, required fields, calendar dates and allowed types only',()=>{
  assert(valid('transactions',payment));
  for(const change of [{amount:0},{amount:-5},{amount:1.999},{date:'2025-02-29'},{date:'2099-10-12'},
    {amount:'10'},{amount:Infinity},{party:' '},{other:'x'},{status:'No'},{type:'Credit'}])
    assert(!valid('transactions',{...payment,...change}));
  assert(valid('transactions',{...payment,status:'Pending',date:'2099-01-01'}));
  assert(!valid('unknown',payment));
  assert(!valid('team',{name:'Founder',status:'Active',role:'Manager',notes:''}));
});
test('owner checks precede revenue queries, writes are idempotent, stale updates and archives conflict',async()=>{
  let handler, rows=[],calls=0;
  const ctx={console,TextDecoder,URL,Response,createRemoteJWKSet:()=>({}),Deno:{serve:f=>handler=f,env:{get:()=>'https://example.org'}},
    jwtVerify:async email=>({payload:{email,email_verified:true}}),
    fetch:async(url,o)=>{
      if(url.includes('/agency_owner_access?'))return Response.json([{mailbox:'owner'}]);
      calls++;
      assert(url.includes('/agency_revenue_records'));
      if(!o.method)return Response.json(rows.filter(x=>!x.archived));
      const r=JSON.parse(o.body);
      if(o.method==='POST'){
        assert.match(o.headers.Prefer,/ignore-duplicates/);
        if(rows.length)return Response.json([]);
        rows=[{...r,version:1}];return Response.json(rows);
      }
      assert.equal(o.method,'PATCH');
      const q=new URL(url).searchParams;
      assert.equal(q.get('id'),'eq.'+id);assert.equal(q.get('kind'),'eq.transactions');
      assert.equal(q.get('archived'),'eq.false');
      if(q.get('version')!=='eq.'+rows[0].version||rows[0].archived)return Response.json([]);
      Object.assign(rows[0],r);return Response.json(rows);
    }};
  vm.runInNewContext(shared+'\n'+endpoint,ctx);
  const send=(body,email='owner')=>handler(new Request('https://example.org',{method:'POST',headers:{
    authorization:email?'Bearer '+email:'',origin:'https://digitalavalokan.com','Content-Type':'application/json'},body:JSON.stringify(body)}));
  const create={action:'revenue_save',kind:'transactions',id,version:0,payload:payment};
  const list={action:'revenue_list'};
  for(const cmd of [list,create,{...create,action:'revenue_archive'}]){
    assert.equal((await send(cmd,'')).status,401);assert.equal((await send(cmd,'someone')).status,403);
  }
  for(const change of [{kind:'other'},{id:'not a uuid'},{version:-1},{payload:null},{version:'0'}])
    assert.equal((await send({...create,...change})).status,422);
  assert.equal(calls,0);
  assert.equal((await send(create)).status,200);assert.equal((await send(create)).status,409);
  assert.equal((await send({...create,version:1})).status,200);
  assert.equal((await send({...create,version:1})).status,409);
  assert.equal((await (await send(list)).json()).rows.length,1);
  assert.equal((await send({...create,version:2,action:'revenue_archive'})).status,200);
  assert.equal((await (await send(list)).json()).rows.length,0);
});
function ui(){
  const map=new Map();
  const el=id=>{
    if(!map.has(id))map.set(id,{innerHTML:'',value:'',setAttribute(){},classList:{add(){},remove(){},toggle(){}},
      replaceChildren(){this.innerHTML=''},focus(){},addEventListener(){}});
    return map.get(id);
  };
  const document={getElementById:id=>el('#'+id),querySelector:el,body:el('body'),addEventListener(){}};
  const ctx=vm.createContext({document,window:{scrollTo(){}},crypto,clearTimeout});
  vm.runInContext(read('owner.js'),ctx);
  vm.runInContext(read('agency-revenue.js').replace(/startRevenue\(\);\s*\}\)\(\);\s*$/,
    'globalThis.testUI={project,views,navigate,openModal,clearSession,mrr,income,expense,openPros,load(d){db=d;state.month="2025-01"}};})();'),ctx);
  return {el,...ctx.testUI};
}
test('all ten modules render with no demo or stored browser data and clear on logout',()=>{
  const a=ui();assert.equal(Object.keys(a.views).length,10);
  assert.doesNotMatch(read('agency-revenue.js'),/localStorage|sessionStorage|Demo Summit|DA-DEMO/);
  for(const view in a.views){a.navigate(view);assert.match(a.el('#content').innerHTML,/<h1>/)}
  for(const kind of ['team','clients','prospects','tasks','proposals','transactions']){
    a.openModal(kind);assert.match(a.el('#fields').innerHTML,/<input/);
  }
  a.clearSession();assert.equal(a.el('#content').innerHTML,'');assert.equal(a.el('#fields').innerHTML,'');
  assert(a.el('#workspace').hidden);
});
test('cash, retainers, CRM pipeline, spam exclusion and IST follow-up remain separate',()=>{
  const a=ui();
  const rows=[payment,{...payment,status:'Pending'},{...payment,type:'Expense',amount:200.25},
    {...payment,date:'2025-02-01'},{...payment,status:'Cancelled'}].map((payload,i)=>({id:String(i),version:1,kind:'transactions',payload}));
  rows.push({id:'client',version:1,kind:'clients',payload:{name:'Fixture',fee:5000,status:'Active',start:'2025-01-01'}});
  const data=a.project(rows,crm);a.load(data);
  assert.equal(a.income(),14999.75);assert.equal(a.expense(),200.25);assert.equal(a.mrr(),5000);
  assert.equal(data.prospects.length,2);assert.equal(a.openPros().length,1);assert.equal(a.openPros()[0].value,102.55);
  assert.equal(data.tasks[0].date,'2025-02-12');assert.equal(data.tasks[0].time,'03:35');
  for(const view in a.views){a.navigate(view);assert(!a.el('#content').innerHTML.includes('<Fixture>'))}
  assert(a.views.prospects().includes('Open CRM'));
});
test('simulated sign-in, form save and refresh, logout clears session and ignores late data',async()=>{
  const elements=new Map(), listeners={};
  function element(name){
    if(!elements.has(name))elements.set(name,{id:name,hidden:true,innerHTML:'',value:'',style:{},
      classList:{add(){},remove(){},toggle(){}},setAttribute(){},replaceChildren(){this.innerHTML=''},
      focus(){},addEventListener(k,f){this[k]=f}});
    return elements.get(name);
  }
  let signIn,script,rows=[],writes=0,pending;
  const google={accounts:{id:{initialize(opts){signIn=opts.callback},renderButton(){},disableAutoSelect(){}}}};
  const document={getElementById:element,querySelector:s=>element(s.slice(1)),body:element('body'),
    head:{append(el){script=el}},createElement:element,addEventListener:(k,f)=>listeners[k]=f};
  const ctx=vm.createContext({document,window:{google,addEventListener(){},scrollTo(){}},google,crypto,
    FormData:class {get(k){return payment[k]}},setTimeout(){return 1},clearTimeout(){},AbortSignal,
    fetch:async (url,options)=>{
      assert.equal(options.headers.Authorization,'Bearer sample');
      const command=JSON.parse(options.body);
      if(command.action==='list')return Response.json(crm);
      if(command.action==='revenue_list')return pending||Response.json({rows});
      assert.equal(command.action,'revenue_save');
      assert.equal(command.version,0);assert(valid(command.kind,command.payload));writes++;
      rows.push({...command,version:1});return Response.json({ok:true});
    }});
  vm.runInContext(read('owner.js'),ctx);
  vm.runInContext(read('agency-revenue.js'),ctx);
  const click=action=>listeners.click({target:{closest:()=>({dataset:{action}})}});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  assert.equal(element('workspace').hidden,true);
  script.onload();signIn({credential:'sample'});await flush();
  assert.equal(element('workspace').hidden,false);
  click('nav:revenue');click('add:transactions');
  element('month').value='2025-01';element('month').validity={valid:true};element('month').matches=()=>false;
  listeners.change({target:element('month')});
  const submit=()=>element('recordForm').submit({preventDefault(){},target:{}});
  submit();submit();await flush();assert.equal(writes,1);
  assert.match(element('content').innerHTML,/₹14,999.75/);
  let release;
  pending=new Promise(resolve=>release=resolve);
  const refresh=element('reloadData').onclick();
  element('signOut').onclick();release(Response.json({rows}));await refresh;
  assert.equal(element('workspace').hidden,true);
  assert.equal(element('content').innerHTML,'');
  assert.equal(vm.runInContext('token',ctx),'');
});
