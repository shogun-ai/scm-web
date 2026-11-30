/* Local, read-only browser QA. Never forwards mutating requests or admin endpoints. */
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Otgonbileg/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const BASE = process.env.QA_BASE_URL || 'http://127.0.0.1:5191';
const OUTPUT = path.resolve(__dirname, '../design/zagvar-3/shots/themes-full');
const REMOTE = 'https://scm-okjs.onrender.com';
const allowedApi = new Set(['/api/config/flat','/api/site/public-config','/api/stats','/api/products/content','/api/promotions','/api/policies','/api/news/public','/api/blogs','/api/safety-notices','/api/safety-guides','/api/loan-tasks/public/products','/api/loan-tasks/public/products/biz_loan']);
const cache = new Map();
let fixtureProduct = false;
const report = { base: BASE, checkedAt: new Date().toISOString(), pages: [], blockedWrites: [], unhandledApis: [], errors: [], warnings: [] };
fs.mkdirSync(OUTPUT, { recursive: true });
const ratio = (a,b) => { const l=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);return (Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05); };
const rgb = s => (s.match(/[\d.]+/g)||[]).map(Number);
async function main() {
 const browser=await chromium.launch({headless:true,executablePath:process.env.QA_BROWSER_PATH||'C:/Users/Otgonbileg/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe'});
 try {
  const context=await browser.newContext({ viewport:{width:1440,height:1000},deviceScaleFactor:1 });
  await context.addInitScript(()=>{sessionStorage.setItem('scm-intro-seen','1');});
  await context.route('**/*', async route=>{
   const request=route.request(),url=new URL(request.url()),method=request.method();
   if (!['GET','HEAD'].includes(method)) {report.blockedWrites.push({method,path:url.pathname});return route.abort();}
   if (url.pathname.startsWith('/api/')) {
    if(fixtureProduct && url.pathname==='/api/loan-tasks/public/products/biz_loan')return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({enabled:true,product:{productKey:'biz_loan',name:'Шалгалтын бизнесийн зээл',version:1,baseProductEnabled:true,subProducts:[],steps:[{id:'contact',title:'Холбоо барих',fields:[{key:'qa_name',kind:'custom',type:'text',label:'Шалгалтын нэр',required:true},{key:'qa_yes',kind:'custom',type:'yesno',label:'Шалгалтын сонголт',required:false}]}]}})});
    if (/^\/api\/(?:loan-tasks|trusts)\/upload\/qa-/.test(url.pathname)) {
     const token=url.pathname.split('/').pop(),status=token==='qa-invalid'?410:token==='qa-error'?503:200;
     return route.fulfill({status,contentType:'application/json',body:JSON.stringify(status===200?{applicationReference:'QA-LOCAL-ONLY',expiresAt:'2099-12-31T00:00:00Z',items:[{key:'qa_document',label:'Шалгалтын баримт',accept:['pdf'],maxFiles:1,maxSizeMb:2}]}:{message:'Local QA fixture'})});
    }
    if (url.pathname.startsWith('/api/news/public/qa-')) {
     const slug=url.pathname.split('/').pop(),status=slug==='qa-missing'?404:slug==='qa-error'?503:200;
     return route.fulfill({status,contentType:'application/json',body:JSON.stringify(status===200?{item:{id:'qa-news',slug,type:'education',title:'Санхүүгийн төлөвлөлт: дараагийн алхам',summary:'Энэ бол зөвхөн local браузерын шалгалтын мэдээний өгөгдөл.',body:'Төлөвлөгөө гаргах\n\nОрлого, зарлагаа харьцуулж зорилгоо тодорхойлоорой.',category:'Санхүүгийн боловсрол',publishedAt:'2026-11-30T00:00:00.000Z'}}:{})});
    }
    if (url.pathname==='/api/bot/node/start') return route.fulfill({status:200,contentType:'application/json',body:'{}'});
    if (!allowedApi.has(url.pathname)) {report.unhandledApis.push(url.pathname);return route.fulfill({status:404,contentType:'application/json',body:'{}'});}
    const target=REMOTE+url.pathname+url.search;
    if (!cache.has(target)) cache.set(target,(async()=>{
     try {const response=await context.request.get(target,{timeout:45000,headers:{Accept:'application/json'}});return {status:response.status(),contentType:response.headers()['content-type']||'application/json',body:await response.body()};}
     catch(error){report.errors.push(`Public GET failed: ${url.pathname}: ${error.message}`);return {status:503,contentType:'application/json',body:Buffer.from('{}')};}
    })());
    return route.fulfill(await cache.get(target));
   }
   if (url.origin===new URL(BASE).origin || url.protocol==='data:' || url.protocol==='blob:') return route.continue();
   if (['images.unsplash.com','scm-okjs.onrender.com','www.scm.mn','scm.mn','res.cloudinary.com'].includes(url.hostname) && request.resourceType()==='image') return route.continue();
   if (request.resourceType()==='image') return route.abort();
   return route.fulfill({status:200,contentType:'text/plain',body:''});
  });
  const page=await context.newPage();
  page.on('pageerror',error=>report.errors.push(error.message));
  const inspect=async(theme,routeName,mobile=false)=>{
   await page.setViewportSize(mobile?{width:390,height:844}:{width:1440,height:1000});
   await page.goto(`${BASE}${routeName}${routeName.includes('?')?'&':'?'}theme=${theme}`,{waitUntil:'domcontentloaded'});
   await page.waitForFunction(t=>document.documentElement.dataset.scTheme===t,theme,{timeout:15000});
   await page.waitForTimeout(process.env.QA_CHECKS_ONLY ? 1300 : 2800);
   await page.evaluate(async()=>{await document.fonts.ready;});
   // Trigger in-view reveal animations before full-page capture.
   if (!process.env.QA_CHECKS_ONLY) {
    for(let y=0;y<await page.evaluate(()=>document.documentElement.scrollHeight);y+=760){await page.evaluate(y=>window.scrollTo({top:y,behavior:'instant'}),y);await page.waitForTimeout(110);}
    await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.waitForTimeout(900);
   }
   const state=await page.evaluate(()=>{
    const style=n=>getComputedStyle(n),root=style(document.documentElement),h=document.querySelector('.sc-page-hero-frame')||document.querySelector('.sc-public-page .sc-on-dark'),cta=document.querySelector('.sc-btn-primary,.sc-btn:not(.sc-btn-ghost),button[type=submit]');
    const sections=[...document.querySelectorAll('section[id]')].map(n=>({id:n.id,bg:style(n).backgroundImage,color:style(n).color,dark:n.classList.contains('sc-dark')}));
    const over=[...document.querySelectorAll('body *')].filter(n=>{const r=n.getBoundingClientRect();return r.width&&style(n).position!=='fixed'&&(r.right>innerWidth+1||r.left< -1);}).slice(0,12).map(n=>({tag:n.tagName,class:n.className?.baseVal??n.className,right:Math.round(n.getBoundingClientRect().right),left:Math.round(n.getBoundingClientRect().left)}));
    return {theme:document.documentElement.dataset.scTheme,surface:document.documentElement.dataset.surface,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:document.documentElement.scrollWidth>innerWidth,h1:document.querySelector('h1')?.textContent,h1Count:document.querySelectorAll('h1').length,pageHero:!!h,heroBackground:h?style(h).backgroundImage:null,tokens:{cta:root.getPropertyValue('--cta').trim(),accent:root.getPropertyValue('--accent').trim(),paper:root.getPropertyValue('--paper').trim(),ink:root.getPropertyValue('--ink').trim()},cta:cta?{text:cta.textContent,color:style(cta).color,bg:style(cta).backgroundColor}:null,sections,over};
   });
   const slug=routeName==='/'?'home':routeName.slice(1).replace(/[^a-z0-9-]+/gi,'-');
   const prefix=`${theme}-${mobile?'mobile':'desktop'}-${slug}`;
   if (!process.env.QA_CHECKS_ONLY) {
   await page.screenshot({path:path.join(OUTPUT,`${prefix}-full.png`),fullPage:true});
   if(routeName!=='/') await page.screenshot({path:path.join(OUTPUT,`${prefix}-viewport.png`)});
   if(routeName==='/'){
    await page.locator('#financials').scrollIntoViewIfNeeded();await page.waitForTimeout(700);
    await page.screenshot({path:path.join(OUTPUT,`${prefix}-middle.png`)});
   }
   }
   if(state.cta&&rgb(state.cta.bg)[3]!==0){state.ctaContrast=ratio(rgb(state.cta.color),rgb(state.cta.bg));}
   report.pages.push({route:routeName,mobile,...state});
   console.log(JSON.stringify({theme,route:routeName,mobile,overflow:state.overflow,pageHero:state.pageHero,h1:state.h1,ctaContrast:state.ctaContrast}));
  };
  if (!process.env.QA_REGRESSIONS_ONLY) {
  for(const theme of ['ember','sky','ocean','emerald','royal']) await inspect(theme,'/');
  for(const theme of ['emerald','royal']) for(const routeName of ['/loan-request','/calculator','/products/biz_loan','/financials']) await inspect(theme,routeName);
  for(const routeName of ['/news/qa-published','/news/qa-missing','/news/qa-error']) await inspect('royal',routeName);
  for(const token of ['qa-ready','qa-invalid','qa-error']) await inspect('emerald',`/loan-request?upload=${token}`);
  await inspect('royal','/trust-request?upload=qa-ready');
  fixtureProduct=true;await inspect('emerald','/loan-request?product=biz_loan');fixtureProduct=false;
  await inspect('royal','/onboarding');
  await inspect('sky','/',true);
  for(const routeName of ['/loan-request','/calculator','/products/biz_loan','/financials']) await inspect('sky',routeName,true);
  await inspect('royal','/loan-request',true);
  }
  report.regressions={};
  await page.setViewportSize({width:1440,height:1000});
  fixtureProduct=true;
  await page.goto(`${BASE}/loan-request?product=biz_loan&theme=emerald`,{waitUntil:'domcontentloaded'});await page.waitForTimeout(1800);
  await page.locator('#tf-qa_name').fill('Local QA');
  await page.locator('label').filter({hasText:/^Тийм$/}).click();
  report.regressions.taskFormName=await page.locator('#tf-qa_name').inputValue()==='Local QA';
  report.regressions.taskFormSelection=await page.getByRole('radio',{name:'Тийм',exact:true}).isChecked();
  fixtureProduct=false;
  await page.goto(`${BASE}/calculator?theme=royal`,{waitUntil:'domcontentloaded'});await page.waitForTimeout(1700);
  await page.locator('#calc-amount').fill('12000000');
  await page.getByRole('button',{name:'Хугацааны эцэст',exact:true}).click();
  report.regressions.calculatorMethod=await page.getByRole('button',{name:'Хугацааны эцэст',exact:true}).getAttribute('aria-pressed')==='true';
  report.regressions.calculatorAmount=(await page.locator('#calc-amount').inputValue()).replaceAll(',','')==='12000000';
  const schedule=page.getByRole('button',{name:'Төлбөрийн хуваарь харах',exact:true});
  if(await schedule.isEnabled()){await schedule.click();report.regressions.calculatorSchedule=await page.getByRole('button',{name:'Хуваарь хаах',exact:true}).getAttribute('aria-expanded')==='true';}else report.regressions.calculatorSchedule=false;
  await page.goto(`${BASE}/?theme=royal`,{waitUntil:'domcontentloaded'});await page.waitForTimeout(1700);
  const faq=page.locator('#faq button[aria-expanded]').first();
  const original=await faq.getAttribute('aria-expanded');await faq.click();report.regressions.faqToggle=(await faq.getAttribute('aria-expanded'))!==original;
  await faq.focus();await page.keyboard.press('Enter');report.regressions.faqKeyboard=(await faq.getAttribute('aria-expanded'))===original;
  report.regressions.focusOutline=await faq.evaluate(n=>({style:getComputedStyle(n).outlineStyle,width:getComputedStyle(n).outlineWidth,color:getComputedStyle(n).outlineColor}));
  await page.locator('.sc-public-nav').getByRole('button',{name:'Хүсэлт гаргах'}).click();
  await page.waitForURL('**/loan-request');
  await page.waitForTimeout(1000);
  report.regressions.previewNavigation=await page.evaluate(()=>document.documentElement.dataset.scTheme==='royal'&&!!document.querySelector('.sc-page-hero'));
  await page.goBack();await page.waitForTimeout(1000);
  report.regressions.previewBack=await page.evaluate(()=>document.documentElement.dataset.scTheme==='royal'&&!!document.querySelector('#home'));
  await page.goto(`${BASE}/loan-request?theme=emerald`,{waitUntil:'domcontentloaded'});await page.waitForTimeout(1800);
  const checkbox=page.locator('input[type=checkbox]').first();
  if(await checkbox.count()){await checkbox.check();report.regressions.formCheckbox=await checkbox.isChecked();}else report.regressions.formCheckbox='No checkbox in initial step';
  await page.goto(`${BASE}/login?theme=royal`,{waitUntil:'domcontentloaded'});await page.waitForTimeout(1800);
  report.regressions.loginInputs=await page.locator('input').count();
  // Simulate only the root CSS scope, never authenticate or read any real admin data.
  report.adminCssIsolation=await page.evaluate(()=>{
   const root=document.documentElement,originalSurface=root.dataset.surface,originalTheme=root.dataset.scTheme;
   root.dataset.surface='admin';const samples={};
   for(const theme of ['ember','royal']){root.dataset.scTheme=theme;const s=getComputedStyle(document.body);samples[theme]={font:s.fontFamily,bg:s.backgroundImage};}
   root.dataset.surface=originalSurface;root.dataset.scTheme=originalTheme;
   return {method:'CSS root scope simulation; no admin authentication',...samples,same:samples.ember.font===samples.royal.font&&samples.ember.bg===samples.royal.bg};
  });
  report.additionalRoutes=[];
  for(const routeName of ['/trust-request','/trust-calculator','/privacy-policy','/terms','/policies','/news']){
   await page.goto(`${BASE}${routeName}?theme=royal`,{waitUntil:'domcontentloaded'});await page.waitForTimeout(1300);
   report.additionalRoutes.push(await page.evaluate(route=>({route,overflow:document.documentElement.scrollWidth>innerWidth,hero:!!document.querySelector('.sc-page-hero-frame'),h1:document.querySelector('h1')?.textContent}),routeName));
  }
  const requiredChecks=['taskFormName','taskFormSelection','calculatorMethod','calculatorAmount','calculatorSchedule','faqToggle','faqKeyboard','previewNavigation','previewBack'];
  report.pass=report.pages.every(p=>!p.overflow&&p.surface==='public'&&(p.route==='/'||p.pageHero)&&(p.route==='/'||p.h1Count===1))&&report.errors.length===0&&report.blockedWrites.length===0&&report.adminCssIsolation.same&&requiredChecks.every(key=>report.regressions[key]===true)&&report.additionalRoutes.every(p=>!p.overflow&&p.hero)&&report.regressions.loginInputs>=2;
  fs.writeFileSync(path.join(OUTPUT,process.env.QA_REGRESSIONS_ONLY?'regression-results.json':'qa-results.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify({pass:report.pass,pages:report.pages.length,errors:report.errors,unhandledApis:[...new Set(report.unhandledApis)],blockedWrites:report.blockedWrites}));
  if(!report.pass)process.exitCode=1;
 } finally {await browser.close();}
}
main().catch(error=>{
 report.pass=false;report.errors.push(error.message);
 fs.writeFileSync(path.join(OUTPUT,process.env.QA_REGRESSIONS_ONLY?'regression-results.json':'qa-results.json'),JSON.stringify(report,null,2));
 console.error(error);process.exitCode=1;
});
