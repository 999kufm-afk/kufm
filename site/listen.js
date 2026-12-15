/* "Listen to this story": reads the story aloud with the device's own voices.
   Kiswahili option translates each sentence first (Google Translate web endpoint), then reads it.
   If translating fails, it tells the reader and reads the original text instead. */
(function () {
  var box = document.getElementById('listen');
  if (!box) return;
  var synth = window.speechSynthesis;
  var playBtn = document.getElementById('lPlay'), stopBtn = document.getElementById('lStop');
  var langSel = document.getElementById('lLang'), rateSel = document.getElementById('lRate'), trSel = document.getElementById('lTr');
  var note = document.getElementById('lNote');
  var say = function (t) { note.textContent = t || ''; };

  /* translate the page with Google Translate (opens a translated copy of this page) */
  if (trSel) trSel.onchange = function () {
    if (!trSel.value) return;
    window.open('https://translate.google.com/translate?sl=auto&tl=' + encodeURIComponent(trSel.value) + '&u=' + encodeURIComponent(location.href.split('#')[0]), '_blank', 'noopener');
    trSel.value = '';
  };

  window.kuListenStop = function () {};
  if (!synth || !window.SpeechSynthesisUtterance) {
    playBtn.hidden = true; langSel.parentNode.hidden = true; rateSel.parentNode.hidden = true;
    say('Reading aloud is not supported in this browser. Try Chrome, Edge or Safari.');
    return;
  }

  var voices = [], chunks = [], idx = 0, state = 'idle', run = 0, marked = null, cache = {};
  function loadVoices() { voices = synth.getVoices() || []; }
  loadVoices();
  if (synth.onvoiceschanged !== undefined) synth.onvoiceschanged = loadVoices;

  function pick(lang) {
    var m = voices.filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf(lang) === 0; });
    if (!m.length) return null;
    var pref = m.filter(function (v) { return /-ke|-ug|-tz|-gb/i.test(v.lang); })[0];
    return pref || m[0];
  }

  function wrap(text, max) {
    var out = [];
    while (text.length > max) {
      var cut = text.lastIndexOf(' ', max); if (cut < 40) cut = max;
      out.push(text.slice(0, cut)); text = text.slice(cut);
    }
    if (text.trim()) out.push(text);
    return out;
  }
  function build() {
    chunks = [];
    var modal = document.getElementById('storyModal');
    var els = modal
      ? [document.getElementById('sTitle'), document.getElementById('sMeta')].concat([].slice.call(modal.querySelectorAll('#sBody p')))
      : [document.querySelector('article h1'), document.querySelector('.meta')].concat([].slice.call(document.querySelectorAll('.body p')));
    els.forEach(function (el) {
      if (!el) return;
      var t = (el.innerText || '').split(String.fromCharCode(10)).join(' ');
      while (t.indexOf('  ') > -1) t = t.split('  ').join(' ');
      t = t.trim(); if (!t) return;
      var parts = t.match(/[^.!?]+[.!?]*/g) || [t], cur = '';
      parts.forEach(function (s) {
        if (cur && (cur + s).length > 200) { wrap(cur.trim(), 220).forEach(function (w) { chunks.push({ t: w, el: el }); }); cur = s; }
        else cur += s;
      });
      if (cur.trim()) wrap(cur.trim(), 220).forEach(function (w) { chunks.push({ t: w, el: el }); });
    });
  }
  function mark(el) {
    if (marked && marked !== el) marked.classList.remove('reading');
    marked = el; if (el) el.classList.add('reading');
  }
  function translate(text, lang) {
    var k = lang + '|' + text;
    if (cache[k]) return Promise.resolve(cache[k]);
    return fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=' + lang + '&dt=t&q=' + encodeURIComponent(text))
      .then(function (r) { if (!r.ok) throw new Error('translate ' + r.status); return r.json(); })
      .then(function (j) { var out = (j[0] || []).map(function (x) { return x[0]; }).join(''); if (!out) throw new Error('empty'); cache[k] = out; return out; });
  }
  function ui() {
    playBtn.textContent = state === 'playing' ? '❚❚ Pause' : state === 'paused' ? '▶ Resume' : '▶ Listen to this story';
    stopBtn.hidden = state === 'idle';
  }
  function speak() {
    if (idx >= chunks.length) { stop(); return; }
    var my = run, c = chunks[idx], lang = langSel.value;
    mark(c.el);
    var prep = lang === 'en' ? Promise.resolve(c.t) : translate(c.t, lang).catch(function () { say('Could not translate right now, reading the original text.'); return c.t; });
    prep.then(function (text) {
      if (my !== run || state !== 'playing') return;
      var u = new SpeechSynthesisUtterance(text), v = pick(lang === 'sw' ? 'sw' : 'en');
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang === 'sw' ? 'sw-KE' : 'en-GB';
      u.rate = parseFloat(rateSel.value) || 1;
      u.onend = function () { if (my === run && state === 'playing') { idx++; speak(); } };
      u.onerror = function (e) { if (e && (e.error === 'interrupted' || e.error === 'canceled')) return; say('Could not read aloud on this device.'); stop(); };
      synth.speak(u);
    });
  }
  function stop() { run++; synth.cancel(); state = 'idle'; idx = 0; mark(null); ui(); }
  function restart() { if (state === 'playing') { run++; synth.cancel(); speak(); } }

  playBtn.onclick = function () {
    if (state === 'idle') {
      build(); if (!chunks.length) return;
      idx = 0; run++; synth.cancel(); state = 'playing'; say(''); ui();
      if (langSel.value === 'sw' && !pick('sw')) say('No Kiswahili voice found on this device, so it may sound English. Add one in your phone’s text-to-speech settings.');
      speak();
    } else if (state === 'playing') { run++; synth.cancel(); state = 'paused'; ui(); }
    else { state = 'playing'; ui(); run++; speak(); }
  };
  stopBtn.onclick = stop;
  langSel.onchange = function () { say(''); if (langSel.value === 'sw' && !pick('sw')) say('No Kiswahili voice found on this device, so it may sound English.'); restart(); };
  rateSel.onchange = restart;
  window.addEventListener('pagehide', function () { synth.cancel(); });
  /* the home page calls this when a story is opened or closed */
  window.kuListenStop = function () { say(''); if (state !== 'idle') stop(); };
})();
