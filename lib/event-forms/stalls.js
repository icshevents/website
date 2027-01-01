import {emailOptInRecord} from '../../public/event-forms-assets/email-opt-in.js';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { AppError, csvCell } from './domain.js';
import { constantEqual, digest } from './security.js';
const donationPackageId = 'donate-all-sales';
const donationLabel = 'Free stall · Donate 100% of sales';
const donationAgreement = 'I agree to donate 100% of my sales revenue from the event to the ICSH fundraiser, before deducting any costs.';
const trustWording = 'ICSH relies on stallholders to calculate their own net profit and transfer {percent}% of any profit made at the event. ICSH will not audit your profits.';

export function stallFormSettings(config) {
  if (config.salesDonationEnabled !== undefined || config.slug !== 'harrow-food-festival-2026-stall-hire') return config;
  return {
    ...config,
    salesDonationEnabled: true,
    profitSharing: {
      ...config.profitSharing,
      approved: true,
      definition: 'Net profit is sales revenue less eligible direct costs.',
      wording: trustWording,
    },
    agreements: {
      ...config.agreements,
      profit: 'I agree to calculate my net profit from the event and transfer {percent}% of any profit to the ICSH fundraiser.',
    },
  };
}

function fundraisingPackage(config) {
  return config.salesDonationEnabled
    ? { id: donationPackageId, label: donationLabel, fee: 0, tableDimensions: config.packages[0].tableDimensions }
    : null;
}

const text=(max=200)=>z.string().trim().min(1).max(max), optional=z.string().trim().max(3000).default('');
export const emailKinds=['received','approved','declined','payment_request','payment_confirmation','payment_failure','refund_confirmation','admin_new','admin_awaiting','admin_paid','admin_failed'];
const emailDefaults={received:'Thank you for applying to {event}. Your application {reference} has been received. We aim to respond within 48 hours. Please retain your reference.',approved:'Your application {reference} for {event} has been approved. Your stall is confirmed after successful payment of {fee}.',declined:'Thank you for your application {reference} for {event}. Unfortunately we are unable to allocate a stall. Any collected fee will be reviewed for a refund by the organising team.',payment_request:'Your application {reference} has been approved. Please use your private payment link to pay {fee}: {paymentLink}',payment_confirmation:'Payment update for {reference}: {paymentStatus}. Stall hire fee: {fee}. Application status: {status}.',payment_failure:'Payment for application {reference} was unsuccessful. No stall is confirmed. Please use your private link to try again: {paymentLink}',refund_confirmation:'Refund update for application {reference}: {paymentStatus}. Please contact the organising team with any questions.',admin_new:'New stall application {reference} for {event}. Applicant: {name}. Review it in the secured organiser workspace.',admin_awaiting:'Application {reference} is awaiting review for {event}.',admin_paid:'Payment update for {reference}: {paymentStatus}. Application status: {status}.',admin_failed:'Payment failed for application {reference}. Review the application in the secured organiser workspace.'};
export function defaultStallConfig(){return {id:'0ed7b85c-28ca-4f76-a35f-44eaa6a5e026',slug:'harrow-food-festival-2026-stall-hire',version:1,title:'Harrow Food Festival 2026 – Stall Hire Application',eventName:'Harrow Food Festival 2026',startsAt:'2026-12-13T12:00:00.000Z',endsAt:'2026-12-13T17:00:00.000Z',venue:'Harrow Central Mosque',status:'published',deadline:'',introduction:"Join us for the Harrow Food Festival 2026! We're inviting food vendors and local businesses to be part of a special community fundraising event.\nFunds raised will support UK charities and ICSH community projects.\nComplete the form below to apply for a stall. Our organising team will review your application and confirm availability.",beneficiaries:'UK charities and ICSH community projects',currency:'GBP',packages:[{id:'standard',label:'Standard',fee:6500,tableDimensions:'2 ft × 6 ft'}],workflow:'after_approval',profitSharing:{enabled:true,percentage:25,approved:false,definition:'Profit refers to sales revenue less eligible direct costs. The final calculation and reporting arrangements will be confirmed by the organising team.',wording:"In addition to the stall hire fee, participating stallholders agree to contribute {percent}% of their net profit from sales made during the event to ICSH's fundraising activities."},agreements:{hire:'I understand that the stall hire fee is {fee} for the use of one approximately {dimensions} table, subject to application approval.',profit:'I agree to contribute {percent}% of my net profit from sales made during the event to ICSH, in accordance with the final agreed profit-sharing terms.',management:"I agree to set up, manage, and clear my stall on the event day in accordance with the organiser's instructions.",safety:'I understand that hygiene, food presentation, and compliance with applicable food safety requirements are my responsibility.',accuracy:'I confirm that the information provided in this application is accurate and complete.'},emailTemplates:emailDefaults,mode:'live'};}
export function hydrateStalls(s){s.stallForms??=[defaultStallConfig()];s.stallApplications??=[];return s;}
export const configSchema=z.object({id:z.uuid(),slug:text(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),version:z.number().int().positive(),title:text(220),eventName:text(),startsAt:z.iso.datetime(),endsAt:z.iso.datetime(),venue:text(240),status:z.enum(['draft','published','closed']),deadline:z.union([z.literal(''),z.iso.datetime()]),introduction:text(6000),beneficiaries:text(500),currency:z.literal('GBP'),salesDonationEnabled:z.boolean().optional(),packages:z.array(z.object({id:text(60).regex(/^[a-z0-9_-]+$/),label:text(100),fee:z.number().int().min(1).max(10000000),tableDimensions:text(100)})).min(1).max(12),workflow:z.enum(['after_approval','at_submission']),profitSharing:z.object({enabled:z.boolean(),percentage:z.number().min(0).max(100),approved:z.boolean(),definition:text(3000),wording:text(3000)}),agreements:z.object({hire:text(3000),profit:text(3000),management:text(3000),safety:text(3000),accuracy:text(3000)}),emailTemplates:z.object(Object.fromEntries(emailKinds.map(k=>[k,text(6000)]))),mode:z.enum(['test','live'])}).superRefine((c,ctx)=>{if(Date.parse(c.endsAt)<=Date.parse(c.startsAt))ctx.addIssue({code:'custom',message:'End time must follow start time.'});if(c.deadline&&Date.parse(c.deadline)>Date.parse(c.startsAt))ctx.addIssue({code:'custom',message:'Deadline must be on or before the event starts.'});if(c.packages.some(p=>p.id===donationPackageId))ctx.addIssue({code:'custom',message:'The donation package identifier is reserved.'});if(new Set(c.packages.map(p=>p.id)).size!==c.packages.length)ctx.addIssue({code:'custom',message:'Stall package identifiers must be unique.'});});
export const stallCategories=['Hot food','Cold food','Drinks','Desserts and sweets','Packaged food','Other'];
export function findStallForm(s,slug,publicOnly=false){hydrateStalls(s);const c=s.stallForms.find(c=>c.slug===slug&&(!publicOnly||c.status!=='draft'));if(!c)throw new AppError('Stall form not found.',404);return c;}
export function publicStallConfig(c){const {emailTemplates,...safe}=stallFormSettings(c);const donation=fundraisingPackage(safe);return {...safe,stallCategories,donation:donation?{package:donation,agreement:donationAgreement}:null};}
export function saveStallConfig(s,body){hydrateStalls(s);const c=configSchema.parse(body);const i=s.stallForms.findIndex(f=>f.id===c.id);if(i<0)throw new AppError('Form not found.',404);if(s.stallForms[i].version!==c.version)throw new AppError('Settings changed elsewhere. Reload before saving.',409);if(s.stallForms.some(f=>f.slug===c.slug&&f.id!==c.id))throw new AppError('This shareable slug is already in use.',409);s.stallForms[i]={...c,mode:'live',version:c.version+1};return s.stallForms[i];}
export function duplicateStallForm(s,body){hydrateStalls(s);const b=z.object({id:z.uuid(),slug:text(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),title:text(220)}).strict().parse(body);const c=s.stallForms.find(f=>f.id===b.id);if(!c)throw new AppError('Form not found.',404);if(s.stallForms.some(f=>f.slug===b.slug))throw new AppError('This shareable slug is already in use.',409);const clone={...structuredClone(c),mode:'live',id:randomUUID(),slug:b.slug,title:b.title,version:1,status:'draft'};s.stallForms.push(clone);return clone;}
const applicationSchema=z.object({slug:text(100),configVersion:z.number().int().positive(),idempotencyKey:z.uuid(),emailOptIn:z.literal(true).optional(),personal:z.object({firstName:text(80),lastName:text(80),phone:text(60),email:z.email().max(254).transform(v=>v.toLowerCase()),whatsapp:z.boolean().default(false)}).strict(),business:z.object({name:optional,registrationNumber:z.string().trim().max(100).default(''),items:text(3000),category:z.enum(stallCategories),other:optional,requirements:optional}).strict(),packageId:text(60),agreements:z.record(z.string(),z.boolean()),testData:z.boolean().default(false),website:z.string().max(0).default('')}).strict();
const gbp=n=>'£'+(n/100).toFixed(2);
export function interpolate(value,vars){return value.replace(/\{([a-zA-Z]+)\}/g,(_,key)=>String(vars[key]??'{'+key+'}'));}
export function agreementSnapshot(c,p){const vars={fee:gbp(p.fee),dimensions:p.tableDimensions,percent:c.profitSharing.percentage};
  const {hire,profit,...common}=c.agreements;
  const terms=p.id===donationPackageId
    ? {donation:donationAgreement,...common}
    : {hire,...(c.profitSharing.enabled?{profit}:{}),...common};
  return Object.fromEntries(Object.entries(terms).map(([k,v])=>[k,interpolate(v,vars)]));}
export function registerStall(s, body, hash) {
  hydrateStalls(s);
  const existing = s.stallApplications.find(r => r.idempotencyKey === body.idempotencyKey);
  if (existing) {
    if (existing.capabilityHash === hash) return existing;
    throw new AppError('Application already submitted. Use your private confirmation link.', 409);
  }

  const b = applicationSchema.parse(body);
  const c = stallFormSettings(findStallForm(s, b.slug));
  if (c.status !== 'published' || Date.now() >= Date.parse(c.deadline || c.startsAt)) {
    throw new AppError('This application form is closed.', 409);
  }
  if (c.version !== b.configVersion) throw new AppError('The form has changed. Reload before applying.', 409);

  const phone = parsePhoneNumberFromString(b.personal.phone, {defaultCountry:'GB', extract:false});
  if (!phone?.isPossible()) throw new AppError('Enter a valid UK phone number or international number with its country code.');
  b.personal.phone = phone.number;
  if (b.business.category === 'Other' && !b.business.other) throw new AppError('Specify the other type of stall.');
  if (b.business.category !== 'Other') b.business.other = '';

  const donation = b.packageId === donationPackageId;
  const p = donation ? fundraisingPackage(c) : c.packages.find(p => p.id === b.packageId);
  if (!p) throw new AppError('Choose an available stall package.');
  const acks = agreementSnapshot(c, p);
  if (Object.keys(acks).some(k => b.agreements[k] !== true)) throw new AppError('Accept every required agreement.');

  const now = new Date().toISOString(), id = randomUUID();
  const {emailOptIn,...application} = b;
  const r = {
    ...application, personal:{...b.personal,...emailOptInRecord(emailOptIn)}, id, reference: (c.mode === 'test' ? 'STALL-TEST-' : 'STALL-') + id.replaceAll('-', '').slice(0, 12).toUpperCase(),
    formId: c.id, version: 1, mode: c.mode || 'live', testData: c.mode === 'test',
    createdAt: now, updatedAt: now, capabilityHash: hash, status: 'pending_review', notes: '',
    fee: p.fee, currency: 'GBP', packageSnapshot: structuredClone(p),
    profitSnapshot: donation ? {enabled:false, percentage:0, approved:true, definition:'', wording:''} : structuredClone(c.profitSharing),
    agreementSnapshot: acks,
    eventSnapshot: {title:c.title, eventName:c.eventName, venue:c.venue, startsAt:c.startsAt, endsAt:c.endsAt, beneficiaries:c.beneficiaries},
    emailSnapshot: structuredClone(c.emailTemplates),
    workflow: donation ? 'no_payment' : c.workflow,
    payment: {
      status: donation ? 'not_required' : 'unpaid',
      reference: null, provider: donation ? null : c.mode === 'test' ? 'demo' : 'not_connected',
      verified: false, amount: p.fee, currency: 'GBP',
    },
    paymentHistory: [],
  };
  s.stallApplications.push(r);
  return r;
}
export function safeStall(r,admin=false){const {capabilityHash,paymentCapabilityHash,idempotencyKey,emailSnapshot,notes,...safe}=r;return admin?{...safe,notes}:safe;}
export function requireStallCapability(req,r){const raw=String(req.headers['x-registration-token']||'');if(!r||!/^[a-f0-9]{64}$/.test(raw)||![r.capabilityHash,r.paymentCapabilityHash].filter(Boolean).some(h=>constantEqual(digest(raw),h)))throw new AppError('Application not found. Open your private application link.',404);}
export function stallPaymentAvailable(r){return r.payment.status!=='not_required'&&r.mode==='test'&&!['declined','cancelled'].includes(r.status)&&!['simulated_paid','simulated_refunded'].includes(r.payment.status)&&(r.workflow==='at_submission'||r.status==='approved_awaiting_payment');}
function change(r){r.version++;r.updatedAt=new Date().toISOString();return r;}
export function simulateStallPayment(r,outcome){if(!stallPaymentAvailable(r))throw new AppError('Payment is not available for this application.',409);z.enum(['success','failed','cancelled']).parse(outcome);r.payment={...r.payment,status:{success:'simulated_paid',failed:'failed',cancelled:'cancelled'}[outcome],reference:'DEMO-'+randomUUID(),verified:false};r.paymentHistory.push({...r.payment,at:new Date().toISOString()});if(outcome==='success'&&r.status==='approved_awaiting_payment')r.status='confirmed';return change(r);}
export function reviewStall(s,body){const b=z.object({id:z.uuid(),version:z.number().int().positive(),action:z.enum(['save','approve','decline','cancel','refund']),notes:z.string().trim().max(5000)}).strict().parse(body),r=s.stallApplications.find(r=>r.id===b.id);if(!r)throw new AppError('Application not found.',404);if(r.version!==b.version)throw new AppError('Application changed elsewhere. Reload before saving.',409);if(b.action==='approve'){if(r.status!=='pending_review')throw new AppError('Only pending applications can be approved.',409);r.status=['simulated_paid','not_required'].includes(r.payment.status)?'confirmed':'approved_awaiting_payment';}if(b.action==='decline'||b.action==='cancel'){if(['declined','cancelled'].includes(r.status))throw new AppError('This application is already closed.',409);r.status=b.action==='decline'?'declined':'cancelled';}if(b.action==='refund'){if(!['declined','cancelled'].includes(r.status)||r.payment.status!=='simulated_paid')throw new AppError('A demo refund requires a declined or cancelled application with a simulated payment.',409);r.payment={...r.payment,status:'simulated_refunded',refundReference:'DEMO-REFUND-'+randomUUID()};r.paymentHistory.push({...r.payment,at:new Date().toISOString()});}r.notes=b.notes;return change(r);}
export function stallEmail(r,kind,paymentLink='[Private payment link — create in the organiser workspace]'){if(!emailKinds.includes(kind))throw new AppError('Unknown email template.');const vars={event:r.eventSnapshot.eventName,reference:r.reference,fee:gbp(r.fee),name:r.personal.firstName+' '+r.personal.lastName,paymentLink,paymentStatus:r.payment.status,status:r.status};return {recipient:kind.startsWith('admin_')?'ICSH organiser (recipient to be configured)':r.personal.email,subject:r.eventSnapshot.eventName+' – '+kind.replaceAll('_',' ')+' – '+r.reference,body:'EMAIL PREVIEW — NOT SENT\n\n'+interpolate(r.payment.status==='not_required'&&kind==='approved'
    ? 'Your stall for {event} has been confirmed. Your application reference is {reference}. Please donate all sales revenue from the event to the ICSH fundraiser.'
    : r.emailSnapshot[kind],vars)+(r.payment.status==='not_required'
    ? '\n\nNo stall hire payment is required.'
    : '\n\nNo money has been collected. Online payment is not yet available. Payment and refund confirmations require verified processing.')+'\n\nICSH Events Team',sent:false};}
const stallCsvDate=value=>new Intl.DateTimeFormat('en-GB',{dateStyle:'short',timeStyle:'short',hourCycle:'h23',timeZone:'Europe/London'}).format(new Date(value));
export function stallCsv(rows){const columns=['Mode','Reference','Submitted (UK)','First name','Last name','Phone','Email','WhatsApp','Business','Business registration','Items','Stall category','Other category','Requirements','Package','Table dimensions','Fee GBP','Profit enabled','Profit percent','Terms approved','Profit definition','Profit agreement','Beneficiaries','Workflow','Application status','Payment status','Payment provider','Payment reference','Verified payment','Refund reference','Notes','Agreement snapshot'];return '\uFEFF'+[columns,...rows.map(r=>[r.mode==='live'?'LIVE':'TEST',r.reference,stallCsvDate(r.createdAt),r.personal.firstName,r.personal.lastName,r.personal.phone,r.personal.email,r.personal.whatsapp,r.business.name,r.business.registrationNumber,r.business.items,r.business.category,r.business.other,r.business.requirements,r.packageSnapshot.label,r.packageSnapshot.tableDimensions,(r.fee/100).toFixed(2),r.profitSnapshot.enabled,r.profitSnapshot.percentage,r.profitSnapshot.approved,r.profitSnapshot.definition,r.agreementSnapshot.profit,r.eventSnapshot.beneficiaries,r.workflow,r.status,r.payment.status,r.payment.provider,r.payment.reference,r.payment.verified,r.payment.refundReference,r.notes,JSON.stringify(r.agreementSnapshot)])].map(row=>row.map(csvCell).join(',')).join('\r\n');}
// Live Stripe Checkout, refunds and mail sending intentionally have no executable path.
export async function liveStallCheckout(){throw new AppError('Live payments are disabled pending ICSH approval and a reviewed Stripe integration.',503);}
