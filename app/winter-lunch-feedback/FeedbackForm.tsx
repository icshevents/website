'use client';

import { useRef, useState, type FormEvent } from 'react';
import { ratingQuestions } from '@/lib/events-hub/winter-lunch-feedback';
import styles from './feedback.module.css';

const ratingFaces = [
  { value: 1, face: '😞', label: 'Very unhappy' },
  { value: 2, face: '🙁', label: 'Unhappy' },
  { value: 3, face: '😐', label: 'Neutral' },
  { value: 4, face: '🙂', label: 'Happy' },
  { value: 5, face: '😄', label: 'Very happy' },
];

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
      <p>Choose one face for each question, from very unhappy to very happy.</p>
      {ratingQuestions.map((question, index) => (
        <fieldset key={question}>
          <legend>{index + 1}. {question}</legend>
          <div className={styles.faces}>
            {ratingFaces.map(({ value, face, label }) => (
              <label key={value} className={styles.face}>
                <input type="radio" required name={'rating-' + index} value={value}
                  aria-label={value + ' out of 5: ' + label} />
                <span aria-hidden="true">{face}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <label className={styles.comments}>
        {ratingQuestions.length + 1}. Any other comments or feedback? (Optional)
        <textarea name="comments" maxLength={2000} rows={4} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="button" disabled={busy}>
        {busy ? 'Submitting…' : 'Submit feedback'}
      </button>
    </form>
  );
}
