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
let ws,browserSocket,secondSocket;
try{
 let port;
 for(let i=0;i<200&&!port;i++){try{port=Number((await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);}catch{}if(!port)await new Promise(r=>setTimeout(r,100));}
 assert.ok(port);
 const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
 ws=new WebSocket(targets.find(x=>x.type==='page').webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{ws.addEventListener('open',resolve,{once:true});ws.addEventListener('error',reject,{once:true});});
 let seq=0;
 const send=(method,params={},socket=ws)=>new Promise((resolve,reject)=>{
  const id=++seq;const timer=setTimeout(()=>{socket.removeEventListener('message',receive);reject(Error('Chrome timeout '+method));},10000);
  function receive(event){const r=JSON.parse(event.data);if(r.id!==id)return;clearTimeout(timer);socket.removeEventListener('message',receive);if(r.error)reject(Error(method));else resolve(r.result);}
  socket.addEventListener('message',receive);socket.send(JSON.stringify({id,method,params}));
 });
 const failures=[];
 const consoleErrors=[];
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
  if(e.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(p.type))consoleErrors.push(p.type+': '+(p.args??[]).map(a=>String(a.value??a.description??'')).join(' ').slice(0,300));
  if(e.method==='Log.entryAdded'&&['error','warning'].includes(p.entry.level))consoleErrors.push('log '+p.entry.level+': '+String(p.entry.text).slice(0,300)+' '+String(p.entry.url??'').slice(0,120));
  if(e.method==='Runtime.exceptionThrown')failures.push({exception:true,script:p.exceptionDetails.url?.startsWith(origin+'/_next/')?new URL(p.exceptionDetails.url).pathname.slice(0,200):null});
 });
 await send('Network.enable');
 await send('Runtime.enable');
 await send('Log.enable');
 const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});assert.ok(!r.exceptionDetails);return r.result.value;};
 const wait=async(expression,label)=>{for(let i=0;i<400;i++){try{if(await evaluate(expression))return;}catch{}await new Promise(r=>setTimeout(r,100));}const diagnostic=await evaluate(`({ready:document.readyState,signupRadio:!![...document.querySelectorAll('label')].find(x=>x.textContent.trim()==='Тіркелу'),checkboxes:document.querySelectorAll('input[type=checkbox]').length,scripts:document.scripts.length,alert:!!document.querySelector('[role=alert]'),nextClient:typeof window.next==='object'?Object.keys(window.next).join(','):null,resources:performance.getEntriesByType('resource').filter(r=>r.name.includes('/_next/')).map(r=>new URL(r.name).pathname.slice(-60)+':'+Math.round(r.duration)+':'+r.responseStatus).slice(0,25),pendingScripts:[...document.scripts].filter(x=>x.src&&!performance.getEntriesByName(x.src).length).map(x=>new URL(x.src).pathname.slice(-60))})`).catch(()=>null);assert.fail(label+' '+JSON.stringify({ui:diagnostic,assetFailures:failures.slice(0,20),assetRequests:assets.size,accountResponses:accountResponses.slice(-20),console:consoleErrors.slice(-15)}));};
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
 // A click that lands before the dev client hydrates is lost, and a cold
 // next dev compile can take far longer than 5s in CI. Keep clicking until
 // React renders the signup consents or the 60s budget runs out.
 for(let attempt=0;attempt<120;attempt++){
  if(await evaluate("document.querySelectorAll('input[type=checkbox]').length===2"))break;
  await selectSignup();
  await new Promise(r=>setTimeout(r,500));
 }
 await wait("document.querySelectorAll('input[type=checkbox]').length===2",'signup hydrated after pointer interaction');
 const email='demo-'+randomBytes(8).toString('hex')+'@example.test';
 await fill('#account-contact',email);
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
 await send('Page.navigate',{url:origin+'/kk/account/profiles'});
 await wait(`document.querySelector('h1')?.textContent==='Мамандық профильдерім'&&!!document.querySelector('#profile-profession:not(:disabled)')`,'profile creation ready');
 const profession=await evaluate(`(()=>{const e=document.querySelector('#profile-profession');return [...e.options].find(o=>o.value==='10000000-0000-4000-8000-000000000003')?.value??null;})()`);
 assert.ok(profession,'seeded demo profession available');
 await evaluate(`(()=>{const e=document.querySelector('#profile-profession');e.focus();return true;})()`);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'End',code:'End',windowsVirtualKeyCode:35});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'End',code:'End',windowsVirtualKeyCode:35});
 // Select the exact seeded profession if keyboard navigation did not reach it.
 // Use the native setter so React's controlled select sees the change.
 await evaluate(`(()=>{const e=document.querySelector('#profile-profession');if(e.value!==${JSON.stringify(profession)}){Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(profession)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}return true;})()`);
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Профиль жасау'&&!x.disabled)`,'profile submission ready');
 await click('Профиль жасау');
 await wait(`!!document.querySelector('article input[id^="title-"]')`,'created profile rendered');
 assert.ok(accountResponses.some(x=>x.path==='/api/account/profiles'&&x.method==='POST'&&x.status===201),'profile creation committed through BFF');
 const title='Demo profile '+randomBytes(4).toString('hex');
 const titleSelector=await evaluate(`'#'+document.querySelector('article input[id^="title-"]').id`);
 await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(titleSelector)});e.focus();e.select();return true;})()`);
 await fill(titleSelector,title);
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Сақтау'&&!x.disabled)`,'profile edit ready');
 await click('Сақтау');
 await wait(`[...document.querySelectorAll('article h2')].some(x=>x.textContent===${JSON.stringify(title)})`,'saved profile heading');
 await send('Page.navigate',{url:origin+'/kk/account/profiles'});
 await wait(`[...document.querySelectorAll('article h2')].some(x=>x.textContent===${JSON.stringify(title)})`,'profile edit persists after navigation');
 assert.equal(await evaluate(`!!document.querySelector('#profile-profession option[value="10000000-0000-4000-8000-000000000003"]')`),false,'owned profession no longer offered for creation');
 const previewPath=await evaluate(`(()=>{const a=[...document.querySelectorAll('article a')].find(x=>x.textContent.trim()==='Алдын ала көру');return a?new URL(a.href).pathname:null;})()`);
 assert.ok(previewPath&&/^\/kk\/account\/profiles\/[0-9a-f-]+\/preview$/.test(previewPath),'owner preview route');
 await send('Page.navigate',{url:origin+previewPath});
 await wait(`document.querySelector('h1')?.textContent==='Профильді алдын ала көру'`,'profile preview rendered');
 assert.equal(await evaluate(`document.querySelector('section[aria-label="Өңделетін нұсқа"] h3')?.textContent===${JSON.stringify(title)}`),true,'preview shows saved draft');
 assert.equal(await evaluate(`document.querySelector('section[aria-label="Жарияланған нұсқа"] p')?.textContent==='Әлі жарияланбаған.'`),true,'draft remains unpublished');
 assert.equal(await evaluate(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Профильді жариялау')`),false,'publication remains default-off pending release review');
 await send('Page.navigate',{url:origin+'/kk/account/devices'});
 await wait('location.pathname==="/kk/account/devices"&&document.querySelector("h1")?.textContent==="Сессияларды басқару"','protected devices page');
 await wait(`(()=>{const section=document.querySelector('[aria-labelledby="account-device-title"]');return !!section&&[...section.querySelectorAll('li span')].some(x=>x.textContent.trim()==='Осы құрылғы');})()`,'current device loaded');
 assert.equal(await evaluate(`(()=>{const section=document.querySelector('[aria-labelledby="account-device-title"]');const current=[...section.querySelectorAll('li')].filter(x=>[...x.querySelectorAll('span')].some(s=>s.textContent.trim()==='Осы құрылғы'));return current.length===1&&!current[0].querySelector('button');})()`),true,'current session cannot be revoked from device list');
 const firstSocket=ws;
 const browserPath=(await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[1];
 const connect=async url=>{const socket=new WebSocket(url);await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{socket.close();reject(Error('Chrome socket open timeout'));},10000);socket.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});socket.addEventListener('error',()=>{clearTimeout(timer);reject(Error('Chrome socket failed'));},{once:true});});return socket;};
 browserSocket=await connect('ws://127.0.0.1:'+port+browserPath);
 const {browserContextId}=await send('Target.createBrowserContext',{},browserSocket);
 const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId},browserSocket);
 secondSocket=await connect('ws://127.0.0.1:'+port+'/devtools/page/'+targetId);
 ws=secondSocket;
 await send('Network.enable');
 await send('Runtime.enable');
 assert.ok(!(await send('Network.getCookies',{urls:[origin]})).cookies.some(x=>x.name==='__Host-services_account_web'),'independent cookie jar');
 await send('Page.navigate',{url:origin+'/kk/account/login'});
 await wait('!!document.querySelector("#account-contact")','second login rendered');
 // As with signup, a click before the fresh page hydrates is lost. Retry until
 // the code form appears; a server refusal (alert, e.g. resend cooldown) waits
 // out the cooldown once before retrying.
 let cooldownWaited=false;
 for(let attempt=0;attempt<60;attempt++){
  if(await evaluate('!!document.querySelector("#account-code")'))break;
  if(!cooldownWaited&&await evaluate('!!document.querySelector("[role=alert]")')){cooldownWaited=true;await new Promise(r=>setTimeout(r,65000));}
  if(await evaluate('document.querySelector("#account-contact")?.value===""'))await fill('#account-contact',email);
  const point=await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Код алу'&&!x.disabled);if(!b)return null;b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return r.width&&r.height?{x:r.x+r.width/2,y:r.y+r.height/2}:null;})()`);
  if(point)await pointer(point);
  await new Promise(r=>setTimeout(r,1000));
 }
 await wait('!!document.querySelector("#account-code")','second OTP form');
 const loginOtp=JSON.parse(execFileSync('docker',['compose','--env-file','.env.demo-auth','-f','compose.yaml','-f','compose.auth.yaml','exec','-T','backend','cat','/tmp/services-demo-otp.json'],{encoding:'utf8',timeout:10000}));
 assert.equal(loginOtp.purpose,'SIGN_IN');
 await fill('#account-code',loginOtp.code);
 await click('Растау');
 await wait('location.pathname==="/kk/account"&&document.querySelector("h1")?.textContent==="Менің аккаунтым"','second session authenticated');
 ws=firstSocket;
 await click('Жаңарту');
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Шығару'&&!x.disabled)`,'other device available');
 await click('Шығару');
 await wait(`(()=>{const s=document.querySelector('[aria-labelledby="account-device-title"]');return !!s&&s.querySelectorAll('li').length===1&&[...s.querySelectorAll('li span')].some(x=>x.textContent.trim()==='Осы құрылғы')&&!s.querySelector('[role=alert]');})()`,'revoked device removed from fresh inventory');
 ws=secondSocket;
 const revokedStatus=await evaluate(`fetch('/api/account/sessions',{cache:'no-store',credentials:'same-origin'}).then(r=>r.status)`);
 assert.equal(revokedStatus,401,'revoked session loses API access (got '+revokedStatus+')');
 ws=firstSocket;
 secondSocket.close();
 await send('Target.disposeBrowserContext',{browserContextId},browserSocket);
 await click('Жаңарту');
 await wait(`(()=>{const section=document.querySelector('[aria-labelledby="account-device-title"]');return !!section&&[...section.querySelectorAll('li span')].some(x=>x.textContent.trim()==='Осы құрылғы')&&!section.querySelector('[role=alert]');})()`,'device refresh retains current session');
 await wait(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Аккаунттан шығу'&&!x.disabled)`,'logout available');
 await click('Аккаунттан шығу');
 await wait('location.pathname==="/kk"','confirmed logout');
 assert.ok(!(await send('Network.getCookies',{urls:[origin]})).cookies.some(x=>x.name==='__Host-services_account_web'));
 await send('Network.setCacheDisabled',{cacheDisabled:true});
 const denied=await evaluate(`fetch('/kk/account',{cache:'no-store',credentials:'same-origin'}).then(async r=>({status:r.status,body:(await r.text()).includes('Менің аккаунтым')}))`);
 assert.equal(denied.status,404,'logged-out account must be inaccessible (got '+denied.status+', heading served: '+denied.body+')');
 assert.equal(denied.body,false,'protected account heading must not be served');
 const deniedPreview=await evaluate(`fetch(${JSON.stringify(previewPath)},{cache:'no-store',credentials:'same-origin'}).then(async r=>({status:r.status,containsDraft:(await r.text()).includes(${JSON.stringify(title)})}))`);
 assert.equal(deniedPreview.status,404,'anonymous preview denied');
 assert.equal(deniedPreview.containsDraft,false,'private draft title not disclosed');
 const deniedDevices=await evaluate(`fetch('/kk/account/devices',{cache:'no-store',credentials:'same-origin'}).then(async r=>({status:r.status,body:(await r.text()).includes('Сессияларды басқару')}))`);
 assert.equal(deniedDevices.status,404,'logged-out devices page must be inaccessible');
 assert.equal(deniedDevices.body,false,'private device controls must not be served');
 console.log('CI Chrome signup, OTP, session reload, devices, refresh, logout and protected page denial PASS');
}finally{secondSocket?.close();browserSocket?.close();ws?.close();browser.kill();await new Promise(r=>setTimeout(r,300));await rm(profile,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
