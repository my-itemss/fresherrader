# FresherRadar for Vercel

Same app as before, rebuilt so it can run on Vercel. Vercel functions cannot keep a SQLite file, so the data lives in **Turso** (hosted SQLite, free plan). Vercel functions cannot stay running either, so a **scheduler** calls `/api/cron` every minute to scan a batch of companies (each company is rechecked about every 10 minutes). The page checks for changes every 20 seconds instead of live push.

## Deploy (about 15 minutes)

### 1. Create the database (Turso, free, no card)
1. Sign up at turso.tech and create a database (region: Mumbai or Singapore if offered).
2. Copy its **URL** (starts with `libsql://`) and create a **token**.
   (Or add Turso from the Vercel Marketplace, which sets these two values for you.)

### 2. Put the code on GitHub and import it into Vercel
1. Unzip this folder, push it to a **private** GitHub repository.
2. In Vercel: Add New, Project, import the repository. Leave all build settings empty.
3. Before deploying, add Environment Variables:

| Name | Value |
|---|---|
| `TURSO_DATABASE_URL` | the `libsql://...` URL |
| `TURSO_AUTH_TOKEN` | the Turso token |
| `APP_PASSWORD` | a long password you choose (the login username can be anything) |
| `CRON_SECRET` | another long random string |

4. Deploy, then open your `.vercel.app` address and log in.

### 3. Turn on the scanning (required: nothing scans without this)
Pick one:

- **Free, every minute: cron-job.org.** Create a job for `https://YOUR-APP.vercel.app/api/cron`, schedule every 1 minute, and add the request header `Authorization: Bearer YOUR_CRON_SECRET`.
- **Free, every 5 minutes: GitHub Actions.** The file `.github/workflows/scan.yml` is included. Add repository secrets `SITE_URL` and `CRON_SECRET`. GitHub can delay runs.
- **Vercel Pro:** add this to `vercel.json`, then redeploy. (Vercel's free Hobby plan only allows a cron once a day.)

      "crons": [{ "path": "/api/cron", "schedule": "* * * * *" }]

  Vercel sends `CRON_SECRET` automatically.

If you call it every 5 minutes, add `?interval=5` to the address so each call checks a bigger batch.

The first scans are slow because the app has to work out each company's job system. Press **Scan now** a few times, then watch the Companies tab.

## Keeping your data
- Data lives in Turso, not Vercel. Redeploying never touches it.
- The app never deletes jobs. Closed ones stay in the Closed tab for 30 days (saved or applied jobs stay forever).
- To copy data from the old desktop version: `TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... node scripts/import.js path/to/old/jobs.db` (Node 22.13+).
- Writes are kept low on purpose: unchanged jobs are never rewritten, so scanning should stay well inside Turso's free monthly allowance. Check Turso's usage page after a few days.

## Run it on your computer
    npm install
    npm run dev          # uses a local jobs.db file, scans every minute
    npm test
    npm run check -- "Microsoft"     # what the app finds for one company

After editing `index.html`, run `npm run bundle` (a test fails if you forget).

## Limits
- Vercel functions are limited in time and output size. Scans stop after about 45 seconds and carry on next minute.
- Real job fetching has not been tested against live sites. Microsoft, Uber, Netflix and the Workday companies in `sources.js` are best guesses; use `npm run check` and the Companies tab to see errors.
- Google, Apple and Meta have no public job feed and stay manual.
- Everything on the page is behind the password, but this is a simple shared password. Do not reuse one you use elsewhere.

---

# Resume matching and the apply helper

## What it does
1. **Resume tab:** upload a PDF, DOCX or TXT. The app reads your contact details and skills and lets you correct them.
2. **Fit score on every job:** each job gets a score out of 100 from plain rules: how many of the skills the posting names are on your resume (50%), whether the title suits the roles you chose (25%), your preferred cities (15%) and the experience level (10%). Jobs show which skills match and which are not on your resume. If a posting lists no skills the score uses title, city and level only and says "title only".
3. **Apply queue:** press **＋ Apply queue** on a job, or let the app queue strong matches above a fit you choose (Resume tab, "Applying").
4. **Apply helper:** the separate `apply-helper` app (runs on your computer, with its own job list) does the form filling. It opens a control panel where you press **Start applying**. It opens each queued job in a visible browser, fills the form from your profile, attaches your resume, and **stops**. You read it, fix anything, and press **Submit yourself**, then click **I submitted it**, **Skip** or **Needs attention** in the panel. The site updates the job's status and your Applications tab.

The helper has no code that presses Submit. It cannot solve CAPTCHAs, and it does not sign in for you. If a site needs a login, sign in in the browser window it opens (the browser remembers it).

## No AI model
Everything is ordinary logic: a skills dictionary (`skills.js`), text extraction libraries (`unpdf` for PDF, `mammoth` for DOCX), keyword scoring (`match.js`), label-matching rules for forms (`fill.js` in the helper) and Playwright for the browser. There are no AI calls and no AI cost. Edit `skills.js` to add skills, and the rules in the helper's `fill.js` to teach the helper new questions.

## Set up the helper
See the README inside `apply-helper` (Node 18+, `npm install`, `npm run setup`, `npm start`). Enter your site address and password once in the panel.

## Please read
- **Real application forms vary a lot.** It was tested here only on mock forms that imitate Lever, Greenhouse (including one inside an iframe) and Ashby, plus a login page. Real sites use custom widgets, extra questions and CAPTCHAs it may not handle. It lists what it could not answer, and you complete the rest by hand.
- **Check every form before submitting.** The helper can misread a label. Never submit on trust.
- **Be selective.** Applying in bulk to roles you would not take hurts your chances and clogs recruiters' inboxes. The queue and daily limit are there so you choose.
- **Terms of use.** Some employers' sites restrict automated tools. The helper only fills a form that you then review and submit, at human pace, but you are responsible for how you use it.
- **Your data.** Your resume file, email and phone are stored in your Turso database behind your `APP_PASSWORD`. Do not use a shared or weak password.
- **Job fit is a guide.** Fit is only as good as the skills found in the posting. Many career sites give no description, so those show "title only".
