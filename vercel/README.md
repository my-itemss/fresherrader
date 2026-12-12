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
