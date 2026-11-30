/* Read-only local browser checks for the persistent public quick-action rail. */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Otgonbileg/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const BASE = process.env.QA_BASE_URL || 'http://127.0.0.1:5191';
const OUT = path.resolve(__dirname, '../design/zagvar-3/shots/quick-actions');
const SELECTOR = process.env.QA_DOCK_SELECTOR || '.sc-quick-actions';
const PUBLIC = new Set(['/api/config/flat','/api/site/public-config','/api/stats','/api/products/content','/api/promotions','/api/policies','/api/loan-tasks/public/products']);
const report = { checkedAt:new Date().toISOString(), checks:[], layouts:[], errors:[], writes:[], failedPublicGets:[], blockedApis:[] };
const cache = new Map();
fs.mkdirSync(OUT,{recursive:true});
function check(ok,name,detail){report.checks.push({name,pass:!!ok,...(detail===undefined?{}:{detail})});console.log(`${ok?'PASS':'FAIL'} ${name}`);}
const intersects=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top);
async function main(){
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_BROWSER_PATH||'C:/Users/Otgonbileg/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe'});
 const context=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});
 await context.addInitScript(()=>sessionStorage.setItem('scm-intro-seen','1'));
 await context.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(!['GET','HEAD'].includes(req.method())){report.writes.push({method:req.method(),path:u.pathname});return route.abort();}
  if(u.pathname==='/api/news/public'||u.pathname==='/api/blogs')return route.fulfill({json:u.pathname==='/api/blogs'?[]:{items:[]}});
  if(u.pathname.startsWith('/api/')){
   if(!PUBLIC.has(u.pathname)){report.blockedApis.push(u.pathname);return route.fulfill({status:404,json:{}});}
   const target='https://scm-okjs.onrender.com'+u.pathname+u.search;
   if(!cache.has(target))cache.set(target,(async()=>{
    try{const r=await context.request.get(target,{timeout:30000,headers:{Accept:'application/json'}});return {status:r.status(),contentType:r.headers()['content-type']||'application/json',body:await r.body()};}
    catch(e){report.failedPublicGets.push({path:u.pathname,error:e.message});return {status:503,json:{}};}
   })());return route.fulfill(await cache.get(target));
  }
  if(u.origin===new URL(BASE).origin||['data:','blob:'].includes(u.protocol))return route.continue();
  if(req.resourceType()==='image'&&['images.unsplash.com','scm-okjs.onrender.com','res.cloudinary.com','www.scm.mn','scm.mn'].includes(u.hostname))return route.continue();
  return route.fulfill({status:200,body:'',contentType:'text/plain'});
 });
 const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));
 const rail=()=>page.locator(SELECTOR);
 const action=name=>rail().getByRole('button',{name,exact:true});
 const shot=name=>page.screenshot({path:path.join(OUT,`${name}.png`)});
 const settle=()=>page.waitForTimeout(950);
 const snapshot=()=>page.evaluate(selector=>{
  const el=document.querySelector(selector),rect=n=>{const r=n.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
  if(!el)return null;
  const style=getComputedStyle(el),chat=document.querySelector('button[aria-label="Чатыг нээх"]');
  return {viewport:{width:innerWidth,height:innerHeight},rail:rect(el),position:style.position,overflow:document.documentElement.scrollWidth>innerWidth,theme:document.documentElement.dataset.scTheme,same:el===window.__qaQuickRail,buttons:[...el.querySelectorAll('button')].map(b=>({name:b.getAttribute('aria-label')||b.textContent,rect:rect(b),active:b.getAttribute('aria-current'),pressed:b.getAttribute('aria-pressed'),hit:(()=>{const r=b.getBoundingClientRect(),at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return at===b||b.contains(at);})()})),chat:chat?rect(chat):null};
 },SELECTOR);
 try{
  for(const viewport of [{width:1440,height:1000},{width:1280,height:900},{width:390,height:844},{width:320,height:740},{width:844,height:390}]){
   const key=`${viewport.width}x${viewport.height}`;await page.setViewportSize(viewport);
   await page.goto(`${BASE}/?theme=royal`,{waitUntil:'domcontentloaded'});
   await rail().waitFor({state:'visible',timeout:15000});await settle();
   await page.evaluate(selector=>{window.__qaQuickRail=document.querySelector(selector);},SELECTOR);
   let state=await snapshot();report.layouts.push({key,route:'home',...state});
   check(!state.overflow,`${key} home no overflow`);
   check(state.buttons.length===3,`${key} three actions`);
   check(state.buttons.every(b=>b.rect.width>=44&&b.rect.height>=44&&b.hit),`${key} accessible visible targets`,state.buttons);
   check(state.rail.left>=0&&state.rail.right<=viewport.width&&state.rail.top>=0&&state.rail.bottom<=viewport.height,`${key} rail inside viewport`,state.rail);
   check(!state.chat||!intersects(state.rail,state.chat),`${key} chat launcher separate`);
   if(viewport.width===1440)await shot('desktop-home');
   await action('Зээлийн тооцоолуур').click();await page.waitForURL(url=>url.pathname==='/calculator');await settle();
   state=await snapshot();report.layouts.push({key,route:'calculator',...state});
   check(state.same,`${key} same rail after loan route`);check(state.theme==='royal',`${key} theme preserved after loan route`);
   check(state.buttons.some(b=>b.name==='Зээлийн тооцоолуур'&&b.active),`${key} loan active marker`);
   check(!state.overflow,`${key} calculator no overflow`);
   if(viewport.width===1440||viewport.width===390||viewport.width===320)await shot(`${key}-calculator`);
   await page.locator('#calc-amount').fill('12000000');check((await page.locator('#calc-amount').inputValue()).replaceAll(',','')==='12000000',`${key} calculator input usable`);
   await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));await settle();
   state=await snapshot();check(state.same,`${key} same rail after scrolling`);
   const controls=await page.locator('#main-content input,#main-content select,#main-content button[type=submit]').evaluateAll(nodes=>nodes.filter(n=>!n.disabled).map(n=>{const r=n.getBoundingClientRect();return {tag:n.tagName,id:n.id,left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};}).filter(r=>r.width&&r.height&&r.top<innerHeight&&r.bottom>0));
   check(controls.every(r=>!intersects(r,state.rail)),`${key} bottom controls not covered`,controls.filter(r=>intersects(r,state.rail)));
   if(viewport.width===390)await shot('mobile-calculator-bottom');
   await action('Итгэлцлийн тооцоолуур').click();await page.waitForURL(url=>url.pathname==='/trust-calculator');await settle();
   state=await snapshot();check(state.same&&state.theme==='royal',`${key} same rail/theme after trust route`);
   check(state.buttons.some(b=>b.name==='Итгэлцлийн тооцоолуур'&&b.active),`${key} trust active marker`);
   if(viewport.width===1440)await shot('desktop-trust');
   await action('Холбоо барих').click();await page.waitForURL(url=>url.pathname==='/'&&url.hash==='#contact');
   await page.waitForFunction(()=>{const el=document.getElementById('contact');if(!el)return false;const r=el.getBoundingClientRect();return r.top<innerHeight&&r.bottom>0;},{timeout:12000});await settle();
   state=await snapshot();report.layouts.push({key,route:'contact',...state});
   check(state.same&&state.theme==='royal',`${key} same rail/theme after contact route`);
   check(!state.overflow,`${key} contact no overflow`);
   if(viewport.width===1440||viewport.width===390)await shot(`${key}-contact`);
  }
  await page.setViewportSize({width:1440,height:1000});await page.goto(`${BASE}/?theme=emerald`,{waitUntil:'domcontentloaded'});await rail().waitFor();await settle();
  await action('Зээлийн тооцоолуур').focus();await page.keyboard.press('Tab');
  check(await action('Итгэлцлийн тооцоолуур').evaluate(n=>n===document.activeElement),'keyboard Tab follows action order');
  const focus=await action('Итгэлцлийн тооцоолуур').evaluate(n=>({style:getComputedStyle(n).outlineStyle,width:getComputedStyle(n).outlineWidth,color:getComputedStyle(n).outlineColor}));
  check(focus.style!=='none'&&parseFloat(focus.width)>0,'keyboard visible focus',focus);
  await page.keyboard.press('Enter');await page.waitForURL(url=>url.pathname==='/trust-calculator');await settle();
  check(await page.evaluate(()=>document.documentElement.dataset.scTheme==='emerald'),'keyboard activation preserves emerald theme');
  await page.emulateMedia({reducedMotion:'reduce'});await settle();
  const reducedA=await rail().evaluate(n=>({transform:getComputedStyle(n).transform,animation:getComputedStyle(n).animationName}));await page.waitForTimeout(350);
  const reducedB=await rail().evaluate(n=>({transform:getComputedStyle(n).transform,animation:getComputedStyle(n).animationName}));
  check(JSON.stringify(reducedA)===JSON.stringify(reducedB),'reduced-motion rail stable',{before:reducedA,after:reducedB});
  await shot('reduced-motion-trust');
  for(const routeName of ['/login','/shogun-studio']){await page.goto(`${BASE}${routeName}?theme=royal`,{waitUntil:'domcontentloaded'});await settle();check(await rail().count()===0,`rail hidden on ${routeName}`);}
  check(report.writes.length===0,'no attempted writes',report.writes);check(report.errors.length===0,'no browser runtime errors',report.errors);
 }catch(error){report.errors.push(error.message);check(false,'harness completed',error.message);}
 finally{report.pass=report.checks.every(c=>c.pass)&&report.errors.length===0;fs.writeFileSync(path.join(OUT,'qa-results.json'),JSON.stringify(report,null,2));await browser.close();}
 console.log(JSON.stringify({pass:report.pass,checks:report.checks.length,failures:report.checks.filter(c=>!c.pass),errors:report.errors,writes:report.writes,blockedApis:[...new Set(report.blockedApis)]}));
 if(!report.pass)process.exitCode=1;
}
main().catch(error=>{console.error(error);process.exitCode=1;});
