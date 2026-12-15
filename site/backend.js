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
  const deleteRecording = id => rest('recordings?id=eq.' + encodeURIComponent(id), { method: 'DELETE', auth: true, prefer: MIN });
  const isStaff = async () => (await rest('rpc/is_staff', { method: 'POST', auth: true, body: {} })) === true;
  const upsertStory = s => rest('stories?on_conflict=id', { method: 'POST', auth: true, prefer: MERGE, body: normStory(s) });
  const deleteStory = id => rest('stories?id=eq.' + encodeURIComponent(id), { method: 'DELETE', auth: true, prefer: MIN });
  const setContent = (key, value) => rest('site_content?on_conflict=key', { method: 'POST', auth: true, prefer: MERGE, body: { key, value, updated_at: new Date().toISOString() } });
  const addRequest = r => rest('song_requests', { method: 'POST', prefer: MIN, body: { id: r.id, name: r.name, type: r.type, msg: r.msg } });
  const listRequests = () => rest('song_requests?select=id,name,type,msg,date&order=date.desc', { auth: true });
  const deleteRequest = id => rest('song_requests?id=eq.' + encodeURIComponent(id), { method: 'DELETE', auth: true, prefer: MIN });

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
  async function uploadImage(file) {
    const tok = await token(); if (!tok) throw new Error('Not signed in. Please log in again.');
    const blob = await shrink(file);
    const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[blob.type] || 'jpg';
    const path = 'stories/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + ext;
    const r = await fetch(BASE + '/storage/v1/object/story-images/' + path, { method: 'POST', headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': blob.type || 'image/jpeg' }, body: blob });
    if (!r.ok) { let m = ''; try { m = (await r.json()).message; } catch (e) {} throw new Error(m || ('Upload failed (' + r.status + ')')); }
    return BASE + '/storage/v1/object/public/story-images/' + path;
  }

  window.KUDB = { enabled, signIn, signOut, signedIn: () => !!getSess(), email: () => (getSess() || {}).email || '', isStaff, fetchAll, normStory, recToShow, updateRecording, deleteRecording, upsertStory, deleteStory, setContent, addRequest, listRequests, deleteRequest, uploadImage };
})();
