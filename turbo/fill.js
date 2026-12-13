// Plain rules, no AI: match a form field's label to a profile value, then type it in.
// FILL_RULES are [regex, profile key], tried in order. fillForm runs inside the web page.
export const FILL_RULES = [
  ['e-?mail', 'email'], ['phone|mobile|contact number|whatsapp', 'phone'],
  ['linked\\s*in', 'linkedin'], ['git\\s*hub', 'github'], ['portfolio|personal (web)?site|website', 'portfolio'],
  ['first\\s*name|given name|forename', 'firstName'], ['last\\s*name|surname|family name', 'lastName'],
  ['^(full\\s+|legal\\s+|your\\s+)?name$', 'name'],
  ['current (company|employer|organi[sz]ation)|^org$', 'currentCompany'],
  ['current (ctc|salary|compensation)|ctc.*current', 'currentCtc'], ['expected (ctc|salary|compensation)|ctc.*expect', 'expectedCtc'],
  ['notice', 'noticePeriod'], ['years? of (work |professional )?experience|total experience', 'years'],
  ['(authori[sz]ed|legally|eligible|right) .*work|work authori[sz]ation', 'workAuth'], ['sponsor', 'sponsorship'], ['relocat', 'relocate'],
  ['how did you (hear|find)|where did you (hear|find)|referral source', 'source'],
  ['cover letter|covering letter', 'cover'],
  ['city|current location|where are you (based|located)|^location', 'location'],
];

// Runs in the page (and so cannot use anything outside this function).
export function fillForm({ values, rules }) {
  const R = rules.map(([src, key]) => [new RegExp(src, 'i'), key]);
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  const visible = el => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const strip = t => clean(t).replace(/[*✱]|\(required\)|\brequired\b/gi, '').trim();
  const pick = text => R.find(([re]) => re.test(strip(text)))?.[1];
  const labelOf = el => {
    const bits = [];
    for (const l of el.labels || []) { // label text only, without the options of a dropdown inside it
      const c = l.cloneNode(true);
      c.querySelectorAll('select, textarea, input, option').forEach(n => n.remove());
      bits.push(c.textContent);
    }
    for (const id of (el.getAttribute('aria-labelledby') || '').split(/\s+/)) if (id) bits.push(document.getElementById(id)?.textContent);
    bits.push(el.getAttribute('aria-label'), el.placeholder);
    if (!clean(bits.join(' '))) {
      const box = el.closest('fieldset, .application-question, [class*="question"], [class*="field"], li');
      bits.push(box?.querySelector('legend, label, [class*="label"]')?.textContent);
    }
    return clean(bits.join(' '));
  };
  const setVal = (el, v) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v); // works with React-style forms
    for (const t of ['input', 'change', 'blur']) el.dispatchEvent(new Event(t, { bubbles: true }));
  };
  if (document.querySelector('input[type=password]')) { // a login or sign-up box: leave it to the person
    return { filled: [], missing: [], fieldCount: document.querySelectorAll('input, textarea, select').length, loginWall: true };
  }
  const filled = [], missing = [], groups = new Map();
  const note = (label, v) => filled.push([label.slice(0, 60), String(v).slice(0, 40)]);

  for (const el of document.querySelectorAll('input, textarea, select')) {
    const type = (el.type || '').toLowerCase();
    if (['hidden', 'submit', 'button', 'file', 'checkbox', 'password', 'image', 'reset'].includes(type) || el.disabled || el.readOnly || !visible(el)) continue;
    if (type === 'radio') { const g = groups.get(el.name) || []; g.push(el); groups.set(el.name, g); continue; }
    const label = labelOf(el) || el.name || el.id;
    const key = pick(label) || pick(`${el.name} ${el.id}`);
    const required = el.required || el.getAttribute('aria-required') === 'true' || /[*✱]/.test(label);
    const value = key && values[key] ? String(values[key]) : '';
    if (el.tagName === 'SELECT') {
      const opts = [...el.options];
      const empty = el.selectedIndex <= 0 && (!el.value || /select|choose|--|please/i.test(opts[el.selectedIndex]?.text || ''));
      if (!empty) continue;
      const want = value.toLowerCase();
      const o = want && (opts.find(x => clean(x.text).toLowerCase() === want) || opts.find(x => clean(x.text).toLowerCase().startsWith(want)) || opts.find(x => clean(x.text).toLowerCase().includes(want)));
      if (o) { setVal(el, o.value); note(label, o.text); } else if (required) missing.push(strip(label));
      continue;
    }
    if (el.value) continue; // never overwrite what the site pre-filled
    if (value) { setVal(el, value); note(label, key === 'cover' ? '(cover note)' : value); } else if (required) missing.push(strip(label));
  }
  for (const [, radios] of groups) {
    const box = radios[0].closest('fieldset, [class*="question"], [class*="field"], li, div');
    const q = clean(box?.querySelector('legend, label, [class*="label"], p')?.textContent) || radios[0].name;
    const key = pick(q) || pick(radios[0].name);
    const required = radios.some(r => r.required) || /[*✱]/.test(q);
    if (radios.some(r => r.checked)) continue;
    const want = key && values[key] ? String(values[key]).toLowerCase() : '';
    const text = r => clean((r.labels?.[0] || r.parentElement)?.textContent).toLowerCase();
    const pickRadio = want && (radios.find(r => text(r) === want) || radios.find(r => text(r).startsWith(want)));
    if (pickRadio) { pickRadio.click(); note(q, text(pickRadio)); } else if (required) missing.push(strip(q));
  }
  const fieldCount = document.querySelectorAll('input:not([type=hidden]), textarea, select').length;
  return { filled, missing, fieldCount, loginWall: !!document.querySelector('input[type=password]') };
}
