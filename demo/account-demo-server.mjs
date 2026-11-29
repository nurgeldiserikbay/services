// Local disposable demo only. Never copy into production build.
import 'reflect-metadata';
import {NestFactory} from '@nestjs/core';
import {writeFileSync} from 'node:fs';
import {AppModule} from './dist/modules/app.module.js';
import {AccountOtpDispatchService} from './dist/modules/identity/account-otp-dispatch.service.js';
if(process.env.SERVICES_LOCAL_DEMO!=='explicit-opt-in'||process.env.NODE_ENV!=='development'||process.env.DATABASE_URL!=='postgresql://demo:local-demo-only@db:5432/services_demo')throw Error('local demo only');
const app=await NestFactory.create(AppModule,{logger:false});
const dispatch=app.get(AccountOtpDispatchService);
if(!Object.hasOwn(dispatch,'provider'))throw Error('provider unavailable');
dispatch.provider={async deliver(message){
 if(message.channel!=='EMAIL'||!/^demo-[a-z0-9-]{1,50}@example\.test$/.test(message.destination)||!['SIGN_UP','SIGN_IN'].includes(message.purpose))throw Error('synthetic email only');
 writeFileSync('/tmp/services-demo-otp.json',JSON.stringify({code:message.code,purpose:message.purpose}),{mode:0o600});
 return {accepted:true,providerRef:'local_demo_only'};
}};
app.setGlobalPrefix('v1');
await app.listen(3001,'0.0.0.0');
