import {createHmac} from 'node:crypto';

// A signed lookup key, never proof of payment. No email or booking details in the QR.
export function gateCode(email,reference,expiry='') {
 const key=process.env.SUPABASE_SECRET_KEY?.trim();
 if(!key||!email||(!reference&&!expiry))return '';
 const prefix=expiry?'M1.'+expiry:'B1';
 return prefix+'.'+createHmac('sha256',key).update(JSON.stringify(['icsh-gate-v1',prefix,email.trim().toLowerCase(),reference])).digest('base64url');
}
export function gateMatch(code,email,reference,now=new Date()){
 if(!code)return false;
 if(code.startsWith('B1.'))return gateCode(email,reference)===code;
 const expiry=code.split('.')[1];
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London'}).format(now);
 return /^M1\.\d{4}-\d\d-\d\d\.[\w-]{43}$/.test(code)&&expiry>=today&&gateCode(email,'',expiry)===code;
}
export function passMail(content,code){
 if(!code)return content;
 const url='https://icsh.org.uk/api/event-pass?code='+encodeURIComponent(code);
 const label='Show this private QR at event entry for confirmed bookings made with this email. Please do not forward it.';
 return {...content,textbody:content.textbody+'\n\n'+label+'\n'+url,htmlbody:content.htmlbody.replace('</td>', '<p>'+label+'</p><a href="'+url+'">Open event QR code</a></td>')};
}
