import type {Metadata} from 'next';
import styles from '../survey.module.css';

export const metadata: Metadata = {
  title: 'Thank you for taking the ICSH survey',
  robots: {index: false, follow: false},
};

export default function SurveyThankYouPage() {
  return (
    <section className={styles.confirmation}>
      <h1>Thank you for helping shape ICSH’s 2027 events.</h1>
    </section>
  );
}
