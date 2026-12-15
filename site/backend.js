/* KU Radio backend: talks to Supabase with plain fetch (no SDK needed).
   Used by the public site (read stories, send requests) and the staff dashboard (sign in, publish, upload photos). */
(function(){
  const C = window.KU_CONFIG || {};
  const BASE = String(C.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const ANON = String(C.SUPABASE_ANON_KEY || '').trim();
  const enabled = /^https:\/\/[^\s/]+$/.test(BASE) && ANON.length > 20;
  const SK = 'kur_sb_session';

  /* ---- auth session (staff only) ---- */
  const getSess = () => { try { return JSON.parse(localStorage.getItem(SK)); } catch (e) { return null; } };
  const setSess = s => { try { s ? localStorage.setItem(SK, JSON.stringify(s)) : localStorage.removeItem(SK); } catch (e) {} };
  async function authCall(path, body, tok) {
    const r = await fetch(BASE + '/auth/v1/' + path, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error_description || j.msg || j.message || 'Sign-in failed');
    return j;
  }
  const pack = (j, old) => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Math.floor(Date.now() / 1000) + (j.expires_in || 3600), email: (j.user && j.user.email) || (old && old.email) || '' });
  async function signIn(email, password) { const s = pack(await authCall('token?grant_type=password', { email, password })); setSess(s); return s; }
  async function sendCode(email) { await authCall('otp', { email, create_user: true }); }
  async function verifyCode(email, code) { const s = pack(await authCall('verify', { type: 'email', email, token: String(code).trim() })); setSess(s); return s; }
  async function token() {
    let s = getSess(); if (!s) return '';
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    try { s = pack(await authCall('token?grant_type=refresh_token', { refresh_token: s.refresh_token }), s); setSess(s); return s.access_token; }
    catch (e) { setSess(null); return ''; }
  }
  async function signOut() { const s = getSess(); setSess(null); if (s) { try { await authCall('logout', {}, s.access_token); } catch (e) {} } }

  /* ---- REST ---- */
  async function rest(path, o) {
    o = o || {};
    let tok = ANON;
    if (o.auth) { tok = await token(); if (!tok) throw new Error('Not signed in. Please log in again.'); }
    const headers = { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
    if (o.prefer) headers.Prefer = o.prefer;
    const r = await fetch(BASE + '/rest/v1/' + path, { method: o.method || 'GET', headers, cache: 'no-store', body: o.body === undefined ? undefined : JSON.stringify(o.body) });
    const t = await r.text();
    let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
    if (!r.ok) throw new Error((j && (j.message || j.hint)) || ('Server error ' + r.status));
    return j;
  }
  const MIN = 'return=minimal', MERGE = 'resolution=merge-duplicates,return=minimal';

  const normStory = s => ({ id: s.id, slug: s.slug || null, title: s.title, category: s.category || 'News', author: s.author || '', image: s.image || '', body: s.body, date: s.date });

  async function fetchAll() {
    const [stories, content, recs] = await Promise.all([
      rest('stories?select=id,slug,title,category,author,image,body,date&order=date.desc'),
      rest('site_content?select=key,value'),
      rest('recordings?select=id,title,host,descr,show_date,started_at,url,duration_sec&status=eq.ready&order=show_date.desc,started_at.desc').catch(() => [])   /* automatic recordings; empty until the table exists */
    ]);
    const out = { stories: (stories || []).map(normStory), recordings: recs || [] };
    (content || []).forEach(r => { out[r.key] = r.value; });
    return out;
  }
  const recToShow = r => ({ id: 'rec-' + r.id, recId: r.id, rec: true, title: r.title, host: r.host || '', desc: r.descr || '', date: r.started_at || r.show_date, url: r.url, duration: r.duration_sec || 0 });
  const updateRecording = (id, f) => rest('recordings?id=eq.' + encodeURIComponent(id), { method: 'PATCH', auth: true, prefer: MIN, body: f });
  async function deleteRecording(id) {
    const q = 'recordings?id=eq.' + encodeURIComponent(id);
    const row = ((await rest(q + '&select=url', { auth: true })) || [])[0];
    if (!row) return;   /* already gone */
    /* file first: the host delete rule for the file only works while the row still exists */
    const file = String(row.url).split('/object/public/show-audio/')[1];
    if (file) {
      const r = await fetch(BASE + '/storage/v1/object/show-audio/' + file, { method: 'DELETE', headers: { apikey: ANON, Authorization: 'Bearer ' + await token() } });
      if (!r.ok) { const t = await r.text(); if (r.status !== 404 && !/not.?found/i.test(t)) throw new Error('The audio file could not be deleted (' + r.status + ').'); }
    }
    const gone = await rest(q, { method: 'DELETE', auth: true, prefer: 'return=representation' });
    if (!gone || !gone.length) throw new Error('You can only delete your own manual uploads.');
  }
  const myUploads = () => rest('recordings?select=id,title,started_at,duration_sec&tag=eq.manual&uploaded_by=eq.' + encodeURIComponent(((getSess() || {}).email || '').toLowerCase()) + '&order=started_at.desc&limit=50', { auth: true });
  /* manual recording from the studio PC: file to Storage, then a row the public site lists */
  async function publishRecording(blob, t) {
    const tok = await token(); if (!tok) throw new Error('Not signed in. Please log in again.');
    const file = t.id + (blob.type.includes('mp4') ? '.m4a' : '.webm');
    const r = await fetch(BASE + '/storage/v1/object/show-audio/' + file, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': blob.type }, body: blob });
    if (!r.ok) { const j = await r.json().catch(() => ({})); if (!/exist|duplicate/i.test(j.message || j.error || '')) throw new Error(j.message || ('Upload failed (' + r.status + ')')); }
    const start = new Date(t.start);
    await rest('recordings?on_conflict=id', { method: 'POST', auth: true, prefer: 'resolution=ignore-duplicates,return=minimal', body: {
      id: 'manual-' + t.id, slot_id: 'manual-' + t.id, show_date: start.toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' }),
      title: t.title, host: t.host || '', started_at: t.start, ended_at: new Date(start.getTime() + t.duration * 1000).toISOString(),
      url: BASE + '/storage/v1/object/public/show-audio/' + file, tag: 'manual', size_bytes: blob.size, duration_sec: t.duration, status: 'ready' } });
  }
  const saveHostActivity = row => rest('host_activity?on_conflict=id', { method: 'POST', auth: true, prefer: MERGE, body: row });
  const getHostActivity = id => rest('host_activity?select=*&id=eq.' + encodeURIComponent(id), { auth: true });
  const listHostActivity = () => rest('host_activity?select=*&order=updated_at.desc&limit=200', { auth: true });
  const listRunsheets = () => rest('show_runsheets?select=slot_id,items', { auth: true });
  const saveRunsheet = (slot_id, show_title, items, by) => rest('show_runsheets?on_conflict=slot_id', { method: 'POST', auth: true, prefer: MERGE, body: { slot_id, show_title: String(show_title || '').slice(0, 200), items, updated_by: by || '', updated_at: new Date().toISOString() } });
  const deleteRunsheet = slot_id => rest('show_runsheets?slot_id=eq.' + encodeURIComponent(slot_id), { method: 'DELETE', auth: true, prefer: MIN });
  const listRecordingNow = () => rest('recordings?select=title&status=eq.recording', { auth: true });
  const isStaff = async () => (await rest('rpc/is_staff', { method: 'POST', auth: true, body: {} })) === true;
  const upsertStory = s => rest('stories?on_conflict=id', { method: 'POST', auth: true, prefer: MERGE, body: normStory(s) });
  const deleteStory = id => rest('stories?id=eq.' + encodeURIComponent(id), { method: 'DELETE', auth: true, prefer: MIN });
  /* host show notes: one site_content row per show per day (key "show_note:<slotId>|<date>"), so hosts never overwrite each other.
     getShowNotes still returns { "<slotId>|<date>": note } and also reads the old single "show_notes" row. Public read. */
  const hasNote = x => x && typeof x === 'object' && (x.topic || x.guests || x.notes || x.link);
  async function getShowNotes() {
    const out = {}, cut = Date.now() - 3 * 864e5;
    try {
      const old = await rest('site_content?key=eq.show_notes&select=value');
      const v = old && old[0] && old[0].value;
      if (v && typeof v === 'object' && !Array.isArray(v)) Object.keys(v).forEach(k => { if (hasNote(v[k]) && Date.parse(v[k].at) > cut) out[k] = v[k]; });
    } catch (e) {}
    const rows = await rest('site_content?key=like.show_note:*&select=key,value&order=updated_at.desc&limit=200');
    (rows || []).forEach(r => { const k = String(r.key).slice(10); if (hasNote(r.value) && Date.parse(r.value.at) > cut) out[k] = r.value; });
    return out;
  }
  async function saveShowNote(key, note) {
    await setContent('show_note:' + key, note || {});     /* clearing saves an empty note: only admins may delete rows */
    return await getShowNotes();
  }
  const setContent = (key, value) => rest('site_content?on_conflict=key', { method: 'POST', auth: true, prefer: MERGE, body: { key, value, updated_at: new Date().toISOString() } });
  async function addRequest(r) {
    const base = { id: r.id, name: r.name, type: r.type, msg: r.msg };
    try { await rest('song_requests', { method: 'POST', prefer: MIN, body: { ...base, slot_id: r.slot_id || '', show_title: r.show_title || '', show_date: r.show_date || null } }); }
    catch (e) { if (!r.slot_id || /too many|already sent|a lot of requests/i.test(e.message || '')) throw e; await rest('song_requests', { method: 'POST', prefer: MIN, body: base }); }   /* database not upgraded yet: still deliver the request */
  }
  async function listRequests() {
    try { return await rest('song_requests?select=id,name,type,msg,date,slot_id,show_title,show_date,status&order=date.desc&limit=2000', { auth: true }); }
    catch (e) { return await rest('song_requests?select=id,name,type,msg,date&order=date.desc&limit=2000', { auth: true }); }
  }
  const setRequestStatus = (id, status) => rest('song_requests?id=eq.' + encodeURIComponent(id), { method: 'PATCH', auth: true, prefer: MIN, body: { status } });

  /* ---- roles and staff list (admin only) ---- */
  const myRole = async () => { try { return (await rest('rpc/staff_role', { method: 'POST', auth: true, body: {} })) || ''; } catch (e) { return ''; } };
  const myName = async () => { try { return (await rest('rpc/staff_name', { method: 'POST', auth: true, body: {} })) || ''; } catch (e) { return ''; } };
  const listStaff = () => rest('staff?select=email,name,role&order=created_at.asc', { auth: true });
  const addStaff = (email, name, role) => rest('staff', { method: 'POST', auth: true, prefer: MIN, body: { email: String(email).trim().toLowerCase(), name: name || '', role } });
  const setStaffRole = (email, role) => rest('staff?email=eq.' + encodeURIComponent(email), { method: 'PATCH', auth: true, prefer: MIN, body: { role } });
  const setStaffName = (email, name) => rest('staff?email=eq.' + encodeURIComponent(String(email).trim().toLowerCase()), { method: 'PATCH', auth: true, prefer: MIN, body: { name: String(name || '').trim().slice(0, 80) } });
  /* creating logins with passwords needs the server key, so it goes through a Netlify function that checks the caller is an admin */
  async function staffFn(body) {
    const tok = await token(); if (!tok) throw new Error('Not signed in. Please log in again.');
    const r = await fetch('/.netlify/functions/staff-admin', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('Server error ' + r.status));
    return j;
  }
  const createStaffLogin = (email, name, role, password) => staffFn({ action: 'create', email, name, role, password });
  const setStaffPassword = (email, password) => staffFn({ action: 'password', email, password });
  const removeStaff = email => rest('staff?email=eq.' + encodeURIComponent(email), { method: 'DELETE', auth: true, prefer: MIN });

  /* ---- story photos: shrink in the browser, then store in Supabase Storage ---- */
  function shrink(file) {
    return new Promise(res => {
      const img = new Image(), u = URL.createObjectURL(file);
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        c.toBlob(b => res(b || file), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(u); res(file); };
      img.src = u;
    });
  }
  async function uploadImage(file, folder) {
    const tok = await token(); if (!tok) throw new Error('Not signed in. Please log in again.');
    const blob = await shrink(file);
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[blob.type] || 'jpg';
    const path = (folder || 'stories') + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + ext;
    const r = await fetch(BASE + '/storage/v1/object/story-images/' + path, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
    if (!r.ok) { let m = ''; try { m = (await r.json()).message; } catch (e) {} throw new Error(m || ('Upload failed (' + r.status + ')')); }
    return BASE + '/storage/v1/object/public/story-images/' + path;
  }

  /* ---- email-link sign-in: Supabase's default emails send a link that lands here with the login in the URL hash ---- */
  (function () {
    try {
      const h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
      const at = h.get('access_token'), rt = h.get('refresh_token');
      if (!at || !rt) return;
      const pl = JSON.parse(atob(at.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      setSess({ access_token: at, refresh_token: rt, expires_at: Math.floor(Date.now() / 1000) + (+h.get('expires_in') || 3600), email: pl.email || '' });
      history.replaceState(null, '', location.pathname + location.search);
      if (!/\/admin\/?(index\.html)?$/.test(location.pathname)) location.replace('/admin/');
    } catch (e) {}
  })();

  window.KUDB = { myUploads, rest, enabled, signIn, sendCode, verifyCode, signOut, signedIn: () => !!getSess(), email: () => (getSess() || {}).email || '', isStaff, myName, fetchAll, normStory, recToShow, updateRecording, deleteRecording, upsertStory, deleteStory, setContent, addRequest, listRequests, setRequestStatus, myRole, listStaff, addStaff, createStaffLogin, setStaffPassword, setStaffRole, setStaffName, removeStaff, uploadImage, getShowNotes, saveShowNote, publishRecording, listRecordingNow, saveHostActivity, listRunsheets, saveRunsheet, deleteRunsheet, getHostActivity, listHostActivity };
})();
