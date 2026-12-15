# KU Radio 99.9 FM website

Static site (`site/`) + Supabase backend + Netlify hosting from GitHub.
Stories, timetable, team, events, social/live settings, song requests and story photos all live in Supabase.
Staff publish from `/admin/` and the public site shows it straight away. No site-data.json upload, no zip.

## One-time setup

### 1. Supabase
1. Create a project at supabase.com.
2. **SQL Editor** -> New query -> paste `supabase/schema.sql` -> Run.
3. New query -> paste `supabase/seed.sql` -> Run (loads your current stories, timetable, team, events).
4. **Authentication -> Users -> Add user** -> staff email + password (tick "Auto Confirm User").
5. **Authentication -> Sign In / Providers -> Email**: turn OFF "Allow new users to sign up".
6. SQL Editor -> new query, with your real staff email(s):
   `insert into public.staff (email) values ('you@example.com');`
7. **Project Settings -> API**: copy the Project URL and the `anon public` key into `site/config.js`.

The anon key is safe to publish. Row Level Security in `schema.sql` means visitors can only read stories and send requests, and only emails in the `staff` table can publish.

### 2. GitHub (PowerShell, from inside this folder)
```powershell
git init
git add .
git commit -m "KU Radio site with Supabase backend"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/ku-radio.git
git push -u origin main
```
Create the empty `ku-radio` repo on GitHub first (no README).

### 3. Netlify
Add new site -> Import from Git -> pick the repo. `netlify.toml` already sets the publish folder (`site`). Every push to `main` redeploys.
The edge function in `netlify/edge-functions/story.js` makes shared story links show the title and photo on WhatsApp, X and Facebook. It reads your Supabase details from `site/config.js` automatically.

## Automatic show recording (GitHub Actions)
Every 5 minutes `.github/workflows/record-shows.yml` runs `recorder/record.py`. It reads the timetable, and for any live show that is on air with **Auto-record** on, it records the stream until the show ends (8:00 to 10:00 becomes one file), uploads the MP3 to a GitHub Release and publishes it under **Recorded shows**. No browser needs to be open.

One-time setup:
1. Supabase SQL Editor: run `supabase/add-recordings.sql`.
2. Supabase **Project Settings -> API**: copy the `service_role` (secret) key. Never put it in `config.js` or share it.
3. GitHub repo **Settings -> Secrets and variables -> Actions -> New repository secret**: name `SUPABASE_SERVICE_KEY`, value = that key.
4. GitHub repo **Settings -> Actions -> General -> Workflow permissions**: choose *Read and write permissions*.
5. The repo must be **public** (free Actions minutes and downloadable recordings). Settings -> General -> Danger zone -> Change visibility.
6. Actions tab -> *Record shows* -> *Run workflow*. It should print "No show to record right now" (or start recording if a show is on).
7. In the staff dashboard Timetable, make sure the live shows have Auto-record on.

Good to know:
- GitHub can start scheduled runs a few minutes late, so the first minutes of a show can be missing. The show description then says "Recording began N minutes after the show started".
- A 3 hour show is about 75 MB (mono MP3, 56 kbps). Recordings older than 14 days are deleted automatically. Change this and the sound quality with the optional repo variables `RETENTION_DAYS` and `AUDIO_BITRATE`; `STREAM_URL` overrides the stream address.
- Delete or rename a recording from the dashboard's Recorded shows tab. Deleting also removes the file within a day.
- GitHub pauses scheduled workflows after 60 days with no commits; the workflow adds a small keep-alive commit by itself when needed.

## Day to day
- Go to `/admin/`, sign in with your staff email, write a story, optionally upload a cover photo, press Publish. It is live immediately.
- Add more staff: create the user in Supabase Auth, then insert their email into `public.staff`.

## Notes
- If `config.js` is left empty the site falls back to the old mode (PIN login, browser storage, site-data.json) so nothing breaks while you set up.
- Recorded shows saved as audio files by the in-browser recorder still stay in that browser (not synced). Shows added with a link are synced.
- Keep the Backup tab's "Download backup" for occasional copies.
