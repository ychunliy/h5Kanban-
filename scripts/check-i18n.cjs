const {chromium}=require('C:/Users/Administrator/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const h5='http://127.0.0.1:5173',erp='http://127.0.0.1:5174';
const folder=path.resolve('test-results/i18n');fs.mkdirSync(folder,{recursive:true});
const errors=[],report=[];
const asset={id:'i18n-asset',name:'测试产品名称.jpg',originalName:'测试产品名称.jpg',kind:'image',type:'素材',series:'GR-Pro',model:'型号A',status:'published',size:1234,mime:'image/svg+xml',url:'/demo/i18n.svg',coverUrl:'/demo/i18n.svg',createdAt:'2026-12-07T06:00:00Z',updatedAt:'2026-12-07T06:00:00Z',demo:false,importedFromOss:false,...Object.fromEntries(['sourceType','aspectRatio','vehicleBrand','vehicleBrandModel','commercialUseStatus','licenseTerm','operatorName','theme','creator','sku','source','platform'].map(k=>[k,''])),...Object.fromEntries(['type','series','model','sourceType','theme','source','aspectRatio','vehicleBrand','commercialUseStatus'].map(k=>[k+'Tags',[]]))};
const metadata=Object.fromEntries(['type','series','model','sku','platform','creator','theme','source','sourceType','aspectRatio','vehicleBrand','commercialUseStatus'].map(k=>[k,[]]));
const account={id:1,username:'admin',role:'super_admin',modules:[],status:1};
async function mock(context,isH5){await context.route('**/api/**',async route=>{
 const p=new URL(route.request().url()).pathname;
 if(!p.startsWith('/api/'))return route.fallback();
 let body;
 if(isH5){
  if(p.includes('/viewer/session'))body={authenticated:true,user:{username:'test',emailVerified:true}};
  else if(p==='/api/auth/session')body={authenticated:true};
  else if(p==='/api/catalog')body={total:1,images:1,videos:0,types:[],series:[],models:[],demo:false};
  else if(p.includes('metadata-options'))body=metadata;
  else if(p.endsWith('/stats'))body={total:1,published:1,drafts:0,bytes:1234};
  else if(p.includes('h5-accounts'))body={items:[],total:0};
  else body={items:[asset],total:1,page:1,pageSize:12};
 }else{
  let data=[];
  if(p==='/api/users/me')data=account;
  else if(p==='/api/access/modules')data=[{key:'materials',label:'素材管理'},{key:'tasks',label:'任务管理'}];
  else if(p==='/api/access/roles'||p==='/api/roles')data=[{id:1,name:'super_admin',display_name:'超级管理员',is_system:1,modules:['materials','tasks'],user_count:1}];
  else if(p==='/api/access/users')data={list:[account],total:1};
  else if(p.includes('metadata-options')){body=metadata;}
  else if(p.startsWith('/api/media-admin/assets')){body={items:[asset],total:1,page:1,pageSize:20};}
  else if(p.startsWith('/api/media-admin/h5-accounts')){body={items:[],total:0};}
  else if(p==='/api/task-categories'||p.includes('categories'))data=[{id:1,name:'用户自定义分类',prefix:'TEST',color:'#3b82f6'}];
  else if(p.includes('kanban'))data=[{category:{id:1,name:'用户自定义分类'},tasks:[]}];
  else if(p.includes('b2b-orders/options'))data={departments:[],docTypes:[],statuses:[],salesPeople:[]};
  else if(p.includes('b2b-orders'))data={list:[],total:0,summary:{total:0,amount:0,quantity:0}};
  else if(p==='/api/orders'||p==='/api/products'||p==='/api/users'||p==='/api/tasks'||p==='/api/inventory')data={list:[],total:0};
  body??={code:200,data};
 }
 await route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(body)});
 });
 await context.route('**/demo/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#dadfd6"/></svg>'}));
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 try{
  for(const [base,isH5]of [[h5,true],[erp,false]]){
   for(const [language,browserLocale] of [['zh-CN','zh-TW'],['en','en-GB'],['fr','fr-CA'],['it','it-IT'],['de','de-AT'],['es','es-MX'],['ja','ja-JP'],['en','ko-KR']]){
    const context=await browser.newContext({viewport:{width:1440,height:1000},locale:browserLocale});
    await context.addInitScript(()=>{
      localStorage.setItem('h5-locale','ja');localStorage.setItem('erp-locale','ja');
      localStorage.setItem('locale','ja');localStorage.setItem('language','ja');
    });
    await mock(context,isH5);
    const page=await context.newPage();page.setDefaultTimeout(15000);
    page.on('pageerror',e=>errors.push((isH5?'H5 ':'ERP ')+e.message));
    page.on('console',message=>{
     if(message.text().includes('Message compilation error'))errors.push((isH5?'H5 ':'ERP ')+message.text());
    });
    await page.goto(base+'/login');
    const heading=page.locator(isH5?'h1':'.right-title');await heading.waitFor();
    await page.waitForFunction(lang=>document.documentElement.lang===lang,language);
    assert.equal(await page.locator('select, .language-select').count(),0);
    const title=await heading.innerText();
    await page.reload();await heading.waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'),language);
    assert.equal(await heading.innerText(),title);
    const engine=await page.evaluate(async()=>{
     const {i18n,t,locale}=await import('/src/i18n/index.ts');
     const language=locale.value;
     const params={p0:'test@example.com | {business-name}'};
     const label=t('移除 {p0}',params);
     const messages=i18n.global.getLocaleMessage(language);
     const expected=t('权限管理');
     const english=i18n.global.t('权限管理',{}, {locale:'en'});
     const reduced={...messages};delete reduced['权限管理'];
     i18n.global.setLocaleMessage(language,reduced);
     const fallback=t('权限管理');
     i18n.global.setLocaleMessage(language,messages);
     return {standardEngine:t===i18n.global.t,label,expected,english,fallback};
    });
    assert.equal(engine.standardEngine,true);
    assert.ok(engine.label.includes('test@example.com | {business-name}'));
    if(language!=='en')assert.equal(engine.fallback,engine.english);
    report.push({project:isH5?'H5':'ERP',language,vueI18n:true,interpolation:true,fallback:true});
    report.push({project:isH5?'H5':'ERP',browserLocale,language,title,autoDetected:true,reload:true});
    if(language==='de'){
     await page.screenshot({path:path.join(folder,(isH5?'h5':'erp')+'-login-de.png'),fullPage:true});
     if(!isH5)await page.evaluate(()=>{localStorage.setItem('token','browser-test');localStorage.setItem('userInfo',JSON.stringify({id:1,username:'admin',role:'super_admin',modules:[]}))});
     const routes=isH5?['/','/register','/forgot-password','/bind-email','/admin','/admin/h5-accounts']:['/homeView','/products','/creatProduct','/tasks','/orders','/b2b-orders','/materials','/h5-login-info','/departments','/permissions','/profile','/shop-stats','/logistics','/no-access'];
     for(const url of routes){
      await page.goto(base+url);await page.waitForTimeout(600);
      assert.equal(await page.locator('html').getAttribute('lang'),'de');
      const body=await page.locator('body').innerText();assert.ok(body.length>20,url);
      const chinese=body.split('\n').filter(line=>/[\u3400-\u9fff]/.test(line)&&!line.includes('测试产品')&&!line.includes('用户自定义')&&!line.includes('粤ICP备'));
      report.push({project:isH5?'H5':'ERP',route:url,chinese});
      if(isH5&&url==='/'){
       await page.locator('.ref-search input').fill('测试产品');
       await page.locator('.ref-search').evaluate(form=>form.requestSubmit());
       await page.getByText(asset.name,{exact:true}).first().waitFor();
      }
      if(url==='/materials')await page.getByText(asset.name,{exact:true}).first().waitFor();
      if(url==='/permissions'||url==='/materials'||url==='/')await page.screenshot({path:path.join(folder,(isH5?'h5':'erp')+(url==='/'?'-library':url.replaceAll('/','-'))+'-de.png'),fullPage:true});
     }
    }
    if(language==='fr')for(const width of [390,768]){
     await page.setViewportSize({width,height:900});await page.goto(base+'/login');await heading.waitFor();await page.waitForTimeout(1000);
     await page.screenshot({path:path.join(folder,(isH5?'h5':'erp')+'-login-fr-'+width+'.png'),fullPage:true});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Login horizontal overflow '+base+' '+width);
     assert.ok(await page.locator(isH5?'.auth-form':'.login-btn').evaluate(element=>{
       const rect=element.getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth+1;
     }),'Login form clipped '+base+' '+width);
    }
    await page.goto(base+'/login');
    await page.evaluate(()=>{
     Object.defineProperty(navigator,'languages',{configurable:true,get:()=>['it-CH']});
     window.dispatchEvent(new Event('languagechange'));
    });
    await page.waitForFunction(()=>document.documentElement.lang==='it');
    report.push({project:isH5?'H5':'ERP',browserLocale,event:'languagechange',language:'it'});
    await context.close();
   }
  }
  assert.deepEqual(errors,[]);
 }finally{fs.writeFileSync(path.join(folder,'report.json'),JSON.stringify({report,errors},null,2));await browser.close()}
 console.log('I18N_BROWSER_OK',report.length,'automatic language and page checks; report:',path.join(folder,'report.json'));
})().catch(e=>{console.error(e);process.exitCode=1});
