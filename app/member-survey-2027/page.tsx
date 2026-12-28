import type {Metadata} from 'next';
import {surveyIntro, surveyPath, surveyTitle} from '@/lib/events-hub/member-survey';
import SurveyForm from './SurveyForm';
import '@/components/events-hub/hub.css';

export const metadata: Metadata = {
  title: surveyTitle,
  robots: {index: false, follow: false},
  alternates: {canonical: surveyPath},
};

export default function MemberSurveyPage() {
  return (
    <section className="section">
      <div className="wrap hub-narrow">
        <h1>{surveyTitle}</h1>
        <p className="hub-prose">{surveyIntro}</p>
        <SurveyForm />
      </div>
    </section>
  );
}
