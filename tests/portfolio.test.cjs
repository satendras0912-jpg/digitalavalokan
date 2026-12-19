const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const read=file=>readFileSync(file,'utf8');
const projects={
  'salessetu':'Lead workflow',
  'kavyarpit-realty':'Property website',
  'avalokan-books':'Digital storefront'
};
test('portfolio links, contact routes, sitemap and canonical URLs agree',()=>{
  const root='https://digitalavalokan.com';
  const listing=read('portfolio.html');
  const sitemap=read('sitemap.xml');
  for(const slug of Object.keys(projects)){
    const url='/case-studies/'+slug;
    const page=read(url.slice(1)+'.html');
    assert(listing.includes('href="'+url+'"'));
    assert(page.includes('rel="canonical" href="'+root+url+'"'));
    assert(page.includes('href="/contact?example='+slug+'#workflow-review"'));
    assert.equal(sitemap.split('<loc>'+root+url+'</loc>').length,2);
  }
  assert(!sitemap.includes(root+'/owner'));
  assert(read('salessetu.html').includes('data-event="salessetu_demo_click"'));
});
test('agency brief carries only allowed example names and preserves source attribution',async()=>{
  for(const [key,topic] of [...Object.entries(projects),['__proto__',''],['salessetu&service=meta-ads','Meta Ads management']]){
    let submit,posted;
    const brief={value:'Set up an appointment workflow',maxLength:2000};
    const title={textContent:'Your enquiry'};
    const form={action:'local-mock',querySelector:()=>({}),elements:{namedItem:()=>brief},
      addEventListener:(name,fn)=>submit=fn,reset(){}};
    const nodes={'workflow-review':form,'review-title':title,'enquiry-status':{focus(){}}};
    vm.runInNewContext(read('workflow-review.js'),{
      document:{getElementById:id=>nodes[id],dispatchEvent(){}},
      sessionStorage:{getItem:()=>JSON.stringify({utm_source:'google',utm_campaign:'gbp_test'})},
      location:{search:'?example='+key},crypto,Event,URLSearchParams,AbortSignal,
      FormData:class {constructor(){return [['workflow',brief.value]]}},
      fetch:async(url,opts)=>{
        assert.equal(url,'local-mock');posted=opts.body;
        return Response.json({reference:posted.get('request_id')});
      }
    });
    await submit({preventDefault(){}});
    const prefix=topic?topic+' — ':'';
    assert.equal(title.textContent,topic?topic+' enquiry':'Your enquiry');
    assert.equal(brief.maxLength+prefix.length,2000);
    assert.equal(posted.get('workflow'),prefix+brief.value);
    assert.equal(posted.get('utm_campaign'),'gbp_test');
  }
});
