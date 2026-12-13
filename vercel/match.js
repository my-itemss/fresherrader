// Scores how well a job fits a profile using plain rules (no AI).
export const CITY_RE = {
  Bengaluru: /bengaluru|bangalore/i, Hyderabad: /hyderabad/i, Pune: /pune/i, Chennai: /chennai/i, Mumbai: /mumbai/i,
  'Delhi NCR': /delhi|gurgaon|gurugram|noida/i, Kolkata: /kolkata/i, Ahmedabad: /ahmedabad/i,
};

// Which kind of engineer does a job title describe? (empty = generic "Software Engineer")
const TITLE = {
  fullstack: /full[- ]?stack/i,
  backend: /back-?end|server|\bapi\b|\bjava\b|python|node|golang|django|spring|\.net|\bphp\b|ruby|platform|infrastructure/i,
  frontend: /front-?end|\bui\b|react|angular|vue|web (developer|engineer)|javascript/i,
  android: /android|kotlin/i, ios: /\bios\b|swift/i,
  data: /data (engineer|scientist|analyst)|analytics|\betl\b/i, ml: /machine learning|\bml\b|\bai\b|deep learning|\bnlp\b/i,
  devops: /devops|\bsre\b|reliability|cloud|security/i, qa: /\bqa\b|\btest|sdet|quality/i,
};
export const ROLES = Object.keys(TITLE);
export const titleFamilies = title => ROLES.filter(r => TITLE[r].test(title));

// Which roles do someone's skills point to?
const ROLE_SKILLS = {
  backend: ['Java', 'Spring', 'Node.js', 'Express', 'Django', 'Flask', 'FastAPI', '.NET', 'Go', 'PHP', 'SQL', 'MySQL', 'PostgreSQL', 'Microservices', 'REST APIs'],
  frontend: ['React', 'Angular', 'Vue', 'HTML', 'CSS', 'Tailwind', 'JavaScript', 'TypeScript', 'Next.js', 'Redux'],
  android: ['Android', 'Kotlin', 'Jetpack Compose', 'Flutter', 'React Native'], ios: ['iOS', 'Swift', 'Objective-C', 'Flutter', 'React Native'],
  data: ['Pandas', 'NumPy', 'Spark', 'Hadoop', 'Airflow', 'Tableau', 'Power BI', 'Data Analysis', 'SQL'],
  ml: ['Machine Learning', 'Deep Learning', 'NLP', 'Computer Vision', 'TensorFlow', 'PyTorch', 'scikit-learn', 'LLM', 'Generative AI'],
  devops: ['Docker', 'Kubernetes', 'Terraform', 'Jenkins', 'CI/CD', 'AWS', 'Azure', 'GCP', 'Linux', 'Ansible'],
  qa: ['Selenium', 'Cypress', 'Pytest', 'JUnit', 'Jest', 'Postman', 'Unit Testing'],
};
export function guessRoles(skills) {
  const have = new Set(skills);
  const hits = Object.entries(ROLE_SKILLS).map(([role, list]) => [role, list.filter(s => have.has(s)).length]).filter(([, n]) => n >= 2);
  const roles = hits.sort((a, b) => b[1] - a[1]).slice(0, 3).map(([r]) => r);
  const has = r => roles.includes(r);
  if (has('backend') && has('frontend') && !has('fullstack')) roles.push('fullstack');
  return roles;
}

export function fit(job, profile) {
  const have = new Set((profile.skills || []).map(s => s.toLowerCase()));
  const need = job.skills ? job.skills.split(',').filter(Boolean) : [];
  const matched = need.filter(s => have.has(s.toLowerCase()));
  const missing = need.filter(s => !have.has(s.toLowerCase()));
  const roles = profile.roles || [], cities = profile.cities || [];
  const fams = titleFamilies(job.title);
  const wants = f => roles.includes(f) || (f === 'fullstack' && (roles.includes('backend') || roles.includes('frontend')))
    || (roles.includes('fullstack') && (f === 'backend' || f === 'frontend'));
  const title = !fams.length || !roles.length ? 0.7 : fams.some(wants) ? 1 : 0.3;
  const city = !cities.length || /remote/i.test(job.location) || cities.some(c => CITY_RE[c]?.test(job.location)) ? 1 : 0.4;
  const exp = job.match === 'strong' ? 1 : 0.7;
  const partial = !need.length; // no skills found in the posting, so fit rests on title, city and level
  const skill = partial ? 0 : Math.min(1, matched.length / Math.max(3, Math.min(need.length, 8)));
  const score = partial ? 0.6 * title + 0.2 * city + 0.2 * exp : 0.5 * skill + 0.25 * title + 0.15 * city + 0.1 * exp;
  return { fit: Math.round(score * 100), partial, matched: matched.slice(0, 8), missing: missing.slice(0, 6) };
}
