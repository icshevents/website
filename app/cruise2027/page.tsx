import type {Metadata} from 'next';
import {randomUUID} from 'node:crypto';
import CruiseForm from './CruiseForm';
import styles from './cruise.module.css';
export const metadata:Metadata={title:'2027 ICSH Mediterranean Cruise – Expression of Interest',description:'Help ICSH plan a seven-day Mediterranean cruise in 2027. Register your interest with no commitment.',alternates:{canonical:'/cruise2027'},robots:{index:false,follow:false}};
export const dynamic="force-dynamic";
export default function Cruise2027Page(){
 return <section className={'section '+styles.section}><div className={styles.wrap}><header className={styles.intro}>
  <span className="eyebrow">ICSH · Proposed group trip</span>
  <h1>2027 Mediterranean Cruise</h1><p className={styles.subtitle}>Expression of interest</p>
  <p>We are looking to travel with MSC Cruises again, thanks to their good value, halal-friendly options and flexibility. We are exploring a seven-day cruise departing from Barcelona, visiting France and Italy, with flights from London Heathrow to Barcelona.</p>
  <p>We have welcomed 80+ guests on our last two cruises and hope to welcome a similar number in 2027. Your feedback will help us plan the trip with a tour operator.</p>
  <div className={styles.notice}><strong>No commitment or payment required.</strong><p>Dates, itinerary, availability and prices are not yet confirmed. Completing this form does not reserve a place or commit you to booking.</p></div>
 </header><CruiseForm submissionId={randomUUID()}/></div></section>;
}
