import { z } from 'zod';

export const referralMessage = 'This referral code is invalid or is not eligible for the selected membership. Please check your code and try again.';
export const referralCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{3,31}$/);
export const referralSnapshot = z.object({
  affiliateId: z.uuid(), codeId: z.uuid(), originalFee: z.number().int().positive().max(1000000),
  discount: z.number().int().positive(), discountRate: z.number().int().min(1).max(9999),
  commissionRate: z.number().int().min(0).max(10000), validationDays: z.number().int().min(0).max(365),
}).strict();
export type ReferralSnapshot = z.infer<typeof referralSnapshot>;

export function percentage(pence: number, basisPoints: number) {
  return Math.floor((pence * basisPoints + 5000) / 10000);
}

export function validReferralAmount(snapshot: ReferralSnapshot, originalFee: number, savedFee: number) {
  const result = referralSnapshot.safeParse(snapshot);
  return result.success && originalFee === snapshot.originalFee && savedFee > 0 &&
    snapshot.discount === percentage(originalFee, snapshot.discountRate) && originalFee - snapshot.discount === savedFee;
}

export const pounds = (pence: number) => new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'}).format(pence / 100);
export const referralLink = (code: string) => `/membership?category=new&ref=${encodeURIComponent(code)}#join`;
export const activeProgramme = (settings: { enabled: boolean; starts_at: string; ends_at: string | null }, now = Date.now()) =>
  settings.enabled && Date.parse(settings.starts_at) <= now && (!settings.ends_at || now < Date.parse(settings.ends_at));
