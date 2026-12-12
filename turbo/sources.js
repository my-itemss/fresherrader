// Adapters for public job-board APIs. Each returns {id,title,location,url,description,detail?}
import { isIndia, titleCandidate } from './filter.js';

export async function getJSON(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(20000),
    headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'personal-job-tracker/1.0', ...options.headers },
  });
  if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { status: res.status });
  return res.json();
}

export const sources = {
  async greenhouse(slug) {
    const d = await getJSON(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs?content=true`);
    return d.jobs.map(j => ({ id: j.id, title: j.title, url: j.absolute_url, description: j.content,
      location: [j.location?.name, ...(j.offices || []).map(o => o.location || o.name)].filter(Boolean).join('; ') }));
  },
  async lever(slug) {
    const d = await getJSON(`https://api.lever.co/v0/postings/${slug}?mode=json`);
    return d.map(j => ({ id: j.id, title: j.text, url: j.hostedUrl,
      location: [j.categories?.location, ...(j.categories?.allLocations || []), j.country === 'IN' ? 'India' : ''].filter(Boolean).join('; '),
      description: [j.descriptionPlain, ...(j.lists || []).map(l => `${l.text} ${l.content}`), j.additionalPlain].join(' ') }));
  },
  async ashby(slug) {
    const d = await getJSON(`https://api.ashbyhq.com/posting-api/job-board/${slug}`);
    return d.jobs.map(j => ({ id: j.id, title: j.title, url: j.jobUrl, description: j.descriptionPlain,
      location: [j.location, j.address?.postalAddress?.addressCountry, ...(j.secondaryLocations || []).map(l => l.location)].filter(Boolean).join('; ') }));
  },
  async smartrecruiters(slug) {
    const all = [];
    for (let offset = 0; offset < 1000; offset += 100) {
      const d = await getJSON(`https://api.smartrecruiters.com/v1/companies/${slug}/postings?country=in&limit=100&offset=${offset}`);
      all.push(...d.content);
      if (offset + 100 >= d.totalFound) break;
    }
    return all.map(j => ({ id: j.id, title: j.name, location: `${j.location?.city || ''}, India`,
      url: `https://jobs.smartrecruiters.com/${slug}/${j.id}`, description: '',
      detail: async () => {
        const x = await getJSON(`https://api.smartrecruiters.com/v1/companies/${slug}/postings/${j.id}`);
        return Object.values(x.jobAd?.sections || {}).map(s => s.text).join(' ');
      } }));
  },
  async workable(slug) {
    const d = await getJSON(`https://apply.workable.com/api/v1/widget/accounts/${slug}?details=true`);
    return d.jobs.map(j => ({ id: j.shortcode, title: j.title, url: j.url, description: j.description,
      location: [j.city, j.country].filter(Boolean).join(', ') }));
  },
  async recruitee(slug) {
    const d = await getJSON(`https://${slug}.recruitee.com/api/offers/`);
    return d.offers.map(j => ({ id: j.id, title: j.title, url: j.careers_url,
      location: [j.location, j.country].filter(Boolean).join(', '), description: `${j.description} ${j.requirements}` }));
  },
  // slug format: tenant|wdN|site
  async workday(slug) {
    const [tenant, wd, site] = slug.split('|');
    const host = `https://${tenant}.${wd}.myworkdayjobs.com`;
    const api = `${host}/wday/cxs/${tenant}/${site}`;
    const all = [];
    for (let offset = 0; offset < 200; offset += 20) {
      const d = await getJSON(`${api}/jobs`, { method: 'POST',
        body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: 'software engineer India' }) });
      all.push(...d.jobPostings);
      if (d.jobPostings.length < 20) break;
    }
    return all.filter(j => j.externalPath).map(j => ({ id: j.externalPath, title: j.title,
      location: j.locationsText, url: `${host}/${site}${j.externalPath}`, description: '',
      detail: async () => (await getJSON(`${api}${j.externalPath}`)).jobPostingInfo?.jobDescription }));
  },
  // slug format: host|domain (Eightfold career sites, e.g. Netflix)
  async eightfold(slug) {
    const [host, domain] = slug.split('|');
    const all = [];
    for (let start = 0; start < 300; start += 100) {
      const d = await getJSON(`https://${host}/api/apply/v2/jobs?domain=${domain}&start=${start}&num=100&location=India&query=software`);
      const page = d.positions || [];
      all.push(...page);
      if (page.length < 100) break;
    }
    if (!all.length) throw new Error('no jobs returned (site format may have changed)');
    return all.map(j => ({ id: j.id, title: j.name, description: j.job_description || '',
      url: j.canonicalPositionUrl || `https://${host}/careers/job/${j.id}`,
      location: [j.location, ...(j.locations || [])].filter(Boolean).join('; ') }));
  },
  async microsoft() {
    const errors = [];
    try { return await sources.eightfold('apply.careers.microsoft.com|microsoft.com'); } catch (e) { errors.push(e.message); }
    try {
      const all = [];
      for (let pg = 1; pg <= 8; pg++) {
        const d = await getJSON(`https://gcsservices.careers.microsoft.com/search/api/v1/search?q=software%20engineer&lc=India&l=en_us&pg=${pg}&pgSz=20&o=Relevance&flt=true`);
        const page = d.operationResult?.result?.jobs || [];
        all.push(...page);
        if (page.length < 20) break;
      }
      if (!all.length) throw new Error('no jobs returned');
      return all.map(j => ({ id: j.jobId, title: j.title, url: `https://jobs.careers.microsoft.com/global/en/job/${j.jobId}`,
        location: (j.properties?.locations || []).join('; ') || 'India', description: j.properties?.description || '' }));
    } catch (e) { errors.push(e.message); }
    throw new Error(errors.join(' / '));
  },
  async uber() {
    const all = [];
    for (let page = 0; page < 5; page++) {
      const d = await getJSON('https://www.uber.com/api/loadSearchJobsResults?localeCode=en', { method: 'POST',
        headers: { 'x-csrf-token': 'x' }, body: JSON.stringify({ limit: 100, page, params: { location: [{ country: 'IND' }] } }) });
      const rows = d.data?.results || [];
      all.push(...rows);
      if (rows.length < 100) break;
    }
    if (!all.length) throw new Error('no jobs returned (site format may have changed)');
    return all.map(j => ({ id: j.id, title: j.title, url: `https://www.uber.com/global/en/careers/list/${j.id}/`,
      location: [j.location?.city, j.location?.country, ...(j.allLocations || []).map(l => `${l.city}, ${l.country}`)].filter(Boolean).join('; ') || 'India',
      description: j.description || '' }));
  },
  async amazon() {
    const all = [];
    for (let offset = 0; offset < 500; offset += 100) {
      const d = await getJSON(`https://www.amazon.jobs/en/search.json?base_query=software+development+engineer&normalized_country_code%5B%5D=IND&result_limit=100&offset=${offset}&sort=recent`);
      all.push(...d.jobs);
      if (d.jobs.length < 100) break;
    }
    return all.map(j => ({ id: j.id_icims || j.id, title: j.title, location: `${j.normalized_location || ''}, India`,
      url: `https://www.amazon.jobs${j.job_path}`, description: `${j.basic_qualifications} ${j.description}` }));
  },
};

// Fetch descriptions only for plausible India roles (for boards whose list has none).
export async function addDetails(jobs, cache) {
  for (const j of jobs) {
    if (!j.detail || !isIndia(j.location) || !titleCandidate(j.title)) continue;
    if (!cache.has(j.url)) {
      try { cache.set(j.url, await j.detail()); } catch { continue; }
    }
    j.description = cache.get(j.url);
  }
  return jobs;
}

// Boards that cannot be guessed from the company name. Add more here.
export const OVERRIDES = {
  Amazon: ['amazon', 'amazon'],
  Microsoft: ['microsoft', 'microsoft'],
  Uber: ['uber', 'uber'],
  NVIDIA: ['workday', 'nvidia|wd5|NVIDIAExternalCareerSite'],
  Adobe: ['workday', 'adobe|wd5|external_experienced'],
  Salesforce: ['workday', 'salesforce|wd12|External_Career_Site'],
};

// Best guesses, not verified. If one fails, the app falls back to auto-detection.
export const GUESSES = {
  Netflix: ['eightfold', 'explore.jobs.netflix.net|netflix.com'],
  Dell: ['workday', 'dell|wd1|External'],
  Intel: ['workday', 'intel|wd1|External'],
  Qualcomm: ['workday', 'qualcomm|wd5|External'],
  Micron: ['workday', 'micron|wd1|External'],
  Mastercard: ['workday', 'mastercard|wd1|CorporateCareers'],
  'Walmart Global Tech': ['workday', 'walmart|wd5|WalmartExternal'],
  PayPal: ['workday', 'paypal|wd1|jobs'],
  Autodesk: ['workday', 'autodesk|wd1|Ext'],
  HP: ['workday', 'hp|wd5|ExternalCareerSite'],
  'Red Hat': ['workday', 'redhat|wd5|Jobs'],
  Workday: ['workday', 'workday|wd5|Workday'],
  'Wells Fargo': ['workday', 'wf|wd1|WellsFargoJobs'],
};

// Probe every job system at once and reuse the jobs found, so nothing is downloaded twice.
export async function discover(name) {
  const base = name.toLowerCase().replace(/&/g, 'and');
  const slugs = [...new Set([base.replace(/[^a-z0-9]/g, ''), base.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')])];
  let uncertain = false;
  const tries = ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee']
    .flatMap(ats => slugs.map(slug => sources[ats](slug).then(
      jobs => (jobs.length ? { ats, slug, jobs } : null),
      e => { if (e.status !== 404) uncertain = true; return null; })));
  const found = (await Promise.all(tries)).find(Boolean); // first in priority order
  return found || { ats: uncertain ? null : 'none', slug: null };
}
