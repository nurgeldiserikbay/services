import {randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const file=fileURLToPath(new URL('./.env.demo-auth',import.meta.url));
const keys=['LOGIN','NETWORK','OTP','CONTACT','ENCRYPTION','SESSION','PREAUTH','CHALLENGE','WEB_SESSION'];
const lines=keys.map(name=>'DEMO_'+name+'_KEY='+randomBytes(32).toString('base64'));
writeFileSync(file,lines.join('\n')+'\n',{mode:0o600,flag:'wx'});
console.log('Created local demo keys; do not commit or share this file.');
