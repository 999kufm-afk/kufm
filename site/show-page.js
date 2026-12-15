(async () => {
  const { id, show } = window.KU_SHOW;
  const $ = (i) => document.getElementById(i), DB = window.KUDB;
  const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
  const voter = store('ku_voter') || Math.random().toString(36).slice(2); store('ku_voter', voter);

  /* next airing, East Africa Time (UTC+3, no daylight saving) */
  const now = new Date(Date.now() + 3 * 36e5), mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  const m = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
  let date = '', when = '';
  for (let d = 0; d < 8 && !when; d++) {
    const day = new Date(+now + d * 864e5);
    if (!show.days.includes(day.getUTCDay()) || (d === 0 && mins >= m(show.end))) continue;
    date = day.toISOString().slice(0, 10);
    when = d === 0 && mins >= m(show.start) ? 'On air now, until ' + show.end
      : (d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })) + ' at ' + show.start;
  }
  $('when').textContent = when;
  const url = location.origin + '/show/' + id + '/';
  KUShare.mount($('share'), { title: show.title + ' on KU Radio 99.9 FM. ' + when, url, category: 'Show' });
  DB.getShowNotes().then((all) => {
    const n = all[show.id + '|' + date];
    if (n) $('note').innerHTML = [n.topic && 'Topic: ' + n.topic, n.guests && 'In the studio: ' + n.guests, n.notes].filter(Boolean).map((t) => '<p><b>' + esc(t) + '</b></p>').join('');
  }).catch(() => {});

  const role = DB.signedIn() ? await DB.myRole() : '';
  const staff = ['admin', 'host', 'producer'].includes(role);
  const rpc = (f, body) => DB.rest('rpc/' + f, { method: 'POST', body });

  let posts = [], replies = [], votes = [], own = [], seq = 0, busy = 0, shown = '';

  function render() {
    const all = replies.concat(own.filter((o) => !replies.some((r) => r.post_id === o.post_id && r.name === o.name && r.msg === o.msg)));
    const sig = JSON.stringify([posts, all, votes]); if (sig === shown) return; shown = sig;
    /* keep what the person is typing across a redraw */
    const feed = $('feed'), drafts = {}, f = document.activeElement, focus = f && feed.contains(f) && f.dataset.k;
    feed.querySelectorAll('input[data-k]').forEach((i) => { drafts[i.dataset.k] = i.value; });
    feed.innerHTML = posts.length ? '' : '<p>No posts yet. The hosts will share updates here.</p>';
    posts.forEach((p) => {
      const a = document.createElement('article');
      const mine = votes.filter((v) => v.post_id === p.id), total = mine.reduce((t, v) => t + +v.n, 0), voted = store('ku_v' + p.id);
      const poll = p.kind === 'poll' ? '<div class="poll row" style="flex-direction:column">' + p.options.map((o, i) => {
        const pc = total ? Math.round(100 * (+(mine.find((v) => v.choice === i) || {}).n || 0) / total) : 0;
        return `<button data-vote="${i}" ${voted ? `disabled style="--w:${pc}%"` : ''}>${esc(o)}${voted ? ' ' + pc + '%' : ''}</button>`;
      }).join('') + '</div>' : '';
      a.innerHTML = `<small>${esc(p.author || 'KU Radio')}, ${new Date(p.created_at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' })}</small>
<p>${esc(p.body).replace(/\n/g, '<br>')}</p>${p.image ? `<img src="${esc(p.image)}" alt="">` : ''}
${p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener">Open link</a>` : ''}${poll}
${all.filter((r) => r.post_id === p.id).map((r) => `<div class="reply ${r.approved ? '' : 'pending'}"><b>${esc(r.name)}</b> ${esc(r.msg)} ${r.approved ? '' : staff && r.id ? `<button data-ok="${r.id}">Approve</button>` : '<small>waiting for approval</small>'}</div>`).join('')}
<form class="row"><input data-k="n${p.id}" name="n" placeholder="Your name" maxlength="40" required><input data-k="t${p.id}" name="t" placeholder="${p.kind === 'question' ? 'Your answer' : 'Say something'}" maxlength="300" required><button class="primary">Send</button></form>
<div class="row"><button data-heart ${store('ku_h' + p.id) ? 'disabled' : ''}>❤ ${p.hearts}</button>${staff ? '<button data-del>Delete post</button>' : ''}</div><div data-share></div>`;
      KUShare.mount(a.querySelector('[data-share]'), { title: p.body.slice(0, 120), url: url + '?p=' + p.id, image: p.image, category: show.title });
      a.onclick = (e) => {
        const b = e.target.closest('[data-heart],[data-del],[data-ok],[data-vote]'); if (!b) return;
        if ('heart' in b.dataset) { p.hearts++; store('ku_h' + p.id, 1); send(() => rpc('heart_post', { p: p.id }), () => store('ku_h' + p.id, '')); }
        else if ('vote' in b.dataset) {
          const c = +b.dataset.vote, row = votes.find((v) => v.post_id === p.id && v.choice === c);
          if (row) row.n = +row.n + 1; else votes.push({ post_id: p.id, choice: c, n: 1 });
          store('ku_v' + p.id, 1);
          send(() => DB.rest('show_votes', { method: 'POST', prefer: 'return=minimal', body: { post_id: p.id, voter, choice: c } }).catch((x) => { if (!/duplicate/i.test(x.message)) throw x; }), () => store('ku_v' + p.id, ''));
        } else if (b.dataset.ok) {
          replies.find((r) => r.id === b.dataset.ok).approved = true;
          send(() => DB.rest('show_replies?id=eq.' + b.dataset.ok, { method: 'PATCH', auth: true, prefer: 'return=minimal', body: { approved: true } }));
        } else {
          if (!confirm('Delete this post?')) return;
          posts = posts.filter((x) => x !== p);
          send(() => DB.rest('show_posts?id=eq.' + p.id, { method: 'DELETE', auth: true, prefer: 'return=minimal' }));
        }
      };
      a.querySelector('form').onsubmit = (e) => {
        e.preventDefault();
        const r = { post_id: p.id, name: e.target.elements.n.value.trim(), msg: e.target.elements.t.value.trim() };
        const temp = { ...r, approved: false };
        own.push(temp); e.target.elements.t.value = '';
        send(() => DB.rest('show_replies', { method: 'POST', prefer: 'return=minimal', body: r }), () => { own = own.filter((x) => x !== temp); });
      };
      feed.appendChild(a);
    });
    feed.querySelectorAll('input[data-k]').forEach((i) => { i.value = drafts[i.dataset.k] || ''; if (i.dataset.k === focus) i.focus(); });
  }

  /* show the change at once, then save it; undo if the server refuses */
  async function send(task, undo) {
    seq++; busy++; render();
    let failed = false;
    try { await task(); } catch (x) { failed = true; if (undo) undo(); }
    busy--;
    if (failed) { shown = ''; alert('That did not save. Please try again.'); load(); }
  }

  async function load() {
    const at = seq;
    try {
      const p = await DB.rest('show_posts?show_slug=eq.' + id + '&select=*&order=created_at.desc&limit=30');
      const ids = p.map((x) => x.id).join(',');
      const r = ids ? await DB.rest('show_replies?post_id=in.(' + ids + ')&select=*&order=created_at.asc', { auth: staff }) : [];
      const v = await rpc('poll_counts', { s: id });
      if (at !== seq || busy) return;   /* something changed while loading: the next round catches up */
      posts = p; replies = r; votes = v; render();
    } catch (e) { if (!shown) $('feed').textContent = 'Posts could not load. Trying again…'; }
  }
  setInterval(() => { if (!document.hidden) load(); }, 5000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });

  if (staff) {
    $('compose').innerHTML = `<form><textarea name="body" rows="3" maxlength="1000" placeholder="Post to your listeners" required></textarea>
<select name="kind"><option value="update">Update</option><option value="question">Question for listeners</option><option value="poll">Poll</option></select>
<input name="options" placeholder="Poll choices, separated by commas (2 to 4)">
<label>Photo <input type="file" name="photo" accept="image/*"></label><input name="link" type="url" placeholder="Link, e.g. YouTube or TikTok (https://)">
<button class="primary">Publish</button></form>`;
    $('compose').firstChild.onsubmit = async (e) => {
      e.preventDefault(); const f = e.target, btn = f.querySelector('button');
      const kind = f.kind.value, options = kind === 'poll' ? f.options.value.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 4) : [];
      if (kind === 'poll' && options.length < 2) return alert('Add at least two choices.');
      btn.disabled = true; btn.textContent = 'Publishing…';
      try {
        const file = f.photo.files[0], image = file ? await DB.uploadImage(file, 'posts') : '';
        const made = await DB.rest('show_posts', { method: 'POST', auth: true, prefer: 'return=representation', body: { show_slug: id, kind, options, image, body: f.body.value.trim(), link: f.link.value.trim(), author: await DB.myName() } });
        f.reset(); seq++; posts.unshift(made[0]); render();
      } catch (x) { alert(x.message); }
      btn.disabled = false; btn.textContent = 'Publish';
    };
  }
  load();
})();
