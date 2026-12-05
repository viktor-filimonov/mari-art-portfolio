/**
 * With ACCESS_CODE set in the Vercel project, the app and its /api (which spends the GPU quota)
 * open only after the code has been entered once on a device. Without it, everything is open.
 */
export const config = { matcher: "/((?!api/enter$).*)" };

async function digest(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`wardrobe:${text}`));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const page = (wrong) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Wardrobe</title>
<style>
  *{box-sizing:border-box} body{margin:0;min-height:100vh;display:grid;place-items:center;background:#EFEEEC;
  font-family:-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif;color:#1C1C1E}
  form{width:min(360px,88vw);background:#FBFBFA;border-radius:24px;padding:32px 28px;box-shadow:0 10px 30px rgba(28,28,30,.06);display:grid;gap:14px}
  h1{font:500 30px/1 Georgia,"Times New Roman",serif;letter-spacing:.18em;margin:0 0 6px;text-align:center}
  p{margin:0;color:#8C8A86;font-size:14px;text-align:center}
  input{height:48px;border-radius:999px;border:1px solid rgba(28,28,30,.12);background:#F1F0EE;padding:0 18px;font-size:16px;outline:none}
  button{height:48px;border-radius:999px;border:0;background:#1C1C1E;color:#FAFAF9;font-size:15px;font-weight:600}
  .wrong{color:#9A3B3B}
</style></head>
<body><form method="post" action="/api/enter">
  <h1>WARDROBE</h1>
  <p class="${wrong ? "wrong" : ""}">${wrong ? "That code did not work." : "Enter your access code."}</p>
  <input name="code" type="password" autocomplete="current-password" autofocus required>
  <button type="submit">Enter</button>
</form></body></html>`;

export default async function middleware(request) {
  const code = process.env.ACCESS_CODE;
  if (!code) return new Response(null, { headers: { "x-middleware-next": "1" } });
  const cookies = (request.headers.get("cookie") || "").split(/;\s*/);
  if (cookies.includes(`wardrobe_access=${await digest(code)}`)) {
    return new Response(null, { headers: { "x-middleware-next": "1" } });
  }
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/")) return Response.json({ error: "enter the access code first" }, { status: 401 });
  return new Response(page(url.searchParams.has("wrong")), { status: 401, headers: { "content-type": "text/html; charset=utf-8" } });
}
