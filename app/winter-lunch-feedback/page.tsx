import type { Metadata } from 'next';
import FeedbackForm from './FeedbackForm';
import styles from './feedback.module.css';

export const metadata: Metadata = {
  title: 'ICSH Winter Lunch 2026 feedback',
  robots: { index: false, follow: false },
};

export default function WinterLunchFeedbackPage() {
  return (
    <section className="section">
      <div className={styles.card}>
        <h1>ICSH Winter Lunch 2026 feedback</h1>
        <FeedbackForm />
      </div>
    </section>
  );
}
