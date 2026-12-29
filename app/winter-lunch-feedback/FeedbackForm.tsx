'use client';

import { useRef, useState, type FormEvent } from 'react';
import { ratingQuestions } from '@/lib/events-hub/winter-lunch-feedback';
import styles from './feedback.module.css';

export default function FeedbackForm() {
  const submissionId = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    submissionId.current ??= crypto.randomUUID();
    setBusy(true);
    setError('');
    try {
      const result = await fetch('/api/winter-lunch-feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: submissionId.current,
          ratings: ratingQuestions.map((_, index) => Number(form.get('rating-' + index))),
          comments: form.get('comments'),
        }),
      });
      if (!result.ok) {
        setError('We couldn’t save your feedback. Please try again.');
        return;
      }
      setSubmitted(true);
    } catch {
      setError('We couldn’t save your feedback. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (submitted) return <p role="status">Thank you for sharing your feedback.</p>;

  return (
    <form onSubmit={submit} className={styles.form}>
      <p>Rate each question from 1 star (poor) to 5 stars (excellent).</p>
      {ratingQuestions.map((question, index) => (
        <fieldset key={question}>
          <legend>{index + 1}. {question}</legend>
          <div className={styles.stars}>
            {[1, 2, 3, 4, 5].map(value => (
              <label key={value} className={styles.star}>
                <input type="radio" required name={'rating-' + index} value={value}
                  aria-label={value === 1 ? '1 star' : value + ' stars'} />
                <span aria-hidden="true">★</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <label className={styles.comments}>
        5. Any other comments or feedback? (Optional)
        <textarea name="comments" maxLength={2000} rows={4} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Submitting…' : 'Submit feedback'}
      </button>
    </form>
  );
}
