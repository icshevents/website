'use client';

import {useEffect, useState} from 'react';
import {ratingQuestions, winterLunchEventId} from '@/lib/events-hub/winter-lunch-feedback';

type Response = {
  id: string;
  ratings: number[];
  comments: string | null;
  submitted_at: string;
};

type FeedbackPage = {responses: Response[]; total: number};

const pageSize = 50;
const submittedAt = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London',
});

export default function WinterLunchFeedbackEntries({api}: {api: (path: string) => Promise<FeedbackPage>}) {
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [result, setResult] = useState<FeedbackPage>();
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    setResult(undefined);
    setError(false);
    api('winter-lunch-feedback?id=' + winterLunchEventId + '&page=' + page)
      .then(value => { if (active) setResult(value); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [api, page, refresh]);

  return (
    <section className="panel">
      <div className="hub-toolbar">
        <h3>Winter Lunch feedback responses</h3>
        <button className="button outline" onClick={() => setRefresh(value => value + 1)}>Refresh responses</button>
      </div>
      {error && <p role="alert">Couldn’t load feedback responses. Please try refreshing.</p>}
      {!result && !error && <p role="status">Loading feedback responses…</p>}
      {result && (result.total === 0 ? <p>No feedback responses yet.</p> : <>
        <p>{result.total} {result.total === 1 ? 'response' : 'responses'}. Ratings are out of 5.</p>
        <div className="hub-board-scroll">
          <table className="hub-board-table">
            <thead><tr>
              <th scope="col">Submitted (UK time)</th><th scope="col">Overall experience</th>
              <th scope="col">Food and drinks</th><th scope="col">Venue and comfort</th>
              <th scope="col">Ease of booking</th><th scope="col">Value for money</th><th scope="col">Comments</th>
            </tr></thead>
            <tbody>{result.responses.map(response => (
              <tr key={response.id}>
                <td>{submittedAt.format(new Date(response.submitted_at))}</td>
                {ratingQuestions.map((question, index) => <td key={question}>{response.ratings[index] ?? '—'}</td>)}
                <td style={{whiteSpace: 'pre-wrap', overflowWrap: 'anywhere'}}>{response.comments || '—'}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </>)}
      {result && (page > 0 || (page + 1) * pageSize < result.total) && (
        <div className="hub-overview-actions">
          <button className="button outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous page</button>
          <button className="button outline" disabled={(page + 1) * pageSize >= result.total} onClick={() => setPage(page + 1)}>Next page</button>
        </div>
      )}
    </section>
  );
}
