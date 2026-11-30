/* Local visual QA: allowlisted public GETs, deterministic news, no writes. */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'C:/Users/Otgonbileg/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright');
const BASE = process.env.QA_BASE_URL || 'http://127.0.0.1:5191';
const OUT = path.resolve(__dirname, '../design/zagvar-3/shots/news-intro-hero');
const PUBLIC = new Set(['/api/config/flat','/api/site/public-config','/api/stats','/api/products/content','/api/promotions','/api/policies','/api/safety-notices','/api/safety-guides','/api/loan-tasks/public/products']);
const report = { themes:[], news:[], responsive:[], writes:[], errors:[], checks:{} };
const cache = new Map();
fs.mkdirSync(OUT,{recursive:true});
async function main() {
 const browser = await chromium.launch({headless:true,executablePath:process.env.QA_BROWSER_PATH || 'C:/Users/Otgonbileg/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe'});
 const setup = async ({theme='royal',mobile=false,reduced=false,seen=false,news='empty',width}={}) => {
  const context = await browser.newContext({viewport:{width:width || (mobile?390:1440),height:mobile?844:1000},deviceScaleFactor:1,reducedMotion:reduced?'reduce':'no-preference'});
  if (seen) await context.addInitScript(()=>sessionStorage.setItem('scm-intro-seen','1'));
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(!['GET','HEAD'].includes(req.method())){report.writes.push({method:req.method(),path:u.pathname});return route.abort();}
   if(u.pathname==='/api/news/public' || u.pathname==='/api/blogs') {
    if(news==='error') return route.fulfill({status:503,json:{}});
    const item={id:'qa-post',slug:'qa-published',type:'company',title:'Шалгалтын мэдээ',summary:'Зөвхөн local шалгалтын өгөгдөл.',publishedAt:'2026-11-30T00:00:00Z'};
    return route.fulfill({json:u.pathname==='/api/blogs'?[]:{items:news==='published'?[item]:[]}});
   }
   if(u.pathname.startsWith('/api/')) {
    if(!PUBLIC.has(u.pathname)) return route.fulfill({status:404,json:{}});
    const target='https://scm-okjs.onrender.com'+u.pathname+u.search;
    if(!cache.has(target)) cache.set(target,(async()=>{const r=await context.request.get(target,{timeout:30000});return {status:r.status(),contentType:r.headers()['content-type']||'application/json',body:await r.body()};})());
    return route.fulfill(await cache.get(target));
   }
   if(u.origin===new URL(BASE).origin || u.protocol==='data:' || u.protocol==='blob:') return route.continue();
   if(req.resourceType()==='image' && ['images.unsplash.com','scm-okjs.onrender.com','res.cloudinary.com','www.scm.mn'].includes(u.hostname)) return route.continue();
   return route.fulfill({status:200,body:'',contentType:'text/plain'});
  });
  const page=await context.newPage();page.on('pageerror',e=>report.errors.push(e.message));
  await page.goto(`${BASE}/?theme=${theme}`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(t=>document.documentElement.dataset.scTheme===t,theme);
  return {context,page};
 };
 try {
  if (!process.env.QA_HERO_INTERACTIONS_ONLY) {
  for(const theme of ['ember','sky','ocean','emerald','royal']) {
   const {context,page}=await setup({theme});
   await page.locator('.ij-overlay').waitFor();await page.waitForTimeout(1550);
   const pixels=await page.locator('.ij-scene canvas').evaluate(c=>{const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let r=0,g=0,b=0,n=0;for(let i=0;i<d.length;i+=4){if(d[i+3]>20){r+=d[i];g+=d[i+1];b+=d[i+2];n++;}}return {count:n,mean:[r/n,g/n,b/n].map(Math.round)};});
   assert(pixels.count>100,'intro emblem rendered');
   await page.screenshot({path:path.join(OUT,`${theme}-intro.png`)});
   await page.getByRole('button',{name:'Алгасах'}).click();await page.locator('.ij-overlay').waitFor({state:'detached'});
   await page.waitForTimeout(1700);await page.locator('.sc-hero-frame').hover();
   await page.screenshot({path:path.join(OUT,`${theme}-hero.png`)});
   const art=await page.locator('.sc-line-art').evaluate(n=>{const r=n.getBoundingClientRect(),copy=document.querySelector('.sc-hero-copy').getBoundingClientRect();return {running:n.dataset.running,paths:n.querySelectorAll('path').length,left:r.left,right:r.right,copyRight:copy.right,overflow:document.documentElement.scrollWidth>innerWidth};});
   assert.equal(art.overflow,false);assert(art.paths>=40);assert(art.left>=art.copyRight-15,'separate copy and artwork columns');
   report.themes.push({theme,pixels,art});await context.close();console.log(theme,pixels.mean,art.running);
  }
  assert(new Set(report.themes.map(t=>t.pixels.mean.join(','))).size===5,'all five intro palettes differ');
  for(const news of ['empty','error','published']) {
   const {context,page}=await setup({seen:true,news});await page.waitForTimeout(1300);
   const nav=page.locator('.sc-public-nav').getByRole('button',{name:'Мэдээ / Медиа',exact:true});assert(await nav.isVisible());
   assert(await page.locator('.sc-dock').getByRole('button',{name:'Мэдээ / Медиа',exact:true}).isVisible());
   await nav.click();await page.waitForURL('**/news');await page.waitForTimeout(1300);
   const text=await page.locator('#main-content').innerText();
   assert(news==='published'?text.includes('Шалгалтын мэдээ'):news==='error'?text.includes('боломжгүй'):text.includes('одоогоор')||text.includes('Одоогоор'));
   report.news.push({state:news,route:new URL(page.url()).pathname,theme:await page.evaluate(()=>document.documentElement.dataset.scTheme)});await context.close();
  }
  for(const width of [390,1024,1280]) {
   const {context,page}=await setup({seen:true,mobile:width===390,width});await page.waitForTimeout(1600);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   if(width===390){await page.getByRole('button',{name:'Цэс нээх'}).click();await page.locator('.sc-public-nav').getByRole('button',{name:'Мэдээ / Медиа',exact:true}).click();await page.waitForURL('**/news');}
   await page.screenshot({path:path.join(OUT,`responsive-${width}.png`)});report.responsive.push({width,overflow:false});await context.close();
  }
  }
  const {context,page}=await setup({seen:true});await page.waitForTimeout(1700);await page.locator('.sc-hero-frame').hover();
  const art=page.locator('.sc-line-art');assert.equal(await art.getAttribute('data-running'),'true');
  const a=await art.locator('.sc-line-art__glint').first().evaluate(n=>getComputedStyle(n).strokeDashoffset);await page.waitForTimeout(400);
  const b=await art.locator('.sc-line-art__glint').first().evaluate(n=>getComputedStyle(n).strokeDashoffset);assert.notEqual(a,b);
  await page.getByRole('button',{name:'Слайдын автомат шилжилтийг түр зогсоох'}).click();assert.equal(await art.getAttribute('data-running'),'false');
  report.checks.animationAndPause=true;
  await page.getByRole('button',{name:'Слайдын автомат шилжилтийг үргэлжлүүлэх'}).click();
  await page.locator('#how').scrollIntoViewIfNeeded();await page.waitForTimeout(450);assert.equal(await art.getAttribute('data-running'),'false');
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));await page.waitForTimeout(450);assert.equal(await art.getAttribute('data-running'),'true');
  report.checks.offscreenPause=true;
  await page.getByRole('button',{name:'Дараах слайд',exact:true}).click();await page.waitForTimeout(1000);assert.equal(await art.count(),0);
  await page.getByRole('button',{name:'Өмнөх слайд',exact:true}).click();await page.waitForTimeout(1000);assert.equal(await art.count(),1);
  report.checks.slideIsolation=true;await context.close();
  const reduced=await setup({reduced:true});await reduced.page.waitForTimeout(1300);
  assert.equal(await reduced.page.locator('.ij-overlay').count(),0);
  assert.equal(await reduced.page.locator('.sc-line-art__sculpture').evaluate(n=>getComputedStyle(n).animationName),'none');
  report.checks.reducedMotion=true;await reduced.context.close();
  assert.equal(report.errors.length,0);assert.equal(report.writes.length,0);report.pass=true;
 } finally {await browser.close();fs.writeFileSync(path.join(OUT,process.env.QA_HERO_INTERACTIONS_ONLY?'interaction-results.json':'qa-results.json'),JSON.stringify(report,null,2));}
}
main().then(()=>console.log('PASS')).catch(e=>{report.pass=false;report.errors.push(e.message);fs.writeFileSync(path.join(OUT,process.env.QA_HERO_INTERACTIONS_ONLY?'interaction-results.json':'qa-results.json'),JSON.stringify(report,null,2));console.error(e);process.exitCode=1;});
