/**
 * POST /api/subscribe
 *
 * Takes an email address from the footer form on the homepage and emails a
 * notification to NOTIFY_TO so the address can be added to the mailing list
 * by hand. Nothing is stored on the server.
 *
 * Cloudflare Pages environment variables:
 *   RESEND_API_KEY  (secret)  API key from resend.com
 *   NOTIFY_TO       (plain)   where notifications go, e.g. luka@ypt.bio
 *   NOTIFY_FROM     (plain)   a sender on a domain verified in Resend,
 *                             e.g. website@yellowpigment.com
 */

const MAX_LEN = 254;

export async function onRequestPost(context) {
  const { request, env } = context;

  let email = "";
  let trap = "";
  try {
    const form = await request.formData();
    email = String(form.get("email") || "").trim();
    trap = String(form.get("company") || "").trim();
  } catch {
    return json({ ok: false, error: "Could not read that." }, 400);
  }

  /* Hidden field. A person never fills it, a bot usually does. Answer as if
     everything went fine so the bot learns nothing. */
  if (trap) return json({ ok: true });

  if (!valid(email)) {
    return json({ ok: false, error: "Please check that address." }, 400);
  }

  const to = env.NOTIFY_TO;
  const from = env.NOTIFY_FROM;
  const key = env.RESEND_API_KEY;

  if (!to || !from || !key) {
    console.error("subscribe: missing RESEND_API_KEY, NOTIFY_TO or NOTIFY_FROM");
    return json(
      {
        ok: false,
        error: "Sign-up is not connected yet. Please email luka@ypt.bio and we will add you.",
      },
      503
    );
  }

  const cf = request.cf || {};
  const when = new Date().toISOString().replace("T", " ").slice(0, 16) + " UTC";
  const where = [cf.city, cf.country].filter(Boolean).join(", ") || "unknown";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `Yellow Pigment <${from}>`,
      to: [to],
      reply_to: email,
      subject: `New sign-up: ${email}`,
      text:
        `${email} asked to be kept up to date.\n\n` +
        `When: ${when}\n` +
        `Where: ${where}\n\n` +
        `Reply to this message to answer them directly.`,
    }),
  });

  if (!res.ok) {
    console.error("subscribe: resend returned", res.status, await res.text());
    return json(
      {
        ok: false,
        error: "That did not go through. Please email luka@ypt.bio instead.",
      },
      502
    );
  }

  return json({ ok: true });
}

/* Anything other than POST. */
export async function onRequest() {
  return json({ ok: false, error: "Method not allowed." }, 405);
}

function valid(email) {
  if (!email || email.length > MAX_LEN) return false;
  if (/[\r\n]/.test(email)) return false;
  return /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email);
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
