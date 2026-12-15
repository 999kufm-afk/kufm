// Serves every story as its own full page at /story/<id>/ (no # in the link).
// The page carries Open Graph tags, so WhatsApp, Facebook, X and Telegram show the
// story title, a short description and the story photo when the link is shared.
// Story data comes from Supabase. The URL and anon key are read from the Netlify
// environment (SUPABASE_URL, SUPABASE_ANON_KEY) or, if not set, from site/config.js.
export const config = { path: "/story/*" };

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function supabaseCfg(origin) {
  let url = "", key = "";
  try { url = Netlify.env.get("SUPABASE_URL") || ""; key = Netlify.env.get("SUPABASE_ANON_KEY") || ""; } catch (e) {}
  if (!url || !key) {
    try {
      const txt = await (await fetch(origin + "/config.js", { headers: { "cache-control": "no-cache" } })).text();
      url = url || (txt.match(/SUPABASE_URL\s*:\s*"([^"]+)"/) || [])[1] || "";
      key = key || (txt.match(/SUPABASE_ANON_KEY\s*:\s*"([^"]+)"/) || [])[1] || "";
    } catch (e) {}
  }
  return { url: url.replace(/\/+$/, ""), key };
}

// Link shape: /story/<title-words>/  (the readable name is saved with the story as its "slug")
const storyPath = (s) => "/story/" + encodeURIComponent(s.slug || s.id) + "/";

const fmtDate = (d) => { try { return new Date(d).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" }); } catch (e) { return ""; } };

export default async (request) => {
  const url = new URL(request.url);
  const origin = url.origin;
  let seg = "";
  try { seg = decodeURIComponent(url.pathname.split("/")[2] || ""); } catch (e) {}
  if (!/^[\w-]{1,200}$/.test(seg)) return Response.redirect(origin + "/", 302);
  const tail = seg.split("-").pop();  // old links ended with the story id

  let story = null, more = [];
  try {
    const { url: sb, key } = await supabaseCfg(origin);
    if (sb && key) {
      const h = { apikey: key, Authorization: "Bearer " + key };
      const r1 = await fetch(`${sb}/rest/v1/stories?or=(slug.eq.${seg},id.eq.${seg},id.eq.${tail})&select=id,slug,title,category,author,image,body,date&limit=5`, { headers: h });
      if (r1.ok) { const rows = await r1.json(); story = rows.find((x) => x.slug === seg) || rows.find((x) => x.id === seg) || rows.find((x) => x.id === tail) || null; }
      if (story) {
        const r2 = await fetch(`${sb}/rest/v1/stories?id=neq.${encodeURIComponent(story.id)}&select=id,slug,title,category,date&order=date.desc&limit=4`, { headers: h });
        if (r2.ok) more = await r2.json();
      }
    } else {
      const r = await fetch(origin + "/site-data.json", { headers: { "cache-control": "no-cache" } });
      if (r.ok) { const d = await r.json(); const all = d.stories || []; story = all.find((x) => x.slug === seg || x.id === seg || x.id === tail) || null; more = all.filter((x) => story && x.id !== story.id).slice(0, 4); }
    }
  } catch (e) {}

  if (!story) return Response.redirect(origin + "/", 302);

  // old links (/story/<id>/ or title-id) go to the clean link
  const want = storyPath(story);
  let have = ""; try { have = decodeURIComponent(url.pathname); } catch (e) {}
  if (have !== want) return Response.redirect(origin + want, 301);

  const siteName = "KU Radio 99.9 FM";
  const title = story.title + " | " + siteName;
  const desc = String(story.body || "").replace(/\s+/g, " ").trim().slice(0, 200) || "The Sound of Campus";
  let image = origin + "/og-default.png";
  const img = String(story.image || "").trim();
  if (/^https:\/\//i.test(img)) image = img;
  else if (/^\/[^/]/.test(img)) image = origin + img;
  const hasPhoto = /^https:\/\//i.test(img);
  const canonical = origin + want;

  const paras = String(story.body || "").trim().split(/\n\s*\n/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("");
  const moreHtml = more.length
    ? `<h2 class="mh">More stories</h2><div class="more">${more.map((m) => `<a href="${storyPath(m)}"><span class="pill">${esc(m.category || "News")}</span><b>${esc(m.title)}</b><small>${esc(fmtDate(m.date))}</small></a>`).join("")}</div>`
    : "";

  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
<link rel="icon" type="image/png" href="/logo.png">
<meta property="og:type" content="article">
<meta property="og:site_name" content="${siteName}">
<meta property="og:title" content="${esc(story.title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(story.title)}">
<meta name="twitter:description" content="${esc(desc)}">
<meta name="twitter:image" content="${esc(image)}">
<style>
:root{--bg:#fff;--panel:#f5f6fb;--text:#14172a;--muted:#5d6580;--accent:#f2b705;--accent2:#c98a00;--line:#e1e4ee}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.7}
a{color:inherit;text-decoration:none}
header{position:sticky;top:0;background:rgba(255,255,255,.94);backdrop-filter:blur(10px);border-bottom:1px solid var(--line);z-index:5}
.nav{max-width:860px;margin:0 auto;padding:10px 20px;display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;line-height:1.15}
.brand img{width:48px;height:48px;border-radius:50%}
.brand small{display:block;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent2);font-weight:600}
.btn{display:inline-block;padding:9px 18px;border-radius:999px;font-weight:700;font-size:14px;border:1px solid var(--line);background:#fff;color:var(--text);cursor:pointer;font-family:inherit}
.btn.primary{background:var(--accent);border-color:var(--accent)}
article{max-width:760px;margin:0 auto;padding:32px 20px 24px}
.pill{display:inline-block;padding:3px 12px;border-radius:999px;background:rgba(242,183,5,.22);color:#8a5a00;font-weight:700;font-size:12px}
h1{font-size:clamp(28px,5vw,44px);line-height:1.15;margin:14px 0 10px;font-weight:900}
.meta{color:var(--muted);font-size:14px;margin-bottom:22px}
.photo{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:16px;margin-bottom:24px;background:var(--panel)}
.body p{font-size:18px;margin-bottom:1.1em}
.reading{background:rgba(242,183,5,.2);border-radius:8px;box-shadow:0 0 0 6px rgba(242,183,5,.2)}
.listen{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;padding:14px 16px;margin:0 0 24px;border:1px solid var(--line);border-radius:14px;background:var(--panel)}
.listen label{display:flex;align-items:center;gap:6px;font-size:13px;color:var(--muted)}
.listen select{font:inherit;font-size:14px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--text)}
.listen .hint{flex-basis:100%}
.actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:28px 0;padding-top:20px;border-top:1px solid var(--line)}
.hint{color:var(--muted);font-size:13px}
.mh{font-size:20px;margin:34px 0 12px}
.more{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.more a{display:flex;flex-direction:column;gap:6px;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--panel)}
.more a:hover{border-color:var(--accent)}
.more small{color:var(--muted)}
@media(max-width:520px){.brand small{display:none}.brand img{width:40px;height:40px}.btn{padding:8px 12px}.nav{padding:8px 12px}}
footer{text-align:center;color:var(--muted);font-size:13px;padding:30px 20px 50px}
</style>
</head><body>
<header><div class="nav">
  <a class="btn" id="topBack" href="/#stories" aria-label="Back to stories">&larr; Back</a>
  <a class="brand" href="/"><img src="/logo.png" alt="KU Radio 99.9 FM"><span>KU Radio<small>99.9 FM</small></span></a>
  <a class="btn primary" href="/">&#9654; Listen live</a>
</div></header>
<article>
  <span class="pill">${esc(story.category || "News")}</span>
  <h1>${esc(story.title)}</h1>
  <div class="meta">${esc(story.author || "KU Radio")} &middot; ${esc(fmtDate(story.date))}</div>
  <div class="listen" id="listen">
    <button class="btn primary" id="lPlay" type="button">&#9654; Listen to this story</button>
    <button class="btn" id="lStop" type="button" hidden>&#9632; Stop</button>
    <label>Read in <select id="lLang"><option value="en">English</option><option value="sw">Kiswahili (translated)</option></select></label>
    <label>Speed <select id="lRate"><option value="0.85">Slow</option><option value="1" selected>Normal</option><option value="1.2">Fast</option></select></label>
    <label>Translate page <select id="lTr"><option value="">Choose language</option><option value="sw">Kiswahili</option><option value="fr">Fran&ccedil;ais</option><option value="ar">&#1593;&#1585;&#1576;&#1610;</option><option value="so">Soomaali</option><option value="es">Espa&ntilde;ol</option></select></label>
    <span class="hint" id="lNote"></span>
  </div>
  ${hasPhoto ? `<img class="photo" src="${esc(img)}" alt="">` : ""}
  <div class="body">${paras}</div>
  <div class="actions">
    <button class="btn primary" id="share" type="button">Share this story</button>
    <a class="btn" href="/">&larr; All stories</a>
    <span class="hint" id="note"></span>
  </div>
  ${moreHtml}
</article>
<footer>&copy; KU Radio 99.9 FM &middot; Kenyatta University</footer>
<script>
document.getElementById("topBack").onclick=function(e){ try{ if(document.referrer && new URL(document.referrer).origin===location.origin && history.length>1){ e.preventDefault(); history.back(); } }catch(x){} };
document.getElementById("share").onclick=async function(){
  var u=location.href.split("#")[0], t=${JSON.stringify(story.title).replace(/</g, "\\u003c")};
  if(navigator.share){ try{ await navigator.share({title:t,text:t+" | KU Radio 99.9 FM",url:u}); return; }catch(e){ if(e&&e.name==="AbortError") return; } }
  try{ await navigator.clipboard.writeText(u); document.getElementById("note").textContent="Link copied"; }catch(e){ window.prompt("Copy this link:",u); }
};
</script>
<script src="/listen.js" defer></script>
</body></html>`;

  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" },
  });
};
