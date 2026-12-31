import Link from 'next/link';
import type {Metadata} from 'next';
import styles from '../cruise.module.css';
export const metadata:Metadata={title:'Thank you – 2027 ICSH cruise',robots:{index:false,follow:false}};
export default function CruiseThankYou(){
 return <section className={'section '+styles.section}><div className={styles.wrap}><article className={styles.confirmation}><h1>Thank you for registering your interest.</h1><p>Your feedback will help us plan the proposed trip with our tour operator. There is no obligation to book. If you requested cruise updates, ICSH can keep you informed as arrangements develop.</p><Link className="button" href="/events">Explore ICSH events</Link></article></div></section>
}
