import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
assert.equal(process.env.CI,'true');
const profile=await mkdtemp(join(tmpdir(),'services-account-chrome-'));
const browser=spawn(process.env.CHROME_BIN??'google-chrome',['--headless=new','--no-sandbox','--disable-dev-shm-usage','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
const origin='http://localhost:3000';
let ws;
try{
 let port;
 for(let i=0;i<200&&!port;i++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);}catch{}if(!port)await new Promise(r=>setTimeout(r,100));}
 assert.ok(port);
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 let seq=0;
 const send=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++seq;const timer=setTimeout(()=>{ws.removeEventListener('message',receive);reject(Error('Chrome timeout '+method));},10000);
  function receive(event){const r=JSON.parse(event.data);if(r.id!==id)return;clearTimeout(timer);ws.removeEventListener('message',receive);if(r.error)reject(Error(method));else resolve(r.result);}
  ws.addEventListener('message',receive);ws.send(JSON.stringify({id,method,params}));
 });
 const failures=[];
 const accountResponses=[];
 const accountRequests=new Map();
 const assets=new Map();
 ws.addEventListener('message',event=>{
  const e=JSON.parse(event.data),p=e.params;
  if(e.method==='Network.requestWillBeSent'){
   const u=new URL(p.request.url);
   if(u.origin===origin&&u.pathname.startsWith('/api/account/'))accountRequests.set(p.requestId,{path:u.pathname,method:p.request.method});
   if(u.origin===origin&&u.pathname.startsWith('/_next/'))assets.set(p.requestId,u.pathname.slice(0,200));
  }
  if(e.method==='Network.responseReceived'&&accountRequests.has(p.requestId))accountResponses.push({...accountRequests.get(p.requestId),status:p.response.status});
  if(e.method==='Network.loadingFailed'&&accountRequests.has(p.requestId))accountResponses.push({...accountRequests.get(p.requestId),failed:true});
  if(e.method==='Network.responseReceived'&&assets.has(p.requestId)&&p.response.status>=400)failures.push({asset:assets.get(p.requestId),status:p.response.status});
  if(e.method==='Network.loadingFailed'&&assets.has(p.requestId))failures.push({asset:assets.get(p.requestId),failed:true,blocked:p.blockedReason??null});
  if(e.method==='Runtime.exceptionThrown')failures.push({exception:true,script:p.exceptionDetails.url?.startsWith(origin+'/_next/')?new URL(p.exceptionDetails.url).pathname.slice(0,200):null});
 });
 await send('Network.enable');
 await send('Runtime.enable');
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert.ok(!r.exceptionDetails);return r.result.value;};
 const wait=async(expression,label)=>{for(let i=0;i<400;i++){try{if(await evaluate(expression))return;}catch{}await new Promise(r=>setTimeout(r,100));}const diagnostic=await evaluate(`({ready:document.readyState,signupRadio:!![...document.querySelectorAll('label')].find(x=>x.textContent.trim()==='Тіркелу'),checkboxes:document.querySelectorAll('input[type=checkbox]').length,scripts:document.scripts.length,alert:!!document.querySelector('[role=alert]')})`).catch(()=>null);assert.fail(label+' '+JSON.stringify({ui:diagnostic,assetFailures:failures.slice(0,20),assetRequests:assets.size,accountResponses:accountResponses.slice(-20)}));};
 const pointer=async(point)=>{assert.ok(point,'visible pointer target');await send('Input.dispatchMouseEvent',{type:'mouseMoved',...point});await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});};
 const click=async(label)=>{const point=await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(label)}&&!x.disabled);if(!b)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return r.width&&r.height?{x:r.x+r.width/2,y:r.y+r.height/2}:null;})()`);assert.ok(point,label);await pointer(point);};
 const fill=async(selector,value)=>{assert.equal(await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return false;e.focus();return true;})()`),true);await send('Input.insertText',{text:value});};
 await send('Page.navigate',{url:origin+'/kk/account/login'});
 await wait('!!document.querySelector("#account-contact")','login rendered');
 // Exercise a trusted browser pointer event, not a synthetic DOM click.
 const selectSignup=async()=>{
  const point=await evaluate(`(()=>{const l=[...document.querySelectorAll('label')].find(x=>x.textContent.trim()==='Тіркелу');if(!l)return null;l.scrollIntoView({block:'center'});const r=l.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  assert.ok(point,'signup label visible');
  await pointer(point);
 };
 for(let attempt=0;attempt<10;attempt++){
  if(await evaluate("document.querySelectorAll('input[type=checkbox]').length===2"))break;
  await selectSignup();
  await new Promise(r=>setTimeout(r,500));
 }
 await wait("document.querySelectorAll('input[type=checkbox]').length===2",'signup hydrated after pointer interaction');
 await fill('#account-contact','demo-'+randomBytes(8).toString('hex')+'@example.test');
 for(let index=0;index<2;index++){
  const point=await evaluate(`(()=>{const e=document.querySelectorAll('input[type=checkbox]')[${index}];if(!e||e.checked)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  assert.ok(point,'consent must initially be unchecked');await pointer(point);
 }
 await wait("[...document.querySelectorAll('input[type=checkbox]')].filter(x=>x.checked).length===2",'explicit consent checked');
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Код алу'&&!x.disabled)`,'consent enabled');
 assert.equal(accountResponses.filter(x=>x.path==='/api/account/otp/start'&&x.method==='POST').length,0,'no OTP request before explicit submission');
 await click('Код алу');
 await wait('!!document.querySelector("#account-code")','OTP form');
 assert.ok(accountResponses.some(x=>x.path==='/api/account/otp/start'&&x.method==='POST'&&x.status>=200&&x.status<300),'browser OTP start must succeed through ingress');
 const otp=JSON.parse(execFileSync('docker',['compose','--env-file','.env.demo-auth','-f','compose.yaml','-f','compose.auth.yaml','exec','-T','backend','cat','/tmp/services-demo-otp.json'],{encoding:'utf8',timeout:10000}));
 assert.equal(otp.purpose,'SIGN_UP');
 await fill('#account-code',otp.code);
 await click('Растау');
 await wait('location.pathname==="/kk/account"&&document.querySelector("h1")?.textContent==="Менің аккаунтым"','authenticated account');
 const cookies=(await send('Network.getCookies',{urls:[origin]})).cookies;
 assert.ok(cookies.some(x=>x.name==='__Host-services_account_web'&&x.httpOnly&&x.secure));
 assert.equal(await evaluate('document.cookie.includes("__Host-services_account_web")'),false);
 await send('Page.reload',{ignoreCache:true});
 await wait('document.readyState==="complete"&&location.pathname==="/kk/account"&&document.querySelector("h1")?.textContent==="Менің аккаунтым"','session survives full reload');
 assert.ok((await send('Network.getCookies',{urls:[origin]})).cookies.some(x=>x.name==='__Host-services_account_web'&&x.httpOnly&&x.secure));
 await send('Page.navigate',{url:origin+'/kk/account/devices'});
 await wait('location.pathname==="/kk/account/devices"&&document.querySelector("h1")?.textContent==="Сессияларды басқару"','protected devices page');
 await wait(`(()=>{const section=document.querySelector('[aria-labelledby="account-device-title"]');return !!section&&[...section.querySelectorAll('li span')].some(x=>x.textContent.trim()==='Осы құрылғы');})()`,'current device loaded');
 assert.equal(await evaluate(`(()=>{const section=document.querySelector('[aria-labelledby="account-device-title"]');const current=[...section.querySelectorAll('li')].filter(x=>[...x.querySelectorAll('span')].some(s=>s.textContent.trim()==='Осы құрылғы'));return current.length===1&&!current[0].querySelector('button');})()`),true,'current session cannot be revoked from device list');
 await click('Жаңарту');
 await wait(`(()=>{const section=document.querySelector('[aria-labelledby="account-device-title"]');return !!section&&[...section.querySelectorAll('li span')].some(x=>x.textContent.trim()==='Осы құрылғы')&&!section.querySelector('[role=alert]');})()`,'device refresh retains current session');
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Аккаунттан шығу'&&!x.disabled)`,'logout available');
 await click('Аккаунттан шығу');
 await wait('location.pathname==="/kk"','confirmed logout');
 assert.ok(!(await send('Network.getCookies',{urls:[origin]})).cookies.some(x=>x.name==='__Host-services_account_web'));
 await send('Network.setCacheDisabled',{cacheDisabled:true});
 const denied=await evaluate(`fetch('/kk/account',{cache:'no-store',credentials:'same-origin'}).then(async r=>({status:r.status,body:(await r.text()).includes('Менің аккаунтым')}))`);
 assert.equal(denied.status,404,'logged-out account must be inaccessible');
 assert.equal(denied.body,false,'protected account heading must not be served');
 const deniedDevices=await evaluate(`fetch('/kk/account/devices',{cache:'no-store',credentials:'same-origin'}).then(async r=>({status:r.status,body:(await r.text()).includes('Сессияларды басқару')}))`);
 assert.equal(deniedDevices.status,404,'logged-out devices page must be inaccessible');
 assert.equal(deniedDevices.body,false,'private device controls must not be served');
 console.log('CI Chrome signup, OTP, session reload, devices, refresh, logout and protected page denial PASS');
}finally{ws?.close();browser.kill();await new Promise(r=>setTimeout(r,300));await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
