import QRCode from 'qrcode';
export async function GET(req:Request){
 const code=new URL(req.url).searchParams.get('code')||'';
 if(!/^(?:B1|M1\.\d{4}-\d\d-\d\d)\.[\w-]{43}$/.test(code))return new Response('Invalid pass',{status:400});
 return new Response(await QRCode.toString(code,{type:'svg',width:360,margin:4}),{headers:{
 'Content-Type':'image/svg+xml','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer',
 'X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'none'; sandbox"
 }});
}
