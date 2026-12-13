# FresherRadar Apply Helper (all in one, runs on your computer)

One app that does everything, with no hosting, no database URL and no accounts:

1. **Scans career sites** of ~750 companies (a batch every minute while the app is open) and lists SDE1 / fresher jobs in India with apply links and company logos.
2. **Holds your resume.** Upload a PDF, DOCX or TXT on the *Resume* tab. Skills and contact details are read with plain keyword rules (no AI).
3. **Scores every job against your resume** (skill match, role, city, level) and sorts by best fit.
4. **Apply queue.** Press **＋ Apply queue** on a job, or let strong matches queue automatically.
5. **Apply helper** (the **Helper ↗** tab). A small pool of workers (3 by default, up to 8) opens queued jobs in separate browser tabs, fills each form from your profile, attaches your resume, and **stops**. You review each tab and press Submit yourself, then click *I submitted it*, *Skip* or *Needs attention*. A worker only takes the next job after you decide, so at most 3 forms are ever waiting on you.

**A human gives the final approval on every application.** The code has no path that clicks Submit (`npm test` checks this).

## Run it
You need Node 18 or newer.

    npm install
    npm run setup     # once: downloads the Chromium browser the helper controls
    npm start         # opens http://localhost:4777

Windows: double-click `start.bat`. Mac: double-click `start.command` (run `chmod +x start.command` once).
Everything is stored in the `data` folder (`jobs.db` is a plain SQLite file; back it up by copying it). Keep the app open for scans to run. The first full pass over 750 companies takes a while.

## Daily use
1. **Find jobs**: browse, search (`company:razorpay loc:pune "exact phrase" -senior`), filter, sort by *Best fit for me*.
2. Add the ones you want to the **Apply queue**.
3. Open **Helper ↗** and press **Start applying**. For each job: check what was filled, answer the "Needs you" questions in the browser window, review, press Submit on the company's page, then tell the panel what you did.

## Auto-queue and auto-prepare
- After you upload a resume, every open **strong match** with fit of 70% or more is queued automatically, including jobs found before the upload. Change the threshold on the Resume tab (or set it to off).
- **Helper → Settings → "Prepare automatically"** starts a run whenever jobs are waiting. It still stops at every form for your approval.
- **Stop** returns every open form to your queue. If the app is closed mid-run, those jobs return to the queue next time it starts.

## If something does not work
- *"The helper's browser is not installed"*: run `npm run setup` once.
- *"The helper browser is already open"*: close the leftover helper browser window, then start again.
- Nothing is queued: upload a resume first (the Resume tab), and check the *Minimum fit* threshold there.
- A site shows "Login needed": sign in inside the helper's browser tab once. It remembers you.

## Good to know
- If a site needs a login, sign in in the browser window. The helper never types passwords, and the browser remembers you (`data/browser`).
- CAPTCHAs and unusual widgets are left to you. The panel lists required questions it could not answer.
- The daily limit (Resume tab) and the pause between jobs (Helper → Settings) keep it at a human pace.
- The app only listens on `localhost`. Do not expose it to a network. Your resume and phone number stay on this computer.
- Logos come from public icon services and need internet. If one is wrong, add the company to `DOMAINS` in `index.html` and `apply.html`.
- Google, Apple and Meta have no public job feed, so they are not scanned automatically.
- Tested here on mock forms imitating Lever, Greenhouse (inside an iframe) and Ashby, and a login page. Real forms vary: always check before submitting, apply selectively, and respect each site's terms.
- `npm run check -- "Company"` tests one company's connector.
