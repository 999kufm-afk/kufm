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

// Link shape: /story/<title-words>-<id>/  (the id is always the part after the last "-")
const slugify = (t) =>{ let s=String(t||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/(\d),(?=\d)/g,'$1').replace(/['\u2019]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,''); if(s.length>60) s=s.slice(0,60).replace(/-[^-]*$/,''); return s.replace(/-+$/,''); };
const storyPath = (s) => { const sl = slugify(s.title); return "/story/" + (sl ? sl + "-" : "") + encodeURIComponent(s.id) + "/"; };

const fmtDate = (d) => { try { return new Date(d).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" }); } catch (e) { return ""; } };

export default async (request) => {
  const url = new URL(request.url);
  const origin = url.origin;
  let seg = "";
  try { seg = decodeURIComponent(url.pathname.split("/")[2] || ""); } catch (e) {}
  if (!/^[\w-]{1,200}$/.test(seg)) return Response.redirect(origin + "/", 302);
  const id = seg.split("-").pop();

  let story = null, more = [];
  try {
    const { url: sb, key } = await supabaseCfg(origin);
    if (sb && key) {
      const h = { apikey: key, Authorization: "Bearer " + key };
      const [r1, r2] = await Promise.all([
        fetch(`${sb}/rest/v1/stories?id=eq.${encodeURIComponent(id)}&select=id,title,category,author,image,body,date&limit=1`, { headers: h }),
        fetch(`${sb}/rest/v1/stories?id=neq.${encodeURIComponent(id)}&select=id,title,category,date&order=date.desc&limit=4`, { headers: h }),
      ]);
      if (r1.ok) story = (await r1.json())[0] || null;
      if (r2.ok) more = await r2.json();
    } else {
      const r = await fetch(origin + "/site-data.json", { headers: { "cache-control": "no-cache" } });
      if (r.ok) { const d = await r.json(); const all = d.stories || []; story = all.find((x) => x.id === id) || null; more = all.filter((x) => x.id !== id).slice(0, 4); }
    }
  } catch (e) {}

  if (!story) return Response.redirect(origin + "/", 302);

  // old or mistyped links (/story/<id>/) go to the readable link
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
<link rel="icon" href="/og-default.png">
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
.brand img{width:38px;height:38px;border-radius:50%}
.brand small{display:block;font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:var(--accent2);font-weight:600}
.btn{display:inline-block;padding:9px 18px;border-radius:999px;font-weight:700;font-size:14px;border:1px solid var(--line);background:#fff;color:var(--text);cursor:pointer;font-family:inherit}
.btn.primary{background:var(--accent);border-color:var(--accent)}
article{max-width:760px;margin:0 auto;padding:32px 20px 24px}
.pill{display:inline-block;padding:3px 12px;border-radius:999px;background:rgba(242,183,5,.22);color:#8a5a00;font-weight:700;font-size:12px}
h1{font-size:clamp(28px,5vw,44px);line-height:1.15;margin:14px 0 10px;font-weight:900}
.meta{color:var(--muted);font-size:14px;margin-bottom:22px}
.photo{width:100%;aspect-ratio:16/9;object-fit:cover;border-radius:16px;margin-bottom:24px;background:var(--panel)}
.body p{font-size:18px;margin-bottom:1.1em}
.actions{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:28px 0;padding-top:20px;border-top:1px solid var(--line)}
.hint{color:var(--muted);font-size:13px}
.mh{font-size:20px;margin:34px 0 12px}
.more{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px}
.more a{display:flex;flex-direction:column;gap:6px;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--panel)}
.more a:hover{border-color:var(--accent)}
.more small{color:var(--muted)}
footer{text-align:center;color:var(--muted);font-size:13px;padding:30px 20px 50px}
</style>
</head><body>
<header><div class="nav">
  <a class="brand" href="/"><img src="/og-default.png" alt=""><span>KU Radio<small>99.9 FM</small></span></a>
  <a class="btn primary" href="/">&#9654; Listen live</a>
</div></header>
<article>
  <span class="pill">${esc(story.category || "News")}</span>
  <h1>${esc(story.title)}</h1>
  <div class="meta">${esc(story.author || "KU Radio")} &middot; ${esc(fmtDate(story.date))}</div>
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
document.getElementById("share").onclick=async function(){
  var u=location.href.split("#")[0], t=${JSON.stringify(story.title).replace(/</g, "\\u003c")};
  if(navigator.share){ try{ await navigator.share({title:t,text:t+" | KU Radio 99.9 FM",url:u}); return; }catch(e){ if(e&&e.name==="AbortError") return; } }
  try{ await navigator.clipboard.writeText(u); document.getElementById("note").textContent="Link copied"; }catch(e){ window.prompt("Copy this link:",u); }
};
</script>
</body></html>`;

  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" },
  });
};
