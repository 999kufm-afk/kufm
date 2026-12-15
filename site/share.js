/* KU Radio share links: Facebook, X, WhatsApp, copy link and a downloadable story image.
   Used by the story popup on the home page and by the full story page (/story/...).
   Usage: KUShare.mount(element, { title, url, image, category }) */
(function () {
  var CSS = '.kush{display:flex;flex-wrap:wrap;gap:8px;align-items:center}'
    + '.kush .kl{font-weight:700;font-size:13px;color:var(--muted,#5d6580);margin-right:2px}'
    + '.kush a,.kush button{display:inline-flex;align-items:center;gap:7px;padding:8px 14px;border-radius:999px;border:1px solid var(--line,#e1e4ee);background:var(--bg,#fff);color:var(--text,#14172a);font:700 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;cursor:pointer;text-decoration:none}'
    + '.kush a:hover,.kush button:hover{border-color:var(--accent,#f2b705)}'
    + '.kush svg{width:16px;height:16px;flex:none;fill:currentColor}'
    + '.kush .fb{color:#1877f2}.kush .tw{color:#111}.kush .wa{color:#1da851}'
    + '.kush .kn{font-size:13px;color:var(--muted,#5d6580)}';

  var ICON = {
    fb: '<svg viewBox="0 0 24 24"><path d="M13.5 22v-8.2h2.8l.5-3.3h-3.3V8.4c0-.9.4-1.7 1.8-1.7h1.6V3.8c-.3 0-1.3-.2-2.4-.2-2.5 0-4.1 1.500-4.1 4.200v2.700H7.600v3.300h2.800V22h3.100z"/></svg>',
    tw: '<svg viewBox="0 0 24 24"><path d="M17.800 3h3.100l-6.800 7.700L22 21h-6.200l-4.900-6.300L5.300 21H2.200l7.300-8.300L2 3h6.400l4.400 5.800L17.800 3zm-1.100 16.200h1.700L7.400 4.700H5.600l11.100 14.500z"/></svg>',
    wa: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.600 15.100L2 22l5-1.300A10 10 0 1 0 12 2zm0 18.200c-1.500 0-3-.4-4.200-1.200l-.3-.2-3 .8.8-2.900-.2-.3A8.200 8.200 0 1 1 12 20.200zm4.500-6.100c-.2-.1-1.500-.7-1.700-.8-.2-.1-.4-.1-.6.100-.2.200-.6.800-.8 1-.1.200-.3.200-.5.100-.7-.3-1.500-.7-2.200-1.300-.6-.5-1-1.200-1.200-1.400-.1-.2 0-.4.100-.5l.4-.4.200-.4c.1-.1 0-.3 0-.4l-.8-1.900c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.100-.7.300-.2.300-.9.900-.9 2.200s.9 2.500 1.100 2.700c.1.200 1.800 2.800 4.400 3.900 1.600.7 2.300.7 3.100.6.500-.1 1.500-.6 1.700-1.200.2-.6.2-1.100.2-1.200-.1-.1-.2-.2-.5-.3z"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path d="M10.600 13.400a1 1 0 0 1 0-1.400l3-3a3 3 0 0 1 4.200 4.200l-2 2a1 1 0 1 1-1.400-1.400l2-2a1 1 0 0 0-1.400-1.400l-3 3a1 1 0 0 1-1.400 0zm2.800-2.800a1 1 0 0 1 0 1.400l-3 3a3 3 0 0 1-4.200-4.200l2-2a1 1 0 1 1 1.400 1.400l-2 2a1 1 0 0 0 1.400 1.400l3-3a1 1 0 0 1 1.400 0z"/></svg>',
    img: '<svg viewBox="0 0 24 24"><path d="M19 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 16H5v-3.500l3.500-3.500 2.500 2.500 4-5 4 5.100V19zM8.500 9a1.500 1.500 0 1 1 0-3 1.500 1.500 0 0 1 0 3z"/></svg>'
  };

  function addCss() {
    if (document.getElementById('kush-css')) return;
    var s = document.createElement('style'); s.id = 'kush-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---- story image (1080 x 1350 card made in the browser) ---- */
  function loadImg(src, cors) {
    return new Promise(function (res) {
      if (!src) return res(null);
      var i = new Image(); if (cors) i.crossOrigin = 'anonymous';
      i.onload = function () { res(i); }; i.onerror = function () { res(null); };
      i.src = src;
    });
  }
  function wrap(ctx, text, maxW, maxLines) {
    var words = String(text).split(/\s+/), lines = [], cur = '';
    for (var k = 0; k < words.length; k++) {
      var t = cur ? cur + ' ' + words[k] : words[k];
      if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = words[k]; } else cur = t;
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length && ctx.measureText(last + '...').width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last.replace(/[\s,.;:]+$/, '') + '...';
    }
    return lines;
  }
  async function makeCard(o) {
    var W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    var x = c.getContext('2d');
    var photo = await loadImg(o.image, true), logo = await loadImg('/logo.png', false);
    var g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#f2b705'); g.addColorStop(1, '#c98a00');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    /* photo area (top 55%) */
    var PH = 740;
    if (photo) {
      var k = Math.max(W / photo.width, PH / photo.height), w = photo.width * k, h = photo.height * k;
      x.save(); x.beginPath(); x.rect(0, 0, W, PH); x.clip(); x.drawImage(photo, (W - w) / 2, (PH - h) / 2, w, h); x.restore();
    } else if (logo) {
      x.globalAlpha = 0.9; x.drawImage(logo, W / 2 - 170, PH / 2 - 170, 340, 340); x.globalAlpha = 1;
    }
    /* text panel */
    x.fillStyle = '#14172a'; x.fillRect(0, PH, W, H - PH);
    x.fillStyle = '#f2b705'; x.fillRect(0, PH, W, 10);
    var cat = String(o.category || 'News').toUpperCase();
    x.font = '800 30px system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
    var cw = x.measureText(cat).width + 44;
    x.fillStyle = '#f2b705'; x.beginPath(); if (x.roundRect) x.roundRect(60, PH + 44, cw, 52, 26); else x.rect(60, PH + 44, cw, 52); x.fill();
    x.fillStyle = '#14172a'; x.textBaseline = 'middle'; x.fillText(cat, 82, PH + 71);
    x.fillStyle = '#ffffff'; x.textBaseline = 'alphabetic';
    var size = 60, lines;
    for (; size >= 40; size -= 4) { x.font = '800 ' + size + 'px system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif'; lines = wrap(x, o.title, W - 120, 5); if (lines.length <= 4 || size === 40) break; }
    var y = PH + 160; lines.forEach(function (ln) { x.fillText(ln, 60, y); y += size * 1.22; });
    /* footer */
    if (logo) x.drawImage(logo, 60, H - 130, 76, 76);
    x.fillStyle = '#ffffff'; x.font = '800 32px system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif'; x.fillText('KU Radio 99.9 FM', logo ? 152 : 60, H - 90);
    x.fillStyle = '#c9cde0'; x.font = '600 26px system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
    var host = ''; try { host = new URL(o.url).host; } catch (e) {}
    x.fillText(host ? 'Read more at ' + host : 'The Sound of Campus', logo ? 152 : 60, H - 54);
    return new Promise(function (res) { c.toBlob(function (b) { res(b); }, 'image/png'); });
  }

  /* ---- the buttons ---- */
  function mount(el, o) {
    if (!el) return;
    addCss();
    var url = o.url, title = o.title, enc = encodeURIComponent;
    var fb = 'https://www.facebook.com/sharer/sharer.php?u=' + enc(url);
    var tw = 'https://twitter.com/intent/tweet?text=' + enc(title) + '&url=' + enc(url);
    var wa = 'https://wa.me/?text=' + enc(title + ' | KU Radio 99.9 FM ' + url);
    el.innerHTML = '<div class="kush"><span class="kl">Share</span>'
      + '<a class="fb" href="' + esc(fb) + '" target="_blank" rel="noopener noreferrer">' + ICON.fb + 'Facebook</a>'
      + '<a class="tw" href="' + esc(tw) + '" target="_blank" rel="noopener noreferrer">' + ICON.tw + 'X</a>'
      + '<a class="wa" href="' + esc(wa) + '" target="_blank" rel="noopener noreferrer">' + ICON.wa + 'WhatsApp</a>'
      + '<button type="button" data-k="copy">' + ICON.link + 'Copy link</button>'
      + '<button type="button" data-k="img">' + ICON.img + 'Story image</button>'
      + '<span class="kn" role="status"></span></div>';
    var note = el.querySelector('.kn'), flash = function (t) { note.textContent = t; clearTimeout(flash.t); flash.t = setTimeout(function () { note.textContent = ''; }, 4000); };

    el.querySelector('[data-k="copy"]').onclick = async function () {
      try { await navigator.clipboard.writeText(url); flash('Link copied'); }
      catch (e) { window.prompt('Copy this link:', url); }
    };
    el.querySelector('[data-k="img"]').onclick = async function () {
      flash('Making image...');
      try {
        var blob = await makeCard(o);
        if (!blob) throw new Error('no image');
        var name = (String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'story') + '.png';
        var file = null; try { file = new File([blob], name, { type: 'image/png' }); } catch (e) {}
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file], title: title, text: title + ' ' + url }); flash(''); return; }
          catch (e) { if (e && e.name === 'AbortError') { flash(''); return; } }
        }
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
        flash('Image saved. Post it with the link.');
      } catch (e) { flash('Could not make the image.'); }
    };
  }
  window.KUShare = { mount: mount };
})();
