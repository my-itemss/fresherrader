import { extractText, getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';
import { extractSkills } from './skills.js';
import { CITY_RE, guessRoles } from './match.js';

export const MAX_BYTES = 3 * 1024 * 1024;

export async function resumeText(buffer, name = '') {
  const head = buffer.subarray(0, 4).toString('latin1');
  if (head === '%PDF') {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    return (await extractText(pdf, { mergePages: true })).text;
  }
  if (head.startsWith('PK')) return (await mammoth.extractRawText({ buffer })).value;
  if (/\.(txt|md)$/i.test(name)) return buffer.toString('utf8');
  throw new Error('Please upload a PDF, DOCX or TXT file.');
}

// Everything here is a guess the person can edit on the profile page.
export function parseResume(text) {
  const t = text.replace(/\r/g, '');
  const lines = t.split('\n').map(s => s.trim()).filter(Boolean);
  const email = t.match(/[\w.+-]+@[\w-]+\.[\w.-]+/)?.[0] || '';
  const phone = (t.match(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/)?.[0] || '').replace(/\s+/g, ' ').trim();
  const linkedin = t.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[\w%-]+/i)?.[0] || '';
  const github = t.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[\w-]+/i)?.[0] || '';
  const name = lines.slice(0, 6).find(l => /^[A-Za-z][A-Za-z .'-]{2,40}$/.test(l) && l.split(/\s+/).length <= 4 && !/resume|curriculum|vitae|profile|summary|objective/i.test(l)) || '';
  const [firstName = '', ...rest] = name.split(/\s+/);
  const head = t.slice(0, 800);
  const location = Object.entries(CITY_RE).find(([, re]) => re.test(head))?.[0] || '';
  const years = Number(t.match(/(\d+(?:\.\d+)?)\+?\s*years?\s+(?:of\s+)?(?:professional\s+|work\s+)?experience/i)?.[1] || 0);
  const skills = extractSkills(t);
  const full = s => (/^https?:/i.test(s) || !s ? s : 'https://' + s);
  return { name, firstName, lastName: rest.join(' '), email, phone, linkedin: full(linkedin), github: full(github), location, years, skills, roles: guessRoles(skills) };
}
