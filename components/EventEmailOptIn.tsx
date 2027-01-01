import {emailOptInWording} from '@/public/event-forms-assets/email-opt-in.js';

export default function EventEmailOptIn() {
  return <label className="event-email-opt-in">
    <input type="checkbox" name="emailOptIn"/>
    <span>{emailOptInWording}</span>
  </label>;
}
