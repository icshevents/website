export const surveySlug = 'member-survey-2027';
export const surveyPath = '/' + surveySlug;
export const surveyThankYouPath = surveyPath + '/thank-you';
export const surveyEventId = 'e1896204-7e99-4e5d-af41-57576d368dc1';
export const surveyFormId = '02d80105-83f5-427a-a1b7-7a44ffdfb520';
export const surveyTitle = 'ICSH Member Survey 2027';
export const surveyIntro = 'Help shape ICSH’s 2027 events. Tell us what you’d take part in, what you’d invite others to, and what would make it easier for you or your family to join.';

const activities = [
  'Community meals and food festivals', 'Family fun days', 'Sports and fitness',
  'Walks and day trips', 'Quizzes and games', 'Arts, crafts and cultural events',
  'Skills and careers workshops', 'Health and wellbeing sessions',
  'Charity and volunteering projects', 'Islamic talks and faith-based activities',
  'Interfaith and community events', 'None of these',
];
const yesNo = ['Yes', 'No'];
const yesNoUnsure = [...yesNo, 'Not sure'];

export type SurveyQuestion = {
  id: string;
  label: string;
  type: 'text' | 'number' | 'textarea' | 'radio' | 'multiple';
  optional?: boolean;
  options?: string[];
  max?: number;
  exclusive?: string;
};

export const surveyQuestions: SurveyQuestion[] = [
  {id: 'first_name', label: 'First name', type: 'text'},
  {id: 'last_name', label: 'Last name', type: 'text'},
  {id: 'age', label: 'Age in years', type: 'number'},
  {
    id: 'activities', label: 'Which activities would you be most likely to take part in?',
    type: 'multiple', options: activities, max: 3, exclusive: 'None of these',
  },
  {
    id: 'invitations', label: 'Which activities would you be most likely to invite a friend, neighbour or colleague who isn’t an ICSH member to?',
    type: 'multiple', options: activities, max: 3, exclusive: 'None of these',
  },
  {
    id: 'all_faiths', label: 'Would you attend an ICSH event open to people of all faiths and none?',
    type: 'radio', options: yesNoUnsure,
  },
  {
    id: 'local_events', label: 'Would you attend a local event organised by a non-Muslim community group?',
    type: 'radio', options: yesNoUnsure,
  },
  {
    id: 'community_groups', label: 'If ICSH worked with other local groups, which activity would you be most likely to join?',
    type: 'radio', options: [
      'Shared meal or food festival', 'Family fun day', 'Sports or outdoor activity',
      'Charity or community volunteering', 'Cultural celebration', 'Interfaith discussion',
      'None of these', 'Not sure',
    ],
  },
  {
    id: 'attendance_times', label: 'When are you most likely to attend?',
    type: 'multiple', max: 2, exclusive: 'No preference', options: [
      'Weekday daytime', 'Weekday evening', 'Saturday daytime', 'Saturday evening',
      'Sunday daytime', 'Sunday evening', 'No preference',
    ],
  },
  {
    id: 'access', label: 'What would make it easier for you or your family to attend?',
    type: 'multiple', max: 3, exclusive: 'None of these', options: [
      'Free or lower-cost tickets', 'Family ticket prices', 'More notice', 'A venue near public transport',
      'Easier parking', 'Step-free access and accessible facilities', 'Activities for children',
      'Clear food and dietary information', 'Clear information about who the event is for', 'None of these',
    ],
  },
  {
    id: 'price', label: 'What would you usually be comfortable paying per person for a local activity without a meal?',
    type: 'radio', options: ['Up to £5', '£6–£10', '£11–£20', 'Over £20', 'It depends on the activity'],
  },
  {
    id: 'youth_activities', label: 'What would you like ICSH to offer young people?',
    type: 'multiple', optional: true, max: 3, exclusive: 'None of these', options: [
      'Sports and fitness', 'Gaming or quiz nights', 'Creative arts and media', 'Day trips and outdoor activities',
      'Careers, CV and interview support', 'Mentoring and life skills', 'Charity and volunteering',
      'Faith and identity discussions', 'Relaxed socials', 'None of these',
    ],
  },
  {
    id: 'youth_planning', label: 'Would you like to help choose, plan or run ICSH youth activities?',
    type: 'radio', optional: true, options: [...yesNo, 'Maybe'],
  },
  {id: 'volunteering', label: 'Would you like to join an ICSH committee as a volunteer?', type: 'radio', options: yesNo},
  {
    id: 'volunteer_areas', label: 'Which committee or volunteer area would you like to help with?',
    type: 'multiple', optional: true, options: [
      'Events and Activities', 'Youth Activities', 'Membership', 'Community Outreach',
      'Fundraising', 'Communications', 'Happy to help wherever needed',
    ],
  },
  {
    id: 'feedback', label: 'Is there anything else you’d like ICSH to consider when planning activities for 2027?',
    type: 'textarea', optional: true,
  },
];

export type SurveyAnswers = Record<string, string | string[]>;

export function isYouthSurveyAge(value: unknown): boolean {
  if (typeof value !== 'string' || !/^\d+$/.test(value.trim())) return false;
  const age = Number(value);
  return age >= 15 && age <= 29;
}

export function validateSurveyAnswers(input: SurveyAnswers): {answers: Record<string, string>} | {error: string; field?: string} {
  if (Object.keys(input).some(id => !surveyQuestions.some(question => question.id === id))) {
    return {error: 'The survey changed. Reload this page and try again.'};
  }

  const answers: Record<string, string> = {};
  for (const question of surveyQuestions) {
    const {id, label, options, max, exclusive, optional, type} = question;
    if (id === 'volunteer_areas' && input.volunteering !== 'Yes') continue;
    if (id.startsWith('youth_') && !isYouthSurveyAge(input.age)) continue;
    if (type === 'multiple') {
      const values = input[id] ?? [];
      if (!Array.isArray(values) || values.some(value => !options?.includes(value)) ||
          new Set(values).size !== values.length || (max !== undefined && values.length > max) ||
          (exclusive && values.includes(exclusive) && values.length > 1)) {
        return {field: id, error: 'Check your choices for “' + label + '”'};
      }
      if (!values.length && (!optional || id === 'volunteer_areas')) {
        return {field: id, error: 'Please choose an answer for “' + label + '”'};
      }
      // Custom-form storage uses text for non-boolean answers.
      answers[id] = options?.filter(option => values.includes(option)).join('; ') ?? '';
      continue;
    }

    const raw = input[id] ?? '';
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (typeof raw !== 'string' || (!optional && !value) ||
        (type === 'text' && value.length > 80) || (value && options && !options.includes(value))) {
      return {field: id, error: 'Please check your answer for “' + label + '”'};
    }
    if (type === 'number' && (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)))) {
      return {field: id, error: 'Please enter your age in whole years.'};
    }
    answers[id] = type === 'number' ? String(Number(value)) : value;
  }
  return {answers};
}
