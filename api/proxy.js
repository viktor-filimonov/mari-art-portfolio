/**
 * The app's /api/* on Vercel: passed on to the wardrobe Space on Hugging Face (matte, studio,
 * try-on, figure, turntable), with the Space's token added here, so the Space stays private and
 * the token never reaches the browser.
 *
 * Environment: HF_TOKEN (a read token that can open the private Space), and optionally
 * HF_SPACE_URL (default https://vfilimonov-wardrobe.hf.space).
 */
const SPACE = (process.env.HF_SPACE_URL || "https://vfilimonov-wardrobe.hf.space").replace(/\/$/, "");
const ROUTES = new Set(["matte", "studio", "tryon", "avatar", "turnaround", "health"]);
const PASSED_BACK = ["content-type", "cache-control", "x-tryon-seconds", "x-tryon-kept", "x-frames"];

async function forward(request) {
  const url = new URL(request.url);
  const path = (url.searchParams.get("path") || "").replace(/^\/+|\/+$/g, "");
  if (!ROUTES.has(path)) return Response.json({ error: "no such route" }, { status: 404 });
  url.searchParams.delete("path");
  const query = url.searchParams.toString();
  const headers = {};
  if (process.env.HF_TOKEN) headers.authorization = `Bearer ${process.env.HF_TOKEN}`;
  const type = request.headers.get("content-type");
  if (type) headers["content-type"] = type;
  let answer;
  try {
    answer = await fetch(`${SPACE}/api/${path}${query ? `?${query}` : ""}`, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
    });
  } catch (error) {
    return Response.json({ error: "the wardrobe server did not answer", detail: String(error).slice(0, 200) }, { status: 502 });
  }
  const back = new Headers();
  for (const name of PASSED_BACK) {
    const value = answer.headers.get(name);
    if (value) back.set(name, value);
  }
  return new Response(answer.body, { status: answer.status, headers: back });
}

export const GET = forward;
export const POST = forward;
