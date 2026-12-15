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

## Day to day
- Go to `/admin/`, sign in with your staff email, write a story, optionally upload a cover photo, press Publish. It is live immediately.
- Add more staff: create the user in Supabase Auth, then insert their email into `public.staff`.

## Notes
- If `config.js` is left empty the site falls back to the old mode (PIN login, browser storage, site-data.json) so nothing breaks while you set up.
- Recorded shows saved as audio files by the in-browser recorder still stay in that browser (not synced). Shows added with a link are synced.
- Keep the Backup tab's "Download backup" for occasional copies.
