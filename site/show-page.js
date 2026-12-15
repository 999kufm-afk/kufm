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

  async function load() {
    try {
      const posts = await DB.rest('show_posts?show_slug=eq.' + id + '&select=*&order=created_at.desc&limit=30');
      const ids = posts.map((p) => p.id).join(',');
      const replies = ids ? await DB.rest('show_replies?post_id=in.(' + ids + ')&select=*&order=created_at.asc', { auth: staff }) : [];
      const votes = await rpc('poll_counts', { s: id });
      $('feed').innerHTML = posts.length ? '' : '<p>No posts yet. The hosts will share updates here.</p>';
      posts.forEach((p) => {
        const a = document.createElement('article');
        const mine = votes.filter((v) => v.post_id === p.id), total = mine.reduce((s, v) => s + +v.n, 0), voted = store('ku_v' + p.id);
        const poll = p.kind === 'poll' ? '<div class="poll row" style="flex-direction:column">' + p.options.map((o, i) => {
          const pc = total ? Math.round(100 * (+(mine.find((v) => v.choice === i) || {}).n || 0) / total) : 0;
          return `<button data-vote="${i}" ${voted ? `disabled style="--w:${pc}%"` : ''}>${esc(o)}${voted ? ' ' + pc + '%' : ''}</button>`;
        }).join('') + '</div>' : '';
        a.innerHTML = `<small>${esc(p.author || 'KU Radio')}, ${new Date(p.created_at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' })}</small>
<p>${esc(p.body).replace(/\n/g, '<br>')}</p>${p.image ? `<img src="${esc(p.image)}" alt="">` : ''}
${p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener">Open link</a>` : ''}${poll}
${replies.filter((r) => r.post_id === p.id).map((r) => `<div class="reply ${r.approved ? '' : 'pending'}"><b>${esc(r.name)}</b> ${esc(r.msg)} ${r.approved ? '' : `<button data-ok="${r.id}">Approve</button>`}</div>`).join('')}
<form class="row"><input name="n" placeholder="Your name" maxlength="40" required><input name="t" placeholder="${p.kind === 'question' ? 'Your answer' : 'Say something'}" maxlength="300" required><button class="primary">Send</button></form>
<div class="row"><button data-heart ${store('ku_h' + p.id) ? 'disabled' : ''}>❤ ${p.hearts}</button>${staff ? '<button data-del>Delete post</button>' : ''}</div><div data-share></div>`;
        KUShare.mount(a.querySelector('[data-share]'), { title: p.body.slice(0, 120), url: url + '?p=' + p.id, image: p.image, category: show.title });
        const fail = () => alert('That did not work. Please try again.');
        a.onclick = async (e) => {
          const b = e.target.closest('[data-heart],[data-del],[data-ok],[data-vote]'); if (!b) return;
          try {
            if ('heart' in b.dataset) { await rpc('heart_post', { p: p.id }); store('ku_h' + p.id, 1); }
            else if ('vote' in b.dataset) { await DB.rest('show_votes', { method: 'POST', prefer: 'return=minimal', body: { post_id: p.id, voter, choice: +b.dataset.vote } }).catch((x) => { if (!/duplicate/i.test(x.message)) throw x; }); store('ku_v' + p.id, 1); }
            else if (b.dataset.ok) await DB.rest('show_replies?id=eq.' + b.dataset.ok, { method: 'PATCH', auth: true, prefer: 'return=minimal', body: { approved: true } });
            else { if (!confirm('Delete this post?')) return; await DB.rest('show_posts?id=eq.' + p.id, { method: 'DELETE', auth: true, prefer: 'return=minimal' }); }
            load();
          } catch (x) { fail(); }
        };
        a.querySelector('form').onsubmit = async (e) => {
          e.preventDefault(); const f = e.target;
          try { await DB.rest('show_replies', { method: 'POST', prefer: 'return=minimal', body: { post_id: p.id, name: f.n.value.trim(), msg: f.t.value.trim() } }); f.innerHTML = '<small>Sent. It appears once the studio approves it.</small>'; }
          catch (x) { fail(); }
        };
        $('feed').appendChild(a);
      });
    } catch (e) { $('feed').textContent = 'Posts could not load. Refresh to try again.'; }
  }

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
      btn.disabled = true;
      try {
        const file = f.photo.files[0], image = file ? await DB.uploadImage(file, 'posts') : '';
        await DB.rest('show_posts', { method: 'POST', auth: true, prefer: 'return=minimal', body: { show_slug: id, kind, options, image, body: f.body.value.trim(), link: f.link.value.trim(), author: await DB.myName() } });
        f.reset(); load();
      } catch (x) { alert(x.message); }
      btn.disabled = false;
    };
  }
  load();
})();
