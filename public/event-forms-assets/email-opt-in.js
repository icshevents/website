export const emailOptInWording = 'Yes, I’d like ICSH to email me event feedback surveys, news and promotions. I can unsubscribe at any time.';

export const emailOptInCheckbox = `<label class="check"><input type="checkbox" name="emailOptIn">${emailOptInWording}</label>`;

export function emailOptInSubmission(form) {
  return form.get('emailOptIn') === 'on' ? {emailOptIn:true} : {};
}

export function emailOptInRecord(optedIn) {
  return optedIn === true ? {emailOptIn:{wording:emailOptInWording}} : {};
}
