#!/usr/bin/env python3
"""KU Radio background recorder (runs on GitHub Actions every 5 minutes).

What it does each run:
  1. Reads the timetable from Supabase.
  2. For every live slot that is on air right now (and has Auto-record on), records the stream
     until the slot ends (an 8:00-10:00 show is recorded from 8:00 to 10:00 and saved as its own file).
  3. Uploads the MP3 to a GitHub Release and publishes it to the website through the `recordings` table.
  4. Once a day, deletes recordings older than RETENTION_DAYS.

Only the Python standard library, ffmpeg and the `gh` CLI are used (both are on the GitHub runner).
"""
import json, os, re, shutil, subprocess, sys, threading, time, unicodedata
import urllib.error, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

EAT = timezone(timedelta(hours=3))          # Nairobi, no daylight saving
MIN_KEEP = 120                              # seconds; shorter partial recordings are discarded and retried
HERE = os.path.dirname(os.path.abspath(__file__))


def log(*a):
    print(datetime.now(EAT).strftime('%H:%M:%S'), *a, flush=True)


def cfg_from_site():
    out = {}
    try:
        txt = open(os.path.join(HERE, '..', 'site', 'config.js'), encoding='utf-8').read()
        out['url'] = (re.search(r'SUPABASE_URL\s*:\s*"([^"]+)"', txt) or [None, ''])[1]
        out['anon'] = (re.search(r'SUPABASE_ANON_KEY\s*:\s*"([^"]+)"', txt) or [None, ''])[1]
    except OSError:
        pass
    return out


_site = cfg_from_site()
SB = (os.environ.get('SUPABASE_URL') or _site.get('url') or '').rstrip('/')
ANON = os.environ.get('SUPABASE_ANON_KEY') or _site.get('anon') or ''
SERVICE = os.environ.get('SUPABASE_SERVICE_KEY') or ''
STREAM = os.environ.get('STREAM_URL') or 'https://stream.zeno.fm/m6dzimylnaguv'
REPO = os.environ.get('GITHUB_REPOSITORY', '')
KEEP_DAYS = int(os.environ.get('RETENTION_DAYS') or 14)
BITRATE = os.environ.get('AUDIO_BITRATE') or '56k'
SKIP_UPLOAD = os.environ.get('SKIP_UPLOAD') == '1'     # testing only


def api(method, path, key, body=None, prefer=None):
    req = urllib.request.Request(SB + '/rest/v1/' + path, method=method,
                                 data=None if body is None else json.dumps(body).encode())
    req.add_header('apikey', key); req.add_header('Authorization', 'Bearer ' + key)
    req.add_header('Content-Type', 'application/json')
    if prefer: req.add_header('Prefer', prefer)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            t = r.read().decode()
            return r.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def slugify(t):
    s = unicodedata.normalize('NFKD', str(t or '')).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:60] or 'show'


def hm(t):
    h, m = str(t).split(':'); return int(h) * 60 + int(m)


def occurrences(slot, now):
    """Yield (date, start, end) for every run of this slot that is on air at `now` (handles shows past midnight)."""
    for back in (0, 1):
        d = (now - timedelta(days=back)).date()
        if (d.weekday() + 1) % 7 not in (slot.get('days') or []):    # timetable uses Sunday=0
            continue
        base = datetime(d.year, d.month, d.day, tzinfo=EAT)
        start, end = base + timedelta(minutes=hm(slot['start'])), base + timedelta(minutes=hm(slot['end']))
        if end <= start: end += timedelta(days=1)
        if start <= now < end - timedelta(seconds=MIN_KEEP):
            yield d, start, end


def claim(rid, row, now):
    """Reserve this show so two runs never record it twice. Returns True if we own it."""
    st, _ = api('POST', 'recordings', SERVICE, row, 'return=minimal')
    if st < 300: return True
    if st != 409:
        log('Could not claim', rid, st, _); return False
    # someone claimed it: take over only if their heartbeat stopped (crashed run) and nothing was published
    stale = (now - timedelta(minutes=10)).isoformat()
    st, rows = api('PATCH', 'recordings?id=eq.%s&status=eq.recording&updated_at=lt.%s' % (urllib.parse.quote(rid), urllib.parse.quote(stale)),
                   SERVICE, {'updated_at': now.isoformat(), 'started_at': now.isoformat()}, 'return=representation')
    return st < 300 and isinstance(rows, list) and len(rows) == 1


def ensure_ffmpeg():
    if shutil.which('ffmpeg'): return
    log('Installing ffmpeg...')
    subprocess.run('sudo apt-get update -qq && sudo apt-get install -y -qq ffmpeg', shell=True, check=True)


def duration_of(path):
    try:
        out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                             capture_output=True, text=True, check=True).stdout.strip()
        return int(float(out))
    except Exception:
        return 0


def record(slot, d, start, end, now):
    rid = '%s-%s' % (slot['id'], d.isoformat())
    tag = 'show-%s-%s' % (d.isoformat(), slugify(slot['id']))
    late_min = int((now - start).total_seconds() // 60)
    desc = slot.get('desc') or ''
    if late_min >= 3:
        desc = (desc + ' ' if desc else '') + '(Recording began %d minutes after the show started.)' % late_min
    row = {'id': rid, 'slot_id': slot['id'], 'show_date': d.isoformat(), 'title': slot.get('title') or 'Show',
           'host': slot.get('host') or '', 'descr': desc, 'started_at': now.isoformat(), 'status': 'recording', 'tag': tag,
           'updated_at': now.isoformat()}
    if not claim(rid, row, now):
        log('Already being recorded or done:', rid); return
    secs = int((end - now).total_seconds())
    log('Recording', row['title'], 'for', secs // 60, 'min, until', end.strftime('%H:%M'))
    ensure_ffmpeg()
    tmp = os.path.join('/tmp', rid + '.mp3')
    cmd = ['ffmpeg', '-hide_banner', '-loglevel', 'warning', '-y']
    if STREAM.startswith('http'):
        cmd += ['-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '15']
    cmd += ['-i', STREAM, '-t', str(secs), '-vn', '-ac', '1', '-ar', '32000', '-c:a', 'libmp3lame', '-b:a', BITRATE, tmp]

    stop = threading.Event()
    def beat():                                   # heartbeat so other runs know we are alive
        while not stop.wait(120):
            api('PATCH', 'recordings?id=eq.' + urllib.parse.quote(rid), SERVICE, {'updated_at': datetime.now(EAT).isoformat()}, 'return=minimal')
    threading.Thread(target=beat, daemon=True).start()
    rc = subprocess.run(cmd).returncode
    stop.set()

    dur = duration_of(tmp) if os.path.exists(tmp) else 0
    if dur < MIN_KEEP:
        log('Recording too short (%ss, exit %s). Releasing the claim so the next run can retry.' % (dur, rc))
        api('DELETE', 'recordings?id=eq.' + urllib.parse.quote(rid), SERVICE, prefer='return=minimal')
        if os.path.exists(tmp): os.remove(tmp)
        return

    fname = '%s-%s.mp3' % (slugify(row['title']), d.isoformat())
    final = os.path.join('/tmp', fname)
    shutil.move(tmp, final)
    size = os.path.getsize(final)
    url = 'https://github.com/%s/releases/download/%s/%s' % (REPO, tag, fname)
    if not SKIP_UPLOAD:
        subprocess.run(['gh', 'release', 'delete', tag, '--cleanup-tag', '-y', '--repo', REPO], capture_output=True)
        up = subprocess.run(['gh', 'release', 'create', tag, final, '--repo', REPO,
                             '--title', '%s (%s)' % (row['title'], d.isoformat()),
                             '--notes', 'Automatic recording of %s on %s.' % (row['title'], d.isoformat())])
        if up.returncode != 0:
            log('Upload failed; releasing the claim.'); api('DELETE', 'recordings?id=eq.' + urllib.parse.quote(rid), SERVICE, prefer='return=minimal'); return
    st, resp = api('PATCH', 'recordings?id=eq.' + urllib.parse.quote(rid), SERVICE,
                   {'status': 'ready', 'url': url, 'size_bytes': size, 'duration_sec': dur,
                    'ended_at': datetime.now(EAT).isoformat(), 'updated_at': datetime.now(EAT).isoformat()}, 'return=minimal')
    log('Published', row['title'], '(%d min, %.0f MB)' % (dur // 60, size / 1e6), 'status', st)
    os.remove(final)


def cleanup(now):
    cutoff = (now - timedelta(days=KEEP_DAYS)).isoformat()
    st, rows = api('GET', 'recordings?select=id,tag,url&created_at=lt.' + urllib.parse.quote(cutoff), SERVICE)
    for r in (rows if isinstance(rows, list) else []):
        log('Removing old recording', r['id'])
        audio = (r.get('url') or '').partition('/object/public/show-audio/')[2]
        if audio and not SKIP_UPLOAD:             # manual upload: free the storage space too
            req = urllib.request.Request(SB + '/storage/v1/object/show-audio/' + audio, method='DELETE',
                                         headers={'apikey': SERVICE, 'Authorization': 'Bearer ' + SERVICE})
            try: urllib.request.urlopen(req, timeout=30).close()
            except urllib.error.URLError as e: log('Could not delete audio file', e); continue
        if r.get('tag') and not SKIP_UPLOAD:
            subprocess.run(['gh', 'release', 'delete', r['tag'], '--cleanup-tag', '-y', '--repo', REPO], capture_output=True)
        api('DELETE', 'recordings?id=eq.' + urllib.parse.quote(r['id']), SERVICE, prefer='return=minimal')
    if SKIP_UPLOAD: return
    # releases whose recording was deleted from the dashboard
    st, allrows = api('GET', 'recordings?select=tag', SERVICE)
    keep = {r['tag'] for r in allrows} if isinstance(allrows, list) else None
    if keep is None: return
    out = subprocess.run(['gh', 'release', 'list', '--repo', REPO, '--limit', '300', '--json', 'tagName'], capture_output=True, text=True)
    try: tags = [x['tagName'] for x in json.loads(out.stdout or '[]')]
    except ValueError: tags = []
    for t in tags:
        if t.startswith('show-') and t not in keep:
            log('Removing orphan release', t)
            subprocess.run(['gh', 'release', 'delete', t, '--cleanup-tag', '-y', '--repo', REPO], capture_output=True)


def main():
    if not (SB and ANON and SERVICE):
        sys.exit('Missing SUPABASE_URL / SUPABASE_ANON_KEY (site/config.js) or the SUPABASE_SERVICE_KEY secret.')
    now = datetime.fromisoformat(os.environ['NOW_OVERRIDE']) if os.environ.get('NOW_OVERRIDE') else datetime.now(EAT)
    st, rows = api('GET', 'site_content?key=eq.slots&select=value', ANON)
    slots = rows[0]['value'] if st == 200 and rows else []
    jobs = []
    for s in slots:
        if s.get('type') != 'live' or not s.get('autoRec') or not s.get('start') or not s.get('end'): continue
        for d, start, end in occurrences(s, now):
            jobs.append(threading.Thread(target=record, args=(s, d, start, end, now)))
    if not jobs: log('No show to record right now.')
    for j in jobs: j.start()
    for j in jobs: j.join()
    if os.environ.get('FORCE_CLEANUP') == '1' or (now.hour == 4 and now.minute < 10):
        cleanup(now)


if __name__ == '__main__':
    main()
