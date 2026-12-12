const INDIA = /\b(india|bengaluru|bangalore|hyderabad|pune|chennai|mumbai|gurgaon|gurugram|noida|delhi|kolkata|ahmedabad|kochi|jaipur|indore|coimbatore|chandigarh|mohali|trivandrum|thiruvananthapuram)\b/i;

const ROLE = /\b(sde|swe|mts|software|developer|back[- ]?end|front[- ]?end|full[- ]?stack|member of technical staff|(android|ios|mobile|web|platform|application) engineer)\b/i;

const SENIOR = /\b(senior|sr|staff(?! *-? *software)|principal|lead|manager|director|head|architect|intern|internship|ii|iii|iv|sde[- ]?[2-9]|swe[- ]?[2-9]|engineer[- ]?[2-9]|l[4-9])\b/i;

const JUNIOR = /\b(sde[- ]?(1|i)|swe[- ]?(1|i)|engineer[- ]?(1|i)|developer[- ]?(1|i)|junior|jr|graduate|new ?grad|fresher|entry[- ]level|associate|trainee)\b/i;

export const stripHtml = (html = '') => String(html)
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');

// "N years" requirement mentioned near experience wording, or null.
export function minYears(text = '') {
  const re = /(\d{1,2})\s*(?:\+|(?:-|–|to)\s*\d{1,2})?\s*\+?\s*(?:years?|yrs?)(?=[^.]{0,60}?(?:experience|exp\b|software|development|programming|building))/gi;
  const found = [...text.matchAll(re)].map(m => Number(m[1]));
  // Use the highest stated minimum, so "5+ years ... 1 year of Java" is rejected.
  return found.length ? Math.max(...found) : null;
}

export const isIndia = location => INDIA.test(location || '');

export const titleCandidate = title =>
  ROLE.test(title) && !SENIOR.test(title.replace(/member of technical staff/i, 'mts'));

// Returns null (reject) or a match level.
export function classify({ title, location, description }) {
  if (!isIndia(location) || !titleCandidate(title)) return null;
  const years = minYears(stripHtml(description));
  if (years !== null && years > 1) return null;
  if (JUNIOR.test(title) || years !== null) return 'strong';
  return 'check'; // experience not stated: open the posting and confirm
}
