// Local demo only: trusted hop between the web BFF and the backend.
// Signs guest OTP starts with the network proof, as the repos' CI does.
import http from 'node:http';
import {createHmac,randomBytes} from 'node:crypto';
if(process.env.SERVICES_LOCAL_DEMO!=='explicit-opt-in')throw Error('local demo only');
const key=Buffer.from(process.env.GUEST_NETWORK_ATTESTATION_KEY??'','base64');
if(key.length!==32)throw Error('invalid attestation key');
const UPSTREAM_HOST=process.env.DEMO_BACKEND_HOST??'backend';
const UPSTREAM_PORT=Number(process.env.DEMO_BACKEND_PORT??3001);
const LISTEN_PORT=Number(process.env.DEMO_BRIDGE_PORT??3011);
const digest=randomBytes(32).toString('hex');
const server=http.createServer((req,res)=>{
 const headers={...req.headers,host:UPSTREAM_HOST+':'+UPSTREAM_PORT};
 // Only guest OTP starts get a proof here; other requests (such as account
 // OTP starts already signed at the ingress) pass through unchanged.
 if(req.method==='POST'&&req.url==='/v1/guest-requests/challenges'){
  delete headers['x-services-network-proof'];
  const ts=String(Date.now());
  headers['x-services-network-proof']='v1.'+digest+'.'+ts+'.'+createHmac('sha256',key).update('services-otp-network:v1\n'+digest+'\n'+ts).digest('hex');
 }
 const upstream=http.request({hostname:UPSTREAM_HOST,port:UPSTREAM_PORT,path:req.url,method:req.method,headers,timeout:30000},reply=>{res.writeHead(reply.statusCode??502,reply.headers);reply.pipe(res);});
 upstream.on('timeout',()=>upstream.destroy(Error('demo backend timeout')));
 upstream.on('error',()=>{if(res.headersSent)res.destroy();else{res.writeHead(502);res.end();}});
 req.pipe(upstream);
});
server.listen(LISTEN_PORT,'0.0.0.0');
