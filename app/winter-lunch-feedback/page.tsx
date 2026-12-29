import type { Metadata } from 'next';
import FeedbackForm from './FeedbackForm';
import styles from './feedback.module.css';

export const metadata: Metadata = {
  title: 'ICSH Winter Lunch 2026 Feedback Form',
  robots: { index: false, follow: false },
};

export default function WinterLunchFeedbackPage() {
  return (
    <section className="section">
      <div className={styles.card}>
        <h1 style={{ fontSize: 'clamp(1.5rem, 6vw, 2.75rem)' }}>
          ICSH Winter Lunch<br />
          2026 Feedback Form
        </h1>
        <FeedbackForm />
      </div>
    </section>
  );
}
