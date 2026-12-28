'use client';

import Link from 'next/link';
import {useEffect, useRef, useState, type FormEvent} from 'react';
import {
  isYouthSurveyAge, surveyQuestions, surveySlug, validateSurveyAnswers,
  type SurveyAnswers, type SurveyQuestion,
} from '@/lib/events-hub/member-survey';
import styles from './survey.module.css';

const endpoint = '/api/event-custom-forms/' + surveySlug;
const confirmation = 'Thank you for helping shape ICSH’s 2027 events.';

type SurveySession = {csrf: string; version: number; open: boolean};

export default function SurveyForm() {
  const [session, setSession] = useState<SurveySession>();
  const [answers, setAnswers] = useState<SurveyAnswers>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [submissionId] = useState(() => crypto.randomUUID());
  const confirmationRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, {cache: 'no-store', signal: controller.signal})
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw Error(data.error);
        setSession({csrf: data.csrf, version: data.form.version, open: data.form.open});
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          setMessage(error.message || 'The survey is temporarily unavailable. Please try again.');
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (submitted) confirmationRef.current?.focus();
  }, [submitted]);

  function choose(question: SurveyQuestion, option: string, checked: boolean) {
    setAnswers(previous => {
      const current = previous[question.id];
      const selected = Array.isArray(current) ? current : [];
      const next = !checked ? selected.filter(value => value !== option)
        : option === question.exclusive ? [option]
        : [...selected.filter(value => value !== question.exclusive), option];
      return {...previous, [question.id]: next};
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session?.open || busy) return;
    const form = event.currentTarget;
    const validation = validateSurveyAnswers(answers);
    if ('error' in validation) {
      setMessage(validation.error);
      if (validation.field) form.querySelector<HTMLElement>('[name="' + validation.field + '"]')?.focus();
      return;
    }

    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json', 'X-CSRF-Token': session.csrf},
        body: JSON.stringify({
          id: submissionId, version: session.version, answers,
          website: new FormData(form).get('website') || '',
        }),
      });
      const data = await response.json();
      if (!response.ok) throw Error(data.error);
      setSubmitted(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Please try submitting your survey again.');
      errorRef.current?.focus();
    } finally {
      setBusy(false);
    }
  }

  function renderQuestion(question: SurveyQuestion) {
    const {id, label, type, optional, options, max, exclusive} = question;
    const value = answers[id];
    const required = !optional || id === 'volunteer_areas';
    if (type === 'radio' || type === 'multiple') {
      const selected = Array.isArray(value) ? value : [];
      const atLimit = max !== undefined && selected.filter(item => item !== exclusive).length >= max;
      return (
        <fieldset className={'hub-form-field ' + styles.question} key={id} aria-describedby={max ? id + '-limit' : undefined}>
          <legend>{label}</legend>
          {max && <p className={styles.hint} id={id + '-limit'}>Choose up to {max === 2 ? 'two' : 'three'}.</p>}
          <div className={styles.choices}>
            {options?.map(option => {
              const multiple = type === 'multiple';
              const checked = multiple ? selected.includes(option) : value === option;
              return (
                <label className={'hub-checkbox ' + styles.choice} key={option}>
                  <input
                    type={multiple ? 'checkbox' : 'radio'}
                    name={id}
                    value={option}
                    checked={checked}
                    required={!multiple && required}
                    disabled={multiple && atLimit && !checked && option !== exclusive}
                    onChange={event => {
                      if (multiple) {
                        choose(question, option, event.target.checked);
                      } else {
                        setAnswers(previous => {
                          const next = {...previous, [id]: option};
                          if (id === 'volunteering' && option === 'No') delete next.volunteer_areas;
                          return next;
                        });
                      }
                    }}
                  />
                  <span>{option}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      );
    }
    const onChange = (text: string) => setAnswers(previous => {
      const next = {...previous, [id]: text};
      if (id === 'age' && !isYouthSurveyAge(text)) {
        delete next.youth_activities;
        delete next.youth_planning;
      }
      return next;
    });
    return (
      <label key={id}>
        {label}{optional ? ' (optional)' : ''}
        {type === 'textarea' ? (
          <textarea name={id} rows={4} maxLength={4000} onChange={event => onChange(event.target.value)} />
        ) : (
          <input
            name={id}
            type={type}
            required={required}
            min={type === 'number' ? 0 : undefined}
            step={type === 'number' ? 1 : undefined}
            inputMode={type === 'number' ? 'numeric' : undefined}
            maxLength={type === 'text' ? 80 : undefined}
            autoComplete={id === 'first_name' ? 'given-name' : id === 'last_name' ? 'family-name' : 'off'}
            onChange={event => onChange(event.target.value)}
          />
        )}
      </label>
    );
  }

  if (submitted) {
    return <div className="panel"><h2 ref={confirmationRef} tabIndex={-1}>{confirmation}</h2></div>;
  }
  if (!session) return <p role="status">{message || 'Opening the survey…'}</p>;
  if (!session.open) return <p className="notice">The survey is currently closed.</p>;

  return (
    <form className={'panel hub-fields ' + styles.form} onSubmit={submit}>
      <div className={styles.names}>{surveyQuestions.slice(0, 3).map(renderQuestion)}</div>
      {surveyQuestions.slice(3, 11).map(renderQuestion)}
      {isYouthSurveyAge(answers.age) && <section className={styles.section} aria-labelledby="survey-youth">
        <h2 id="survey-youth">Youth activities</h2>
        <p>If you’re a young ICSH member, we’d love to hear from you. You can skip these two questions if they don’t apply to you.</p>
        {surveyQuestions.slice(11, 13).map(renderQuestion)}
      </section>}
      <section className={styles.section} aria-labelledby="survey-volunteering">
        <h2 id="survey-volunteering">Volunteering and feedback</h2>
        {surveyQuestions.slice(13).filter(question => question.id !== 'volunteer_areas' || answers.volunteering === 'Yes').map(renderQuestion)}
      </section>
      <input name="website" type="hidden" value="" />
      <p>We’ll use your answers to plan ICSH activities. Read the <Link className="text-link" href="/privacy">ICSH privacy notice</Link>.</p>
      <button className="button" disabled={busy}>{busy ? 'Submitting…' : 'Submit survey'}</button>
      <p role="alert" tabIndex={-1} ref={errorRef} hidden={!message}>{message}</p>
    </form>
  );
}
