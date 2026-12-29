import { z } from 'zod';

export const ratingQuestions = [
  'How would you rate your overall experience?',
  'How would you rate the food and drinks?',
  'How would you rate the venue and comfort?',
  'How easy was it to book your place?',
] as const;

const stars = z.number().int().min(1).max(5);

export const feedbackResponse = z.object({
  ratings: z.tuple([stars, stars, stars, stars]),
  comments: z.string().trim().max(2000).optional(),
}).strict();
