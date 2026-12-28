import {csvCell, type Entry} from './core';
import {formatUKDateTime} from '../uk-date-time';
import {surveyFormId, surveyQuestions} from './member-survey';

const previousAttendanceQuestion = 'When are you most likely to attend?';
const previousLocalGroupsQuestion = 'If ICSH worked with other local groups, which activity would you be most likely to join?';

export function surveyCsv(entries: Entry[]) {
  const responses = entries
    .filter(entry => !entry.deletedAt && entry.formId === surveyFormId)
    .map(entry => ({entry, answers: (entry.details as {answers?: Record<string, unknown>}).answers}));
  const includePreviousLocalGroups = responses.some(({answers}) => Boolean(answers?.[previousLocalGroupsQuestion]));
  const columns = surveyQuestions.map(question => question.label);
  if (includePreviousLocalGroups) columns.push(previousLocalGroupsQuestion);

  return '\uFEFF' + [
    ['Reference', 'Submitted (UK)', ...columns],
    ...responses.map(({entry, answers}) => {
      const values = surveyQuestions.map(({id, label}) =>
        answers?.[label] ?? (id === 'attendance_times' ? answers?.[previousAttendanceQuestion] : undefined)
      );
      if (includePreviousLocalGroups) values.push(answers?.[previousLocalGroupsQuestion]);
      return [entry.reference, formatUKDateTime(entry.submittedAt), ...values];
    }),
  ].map(row => row.map(csvCell).join(',')).join('\r\n');
}
