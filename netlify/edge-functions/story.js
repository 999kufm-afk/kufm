// Serves /story/<id> with Open Graph tags so WhatsApp, Facebook, X, Telegram etc.
// show the story title, a short description and the story photo.
// People who open the link are sent straight to the story on the main page.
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

export default async (request) => {
  const url = new URL(request.url);
  const origin = url.origin;
  let id = "";
  try { id = decodeURIComponent(url.pathname.split("/")[2] || ""); } catch (e) {}
  if (!/^[\w-]{1,64}$/.test(id)) return Response.redirect(origin + "/", 302);

  let story = null;
  try {
    const { url: sb, key } = await supabaseCfg(origin);
    if (sb && key) {
      const r = await fetch(`${sb}/rest/v1/stories?id=eq.${encodeURIComponent(id)}&select=id,title,body,image&limit=1`, { headers: { apikey: key, Authorization: "Bearer " + key } });
      if (r.ok) story = (await r.json())[0] || null;
    } else {
      const r = await fetch(origin + "/site-data.json", { headers: { "cache-control": "no-cache" } });
      if (r.ok) { const d = await r.json(); story = (d.stories || []).find((x) => x.id === id) || null; }
    }
  } catch (e) {}

  if (!story) return Response.redirect(origin + "/", 302);

  const siteName = "KU Radio 99.9 FM";
  const title = story.title + " | " + siteName;
  const desc = String(story.body || "").replace(/\s+/g, " ").trim().slice(0, 200) || "The Sound of Campus";
  let image = origin + "/og-default.png";
  const img = String(story.image || "").trim();
  if (/^https:\/\//i.test(img)) image = img;
  else if (/^\/[^/]/.test(img)) image = origin + img;

  const canonical = origin + "/story/" + encodeURIComponent(id);
  const target = origin + "/#story=" + encodeURIComponent(id);

  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(canonical)}">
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
<meta http-equiv="refresh" content="0;url=${esc(target)}">
<script>location.replace(${JSON.stringify(target).replace(/</g, "\\u003c")});</script>
</head><body><p>Opening story… <a href="${esc(target)}">Tap here if nothing happens</a>.</p></body></html>`;

  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=0, must-revalidate" },
  });
};
