import { z } from 'zod';

export const winterLunchEventId = '761420f7-3202-4b7b-b928-c8b6ccd1a380';
export const winterLunchFeedbackPath = '/winter-lunch-feedback';

export const ratingQuestions = [
  'How would you rate your overall experience?',
  'How would you rate the food and drinks?',
  'How would you rate the venue and comfort?',
  'How easy was it to book your place?',
  'How would you rate the event’s value for money?',
] as const;

const stars = z.number().int().min(1).max(5);

export const feedbackResponse = z.object({
  ratings: z.array(stars).min(4).max(ratingQuestions.length),
  comments: z.string().trim().max(2000).optional(),
}).strict();
