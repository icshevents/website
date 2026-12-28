import {csvCell, type Entry} from './core';
import {formatUKDateTime} from '../uk-date-time';
import {surveyFormId, surveyQuestions} from './member-survey';

export function surveyCsv(entries: Entry[]) {
  const columns = surveyQuestions.map(question => question.label);
  return '\uFEFF' + [
    ['Reference', 'Submitted (UK)', ...columns],
    ...entries.filter(entry => !entry.deletedAt && entry.formId === surveyFormId).map(entry => {
      const answers = (entry.details as {answers?: Record<string, unknown>}).answers;
      return [entry.reference, formatUKDateTime(entry.submittedAt), ...columns.map(label => answers?.[label])];
    }),
  ].map(row => row.map(csvCell).join(',')).join('\r\n');
}
