# SDE1 Job Tracker

## Run
1. Install Node.js 22.13 or newer (24 LTS is fine).
2. In this folder: `npm start` (no `npm install` needed).
3. Open http://localhost:3000

The database is the file `jobs.db`, created automatically. There is no database URL.

## How it works
- On the first run it looks for each company's board on Greenhouse, Lever, Ashby, SmartRecruiters, Workable and Recruitee. This first pass is slow.
- It scans every 10 minutes while the program is running and your computer is awake.
- **Strong match**: junior title, or the description asks for 0-1 years.
- **Check experience**: no years found. Open the posting to confirm.
- Save jobs, track application stages, filter by city, work mode and age, export CSV, and enable browser alerts (while the page is open).

## Limits
- Companies shown as "manual" have no supported board. Use their "Search careers" button.
- Board names are guessed from company names, so a match can belong to a different company with the same name. Check the board shown in the Companies view.
- The Workday entries in `sources.js` and all the APIs have not been tested against the live sites. Errors appear in the Companies view.

## Customise
- Add companies: `companies.js`
- Add a known board: `OVERRIDES` in `sources.js`, e.g. `'Name': ['lever', 'slug']`
- Change filtering: `filter.js`
- Re-detect all boards: stop the app and delete `jobs.db` (this also clears your applied marks).
- Company logos are website icons loaded from Google's favicon service (needs internet; Google sees which company domains are shown). Fix wrong ones in DOMAINS in index.html.

## Deploy online
Needs a host that runs a process all the time and keeps a disk. Serverless or sleeping hosts will not scan every 10 minutes. Use HTTPS, or your password travels unprotected.

Settings: `APP_PASSWORD` (required, long and unique), `HOST=0.0.0.0`, `DB_FILE` on the persistent disk. Any username works at the login prompt.

With Docker on a server:

    docker build -t jobs .
    docker run -d --restart unless-stopped -p 127.0.0.1:3000:3000 -v jobsdata:/data -e APP_PASSWORD='your-long-password' jobs

Then put an HTTPS reverse proxy (for example Caddy: `caddy reverse-proxy --from your-domain.com --to 127.0.0.1:3000`) in front.
On a platform that builds the Dockerfile for you, attach a disk at `/data` and set `APP_PASSWORD`.
