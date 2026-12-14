import {z} from 'zod';

// Campaign labels only: never keep full URLs, recipient IDs, email addresses or tokens.
const label=z.string().max(80).regex(/^[a-z0-9][a-z0-9_-]*$/);
export const membershipSourceSchema=z.object({
  method:z.enum(['tagged_link','referrer','untracked']),
  source:label,medium:label.optional(),campaign:label.optional(),content:label.optional(),
}).strict();
export type MembershipSource=z.infer<typeof membershipSourceSchema>;
const clean=(value:string|null)=>{const v=value?.trim().toLowerCase();return v&&label.safeParse(v).success?v:undefined;};

/** Evidence of the form entry, not proof of who clicked or what caused payment. */
export function captureMembershipSource(href:string,referrer=''):MembershipSource {
  const url=new URL(href);
  const source=clean(url.searchParams.get('utm_source'));
  if(source){
    const result:MembershipSource={method:'tagged_link',source};
    for(const key of ['medium','campaign','content'] as const){const v=clean(url.searchParams.get('utm_'+key));if(v)result[key]=v;}
    return result;
  }
  try{
    const previous=new URL(referrer);
    if(['https:','http:'].includes(previous.protocol)){
      const internal=previous.hostname===url.hostname||/^(www\.)?icsh\.org\.uk$/.test(previous.hostname);
      // Store a normalised host label, never the path/query (which may contain personal data).
      const host=clean(previous.hostname.replaceAll('.','_'));
      if(host)return {method:'referrer',source:internal?'website':host};
    }
  }catch{/* Missing or private referrer does not identify a source. */}
  return {method:'untracked',source:'direct_or_unknown'};
}

export function membershipSourceLabel(value?:MembershipSource):string {
  if(!value)return 'Unknown (not recorded)';
  if(value.method==='untracked')return 'Direct / unknown';
  return `${value.source}${value.medium?' / '+value.medium:''}${value.campaign?' · '+value.campaign:''}${value.content?' · '+value.content:''}${value.method==='referrer'?' (referrer)':' (tracked link)'}`;
}

export function renewalTrackingUrl(stage:string,test=false){
  const url=new URL('https://icsh.org.uk/membership');
  url.searchParams.set('category','renewal');
  url.searchParams.set('utm_source','renewal_reminder');
  url.searchParams.set('utm_medium','email');
  url.searchParams.set('utm_campaign',test?'renewal_test':'membership_renewal');
  url.searchParams.set('utm_content',stage);
  url.hash='join';return url.href;
}
