/**
 * The way in when ACCESS_CODE is set (see middleware.js): the code from the form, checked here,
 * becomes a cookie for a year.
 */
async function digest(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`wardrobe:${text}`));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function POST(request) {
  const code = process.env.ACCESS_CODE || "";
  const form = await request.formData().catch(() => null);
  const given = String(form?.get("code") || "").trim();
  const back = new URL("/", request.url);
  if (!code || given !== code) {
    back.searchParams.set("wrong", "1");
    return Response.redirect(back, 303);
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: back.pathname,
      "set-cookie": `wardrobe_access=${await digest(code)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`,
    },
  });
}
