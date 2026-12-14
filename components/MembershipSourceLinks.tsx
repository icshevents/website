'use client';
import {useState} from 'react';

export default function MembershipSourceLinks(){
  const [source,setSource]=useState('whatsapp');
  const [kind,setKind]=useState('new');
  const [campaign,setCampaign]=useState('membership_2027');
  const [content,setContent]=useState('announcement');
  const valid=[campaign,content].every(v=>/^[a-z0-9][a-z0-9_-]{0,79}$/.test(v));
  const params=new URLSearchParams({category:kind,utm_source:source,utm_medium:source==='whatsapp'?'messaging':source==='zoho_campaigns'?'email':'offline',utm_campaign:campaign,utm_content:content});
  const url=`https://icsh.org.uk/membership?${params}#join`;
  return <details className="panel"><summary>Create a tracked membership link</summary><p>Use a separate campaign or link label for each message. Share the generated link in WhatsApp, Zoho Campaigns or a leaflet QR code. Do not put names, email addresses or member IDs in these labels.</p><div className="form-grid"><label>Channel<select value={source} onChange={e=>setSource(e.target.value)}><option value="whatsapp">WhatsApp</option><option value="zoho_campaigns">Zoho Campaigns email</option><option value="leaflet">Leaflet / QR code</option><option value="event">Event</option></select></label><label>Application type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="new">New membership</option><option value="renewal">Renewal</option></select></label><label>Campaign label<input value={campaign} maxLength={80} onChange={e=>setCampaign(e.target.value)}/></label><label>Message / link label<input value={content} maxLength={80} onChange={e=>setContent(e.target.value)}/></label></div>{valid?<label>Link to copy<input readOnly value={url} onFocus={e=>e.target.select()}/></label>:<p role="status">Use lower-case letters, numbers, underscores or hyphens, starting with a letter or number.</p>}</details>;
}
