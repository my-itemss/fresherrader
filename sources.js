// Adapters for public job-board APIs. Each returns {id,title,location,url,description,detail?}
import { isIndia, titleCandidate } from './filter.js';

export async function getJSON(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(20000),
    headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': 'personal-job-tracker/1.0' },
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
  NVIDIA: ['workday', 'nvidia|wd5|NVIDIAExternalCareerSite'],
  Adobe: ['workday', 'adobe|wd5|external_experienced'],
  Salesforce: ['workday', 'salesforce|wd12|External_Career_Site'],
};

// Try likely board names on each public job system.
export async function discover(name) {
  const base = name.toLowerCase().replace(/&/g, 'and');
  const slugs = [...new Set([base.replace(/[^a-z0-9]/g, ''), base.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')])];
  let uncertain = false;
  for (const ats of ['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workable', 'recruitee']) {
    for (const slug of slugs) {
      try {
        const jobs = await sources[ats](slug);
        if (jobs.length) return { ats, slug };
      } catch (e) {
        if (e.status !== 404) uncertain = true; // network problem or rate limit
      }
    }
  }
  return { ats: uncertain ? null : 'none', slug: null };
}
