const fs=require('fs');const {chromium}=require('playwright');
const cookie=fs.readFileSync(__dirname+'/out/cookie.txt','utf8').trim();
(async()=>{const b=await chromium.launch();
for(const [w,h,sf,tag] of [[1440,900,2,'d'],[390,844,1,'m']]){
 const ctx=await b.newContext({viewport:{width:w,height:h},deviceScaleFactor:sf});
 await ctx.addCookies([{name:'ep_ops',value:cookie,domain:'localhost',path:'/'}]);
 const p=await ctx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
 for(const [n,u] of [['tree','?view=tree'],['conn','?view=connections'],['check','?view=checklist'],['s1','?step=1'],['s3','?step=3'],['s4','?step=4'],['s7','?step=7'],['old','?tab=circle']]){
  const r=await p.goto('http://localhost:3100/ops/programs/P-ss-open-sessions'+u,{waitUntil:'networkidle'});
  const ov=await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);
  console.log(tag,n,r.status(),'overflow',ov);
  await p.screenshot({path:`${__dirname}/out/pd/${tag}-${n}.png`,fullPage:true});}
 console.log('errs',errs);await ctx.close();}
await b.close();})();
