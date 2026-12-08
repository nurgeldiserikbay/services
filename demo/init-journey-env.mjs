import {randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
// Local demo keys for compose.journey.yaml. One file, never committed (.env.* is ignored).
const file=fileURLToPath(new URL('./.env.demo-journey',import.meta.url));
const keys=['LOGIN','NETWORK','OTP','CONTACT','ENCRYPTION','SESSION','PREAUTH','CHALLENGE','WEB_SESSION',
 'GUEST_REQUEST','GUEST_CONTACT','GUEST_CANCEL_BFF','GUEST_CANCEL_LEDGER','WEB_GUEST_SESSION'];
const lines=keys.map(name=>'DEMO_'+name+'_KEY='+randomBytes(32).toString('base64'));
writeFileSync(file,lines.join('\n')+'\n',{mode:0o600,flag:'wx'});
console.log('Created local demo keys in .env.demo-journey; do not commit or share this file.');
