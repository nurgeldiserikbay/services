import http from 'node:http';
import net from 'node:net';
import {createHmac,randomBytes} from 'node:crypto';
if(process.env.SERVICES_LOCAL_DEMO!=='explicit-opt-in')throw Error('local demo only');
const key=Buffer.from(process.env.ACCOUNT_NETWORK_ATTESTATION_KEY??'','base64');
if(key.length!==32)throw Error('invalid attestation key');
const origin='http://localhost:3000';
const SIGNED=new Set(['/api/account/otp/start','/api/guest-requests/challenges/start']);
const UPSTREAM_HOST=process.env.DEMO_WEB_HOST??'web';
const UPSTREAM_PORT=Number(process.env.DEMO_WEB_PORT??3000);
const digest=randomBytes(32).toString('hex');
const server=http.createServer((req,res)=>{
 const headers={...req.headers,host:'localhost:3000'};
 delete headers['x-services-network-proof'];
 delete headers['x-forwarded-for'];
 delete headers['x-real-ip'];
 // Strip hop-by-hop headers, including any named by Connection.
 for(const name of String(headers.connection??'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean))delete headers[name];
 for(const name of ['connection','proxy-connection','keep-alive','transfer-encoding','te','trailer','upgrade','proxy-authenticate','proxy-authorization'])delete headers[name];
 // Apply proxy-owned headers only after stripping client-controlled Connection tokens.
 headers.host='localhost:3000';
 headers['accept-encoding']='identity';
 delete headers.forwarded;
 for(const name of Object.keys(headers))if(name.startsWith('x-forwarded-'))delete headers[name];
 if(req.method==='POST'&&SIGNED.has(req.url)&&headers.origin===origin&&headers['sec-fetch-site']==='same-origin'){
  const ts=String(Date.now());
  headers['x-services-network-proof']='v1.'+digest+'.'+ts+'.'+createHmac('sha256',key).update('services-otp-network:v1\n'+digest+'\n'+ts).digest('hex');
 }
 const upstream=http.request({hostname:UPSTREAM_HOST,port:UPSTREAM_PORT,path:req.url,method:req.method,headers,timeout:30000},reply=>{reply.on('error',()=>res.destroy());const outgoing={...reply.headers};for(const name of String(outgoing.connection??'').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean))delete outgoing[name];for(const name of ['connection','proxy-connection','keep-alive','transfer-encoding','te','trailer','upgrade','proxy-authenticate','proxy-authorization'])delete outgoing[name];res.writeHead(reply.statusCode,outgoing);reply.pipe(res);});
 const deadline=setTimeout(()=>upstream.destroy(Error('demo upstream deadline')),60000);
 res.once('finish',()=>clearTimeout(deadline));
 res.once('close',()=>clearTimeout(deadline));
 upstream.on('timeout',()=>upstream.destroy(Error('demo upstream timeout')));
 upstream.on('error',()=>{if(res.headersSent){res.destroy();return;}res.writeHead(502);res.end();});
 req.on('aborted',()=>upstream.destroy());
 res.on('close',()=>{if(!res.writableFinished)upstream.destroy();});
 req.pipe(upstream);
});
// Dev-only: pass WebSocket upgrades (Next.js HMR) through unchanged apart from Host.
server.on('upgrade',(req,socket,head)=>{
 if(!req.url.startsWith('/_next/')){socket.destroy();return;}
 const upstream=net.connect(UPSTREAM_PORT,UPSTREAM_HOST,()=>{
  const lines=[req.method+' '+req.url+' HTTP/1.1'];
  for(let i=0;i<req.rawHeaders.length;i+=2){const name=req.rawHeaders[i];if(/^(host|x-services-network-proof|x-forwarded-.*|forwarded)$/i.test(name))continue;lines.push(name+': '+req.rawHeaders[i+1]);}
  lines.push('Host: localhost:3000');
  upstream.write(lines.join('\r\n')+'\r\n\r\n');
  if(head?.length)upstream.write(head);
  upstream.pipe(socket);socket.pipe(upstream);
 });
 upstream.on('error',()=>socket.destroy());socket.on('error',()=>upstream.destroy());
});
server.listen(3000,'0.0.0.0');
