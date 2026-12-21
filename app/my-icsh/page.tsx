import MemberApp from './MemberApp';
import {publicEvents} from '@/lib/events-hub/server';
import './member.css';
import './dashboard.css';
export const dynamic='force-dynamic';
export const viewport={themeColor:'#365550'};
export const metadata={manifest:'/my-icsh/manifest.webmanifest',appleWebApp:{capable:true,title:'My ICSH',statusBarStyle:'default'},icons:{apple:'/my-icsh/180.png',icon:'/my-icsh/192.png'},title:'My ICSH',robots:{index:false,follow:false}};
const venueAddresses:Record<string,string>={
 'Lahore, Eastcote':'105 Field End Road, Eastcote HA5 1QG',
 'The Clay Oven Restaurant, Wembley':'197 Ealing Road, Wembley HA0 4LW',
};
export default async function Page(){
 const data=await publicEvents(undefined,true).catch(()=>null);
 const events=data?.filter(e=>!['completed','cancelled'].includes(e.status)&&Date.parse(e.content.endsAt)>Date.now())
  .map(({id,slug,content:c})=>({id,slug,title:c.title,description:c.description,date:c.startsAt,end:c.endsAt,venue:c.venue,address:c.address?.trim()||venueAddresses[c.venue]||'',image:c.image||''}))??null;
 return <MemberApp events={events}/>;
}
