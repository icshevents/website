import {readPaymentReturnCookie} from '../membership-payments/core.ts';

export const iftariCookie = '__Host-icsh-iftari';

export function resumeProofs(header: string | null, secret: string) {
  return (header || '').split(';').flatMap(part => {
    const [name, raw] = part.trim().split('=');
    if (!name.startsWith(iftariCookie + '-')) return [];
    const proof = readPaymentReturnCookie(raw || '', secret);
    return proof && name === iftariCookie + '-' + proof.id ? [proof] : [];
  });
}
