import MemberApp from './MemberApp';
import {publicEvents} from '@/lib/events-hub/server';
import './member.css';
import './dashboard.css';
export const dynamic='force-dynamic';
export const viewport={themeColor:'#365550'};
export const metadata={manifest:'/my-icsh/manifest.webmanifest',appleWebApp:{capable:true,title:'My ICSH',statusBarStyle:'default'},icons:{apple:'/my-icsh/180.png',icon:'/my-icsh/192.png'},title:'My ICSH',robots:{index:false,follow:false}};
export default async function Page(){
 const data=await publicEvents().catch(()=>null);
 const events=data?.filter(e=>!['completed','cancelled'].includes(e.status)&&Date.parse(e.content.endsAt)>Date.now())
  .map(({id,slug,content:c})=>({id,slug,title:c.title,date:c.startsAt,end:c.endsAt,venue:c.venue,image:c.image||''}))??null;
 return <MemberApp events={events}/>;
}
