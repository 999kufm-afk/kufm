// /show/<name>/ : one page per show. ?p=<post id> makes the link preview use that post.
export const config = { path: "/show/*" };
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const slug = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export default async (request) => {
  const u = new URL(request.url), o = u.origin, id = u.pathname.split("/")[2] || "";
  let show, post;
  try {
    const cfg = await (await fetch(o + "/config.js")).text();
    const sb = cfg.match(/SUPABASE_URL\s*:\s*"([^"]+)"/)[1].replace(/\/+$/, ""), key = cfg.match(/SUPABASE_ANON_KEY\s*:\s*"([^"]+)"/)[1];
    const get = async (q) => { const r = await fetch(sb + "/rest/v1/" + q, { headers: { apikey: key, Authorization: "Bearer " + key } }); return r.ok ? r.json() : []; };
    let slots = (await get("site_content?key=eq.slots&select=value"))[0]?.value;
    if (!Array.isArray(slots)) slots = (await (await fetch(o + "/site-data.json")).json()).slots;
    show = slots.find((s) => slug(s.title) === id);
    const p = u.searchParams.get("p") || "";
    if (/^[0-9a-f-]{36}$/.test(p)) post = (await get(`show_posts?id=eq.${p}&show_slug=eq.${id}&select=body,image`))[0];
  } catch (e) {}
  if (!show) return Response.redirect(o + "/#schedule", 302);
  const title = show.title + (show.host ? " with " + show.host : "");
  const desc = (post?.body || show.desc || "Live on KU Radio 99.9 FM").slice(0, 200);
  const image = post?.image || o + "/og-default.png";
  const data = JSON.stringify({ id, show }).replace(/</g, "\\u003c");
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} | KU Radio 99.9 FM</title>
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:image" content="${esc(image)}"><meta property="og:url" content="${esc(u.href)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/logo.png"><link rel="stylesheet" href="/show-page.css"></head><body>
<header><a href="/#schedule">Schedule</a><a class="go" href="/">Listen live</a></header>
<section class="hero"><p id="when"></p><h1>${esc(show.title)}</h1><p class="host">${esc(show.host ? "with " + show.host : "")}</p><p>${esc(show.desc || "")}</p><div id="note"></div><div id="share"></div></section>
<script>window.KU_SHOW=${data}</script>
<main><div id="compose"></div><div id="feed">Loading posts…</div></main>
<script src="/config.js"></script><script src="/backend.js"></script><script src="/share.js"></script><script src="/show-page.js"></script>
</body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" } });
};
