import {emailOptInRecord} from '../../public/event-forms-assets/email-opt-in.js';
import {capacityMessage} from '../events-hub/capacity.ts';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError, occupied } from './domain.js';
import { membershipMobileKey } from '../membership-eligibility.ts';
import { verifiedBookingPrice } from './booking-membership.ts';

const email=z.email().max(254).transform(s=>s.toLowerCase());
const name=z.string().trim().min(1).max(80).refine(s=>!/[<>\u0000-\u001f]/.test(s),'Enter a valid name.');
export const bookingQuoteSchema=z.object({eventId:z.uuid(),email,quantity:z.number().int().min(0).max(12),childQuantity:z.number().int().min(0).max(12).default(0),continueAsNonMember:z.boolean().default(false),discountCode:z.string().trim().max(32).optional()}).strict();
export const bookingRegistrationSchema=z.object({
 eventId:z.uuid(),idempotencyKey:z.uuid(),firstName:name,lastName:name,email,
 mobile:z.string().trim().max(25).refine(v=>Boolean(membershipMobileKey(v)),'Enter a valid mobile number.'),
 attendees:z.array(z.object({firstName:name,lastName:name}).strict()).min(1).max(12),
 quantity:z.number().int().min(1).max(12),childQuantity:z.number().int().min(0).max(12).default(0),dietaryRequirements:z.string().trim().max(2000).default(''),additionalNotes:z.string().trim().max(2000).default(''),
 terms:z.literal(true),emailOptIn:z.literal(true).optional(),continueAsNonMember:z.boolean().default(false),discountCode:z.string().trim().max(32).optional(),website:z.string().max(0).default(''),
 expectedQuote:z.object({configurationVersion:z.number().int().nonnegative(),unitAmount:z.number().int().min(0).max(1000000),total:z.number().int().min(0).max(12000000),discountPence:z.number().int().min(0).max(12000000).optional(),payablePence:z.number().int().min(0).max(12000000).optional()}).strict(),
}).strict().superRefine((v,c)=>{if(v.attendees.length!==v.quantity)c.addIssue({code:'custom',path:['attendees'],message:'Enter a first and last name for every adult and child booked.'});});
export function bookingEvent(state,id){const e=state.events.find(e=>e.id===id&&e.status==='published'&&e.pricingStrategy==='booking_email');if(!e||Date.parse(e.startsAt)<=Date.now())throw new AppError('This registration form is not open.',409);return e;}
const requestHash=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
export function bookingReplay(state,input,capabilityHash){
 const old=state.registrations.find(r=>r.eventId===input.eventId&&r.idempotencyKey===input.idempotencyKey);
 if(!old)return null;
 if(old.capabilityHash!==capabilityHash||old.requestHash!==requestHash(input))throw new AppError('This booking was already saved. Use your private confirmation link.',409);
 return old;
}
export function registerBooking(state,input,capabilityHash,proof,promotion){
 const old=bookingReplay(state,input,capabilityHash);if(old)return old;
 const event=bookingEvent(state,input.eventId);let quote;
 try{quote=verifiedBookingPrice(event,input.email,input.quantity,input.continueAsNonMember,proof,undefined,input.childQuantity||0);}catch{throw new AppError('Pricing needs to be checked again. Review the current price before submitting.',409);}
 if(quote.configurationVersion!==input.expectedQuote.configurationVersion||quote.unitAmount!==input.expectedQuote.unitAmount||quote.total!==input.expectedQuote.total)throw new AppError('Your price has changed. Check the updated price and submit again.',409);
 if(Boolean(input.discountCode)!==Boolean(promotion))throw new AppError('Check your discount and updated total before submitting.',409);
 if(promotion&&(
   promotion.grossPence!==quote.total||input.expectedQuote.discountPence!==promotion.discountPence
   ||input.expectedQuote.payablePence!==promotion.netPence
   ||promotion.scopeId!==event.id||promotion.scopeKind!=='tickets'
 ))throw new AppError('Your discount has changed. Apply the code again.',409);
 if(!promotion&&(input.expectedQuote.discountPence!==undefined||input.expectedQuote.payablePence!==undefined))throw new AppError('This booking cannot use a previous discount.',409);
 if(occupied(state,event.id)+input.quantity>event.capacity)throw new AppError(occupied(state,event.id)>=event.capacity?capacityMessage:'There are not enough places remaining for this group.',409);
 const id=randomUUID(),now=new Date().toISOString(),memberTicket=quote.discountEligible===true;
 const ticket=memberTicket?'member':'nonmember';
 const record={id,idempotencyKey:input.idempotencyKey,requestHash:requestHash(input),reference:(event.prototype?'TEST-':'EVT-')+id.slice(0,8).toUpperCase(),
  eventId:event.id,eventTitle:event.title,eventStartsAt:event.startsAt,contact:{firstName:input.firstName,lastName:input.lastName,name:input.firstName+' '+input.lastName,email:input.email,phone:membershipMobileKey(input.mobile),...emailOptInRecord(input.emailOptIn)},
  attendees:input.attendees.map((a,i)=>({firstName:a.firstName,lastName:a.lastName,name:a.firstName+' '+a.lastName,ticket:i>=quote.adultQuantity?'child':ticket,unitAmount:i>=quote.adultQuantity?quote.childUnitAmount:quote.unitAmount,membershipId:'',membership:null})),
  booking:{pricingStrategy:'booking_email',quantity:input.quantity,childQuantity:quote.childQuantity,adultQuantity:quote.adultQuantity,membership:quote,terms:event.eventTerms,termsAgreed:true,prototype:Boolean(event.prototype),grossTicketPence:quote.total,discountPence:promotion?.discountPence||0,...(promotion?{promotion}:{} )},
  answers:{dietary:input.dietaryRequirements,additional:input.additionalNotes},questionSnapshot:[{id:'dietary',label:'Dietary requirements'},{id:'additional',label:'Additional notes'}],
  total:promotion?promotion.netPence:quote.total,currency:'gbp',mode:event.mode||'live',status:(promotion?promotion.netPence:quote.total)?'pending':'confirmed_free',paymentProvider:'not_connected',createdAt:now,updatedAt:now,capabilityHash,notes:''};
 state.registrations.push(record);return record;
}
