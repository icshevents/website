import {emailOptInSubmission} from '../../public/event-forms-assets/email-opt-in.js';
import {z} from 'zod';

export const previousICSH = ['Yes', 'No'] as const;
export const interest = ['Very interested', 'Possibly interested', 'Depends on dates and price', 'Just exploring'] as const;
export const passport = ['Yes', 'No', 'Renewal planned', 'I hold a non-UK passport', 'Unsure / prefer to discuss'] as const;
export const airport = ['Yes', 'No', 'May require assistance', 'Unsure'] as const;
export const mobility = ['No assistance needed', 'Walking assistance', 'Wheelchair access', 'Other accessibility needs', 'Prefer to discuss privately'] as const;
export const dietary = ['Halal', 'Vegetarian', 'Vegan', 'Gluten-free', 'Food allergies', 'Other', 'None', 'Prefer to discuss privately'] as const;
export const dates = ['April–May', 'June–July', 'August–September', 'October–November', 'Flexible / unsure'] as const;
export const budget = ['Under £1,000', '£1,000–£1,250', '£1,250–£1,500', 'Over £1,500', 'Unsure'] as const;
export const cabin = ['Interior', 'Ocean view', 'Balcony', 'Suite', 'No preference'] as const;
export const occupancy = ['Single', 'Double', 'Triple', 'Family', 'Unsure'] as const;
export const excursions = ['Yes', 'No', 'Depending on cost'] as const;
export const factors = ['Overall cost', 'Travel dates', 'Halal food availability', 'Cruise itinerary', 'Flight arrangements', 'Mobility and accessibility', 'Cabin facilities', 'Group activities', 'Payment flexibility', 'Cancellation arrangements', 'Other'] as const;
export const membership = ['Current member', 'Not currently a member', 'Unsure'] as const;
export const noticeVersion = '2026-12-31';

export const cruiseResponse = z.object({
  id:z.uuidv4(),
  name:z.string().trim().min(2).max(120),
  email:z.email().trim().max(254).transform(s=>s.toLowerCase()),
  mobile:z.string().trim().regex(/^[+0-9() .-]{7,25}$/).refine(s=>s.replace(/\D/g,'').length>=7 && s.replace(/\D/g,'').length<=15),
  membership:z.enum(membership).optional(),
  previousICSH:z.enum(previousICSH),
  previousCruise:z.enum(previousICSH),
  interest:z.enum(interest),
  party:z.number().int().min(1).max(30),
  passport:z.enum(passport),
  airport:z.enum(airport),
  mobility:z.array(z.enum(mobility)).max(mobility.length),
  dietary:z.array(z.enum(dietary)).max(dietary.length),
  sensitiveConsent:z.boolean(),
  dates:z.enum(dates).optional(),
  budget:z.enum(budget).optional(),
  cabin:z.enum(cabin).optional(),
  occupancy:z.enum(occupancy).optional(),
  excursions:z.enum(excursions).optional(),
  factors:z.array(z.enum(factors)).max(factors.length),
  comments:z.string().trim().max(2000),
  updates:z.boolean(),
  emailOptIn:z.literal(true).optional(),
  acknowledged:z.literal(true),
  website:z.literal(''),
}).strict().superRefine((v,ctx)=>{
  if(v.previousICSH==='Yes' && v.previousCruise==='No')ctx.addIssue({code:'custom',path:['previousCruise'],message:'Please check your previous cruise answers.'});
  if(!v.sensitiveConsent && (v.mobility.length || v.dietary.length))ctx.addIssue({code:'custom',path:['sensitiveConsent'],message:'Optional personal requirements need your consent.'});
  if(v.mobility.includes('No assistance needed')&&v.mobility.length>1)ctx.addIssue({code:'custom',path:['mobility'],message:'Please choose either no assistance or the help needed.'});
  if(v.dietary.includes('None')&&v.dietary.length>1)ctx.addIssue({code:'custom',path:['dietary'],message:'Please choose either no requirements or your requirements.'});
  for(const key of ['mobility','dietary','factors'] as const)if(new Set(v[key]).size!==v[key].length)ctx.addIssue({code:'custom',path:[key],message:'Please choose each option once.'});
});
// Shared parser for the enhanced form and native, script-free POST fallback.
export function formPayload(form:FormData|URLSearchParams){
 const value=(key:string)=>String(form.get(key)??'');
 const optional=(key:string)=>value(key)||undefined;
 return {id:value('id'),name:value('name'),email:value('email'),mobile:value('mobile'),membership:optional('membership'),previousICSH:value('previousICSH'),previousCruise:value('previousCruise'),interest:value('interest'),party:Number(value('party')),passport:value('passport'),airport:value('airport'),mobility:form.getAll('mobility'),dietary:form.getAll('dietary'),sensitiveConsent:value('sensitiveConsent')==='on',dates:optional('dates'),budget:optional('budget'),cabin:optional('cabin'),occupancy:optional('occupancy'),excursions:optional('excursions'),factors:form.getAll('factors'),comments:value('comments'),updates:value('updates')==='Yes',acknowledged:value('acknowledged')==='on',website:value('website'),...emailOptInSubmission(form)};
}
export type CruiseResponse=z.infer<typeof cruiseResponse>;
export type CruiseAnswers=Omit<CruiseResponse,'id'|'website'|'emailOptIn'> & {emailOptIn?:{wording:string}};
export type CruiseRow={id:string;submitted_at:string;notice_version:string;answers:CruiseAnswers};
export const columns: {key:keyof CruiseAnswers;label:string}[]=[
  {key:'name',label:'Full name'},{key:'email',label:'Email address'},{key:'mobile',label:'Mobile number'},{key:'membership',label:'ICSH membership (self-reported)'},
  {key:'previousICSH',label:'Previous ICSH cruise'},{key:'previousCruise',label:'Previous cruise'},{key:'interest',label:'Interest level'},{key:'party',label:'Party size'},
  {key:'passport',label:'Passport status'},{key:'airport',label:'Travel to Heathrow'},{key:'mobility',label:'Accessibility'},{key:'dietary',label:'Dietary requirements'},
  {key:'sensitiveConsent',label:'Optional requirements consent'},{key:'dates',label:'Preferred dates'},{key:'budget',label:'Budget per person'},{key:'cabin',label:'Cabin type'},
  {key:'occupancy',label:'Cabin occupancy'},{key:'excursions',label:'Group excursions'},{key:'factors',label:'Decision factors'},{key:'comments',label:'Feedback and concerns'},
  {key:'updates',label:'Cruise updates requested'},{key:'acknowledged',label:'Non-binding and privacy acknowledged'},
];
export function answerText(v:unknown):string {
  return Array.isArray(v)?v.join('; '):typeof v==='boolean'?(v?'Yes':'No'):String(v??'');
}
export function cruiseCsv(rows:CruiseRow[]){
  function cell(v:unknown){const s=answerText(v);return '"'+(/^[\s]*[=+@-]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';}
  return '\uFEFF'+[
    ['Reference','Submitted (UTC)','Privacy notice version','Email surveys and marketing opt-in',...columns.map(c=>c.label)],
    ...rows.map(r=>[r.id,r.submitted_at,r.notice_version,r.answers.emailOptIn?'Yes':'',...columns.map(c=>r.answers[c.key])])
  ].map(row=>row.map(cell).join(',')).join('\r\n');
}
