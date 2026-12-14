/**
 * Server-side access gate for /investors/*
 *
 * Nothing under /investors/ is served unless the request carries a valid,
 * signed session cookie. The access code never reaches the browser and the
 * deck HTML is never sent to an unauthenticated visitor.
 *
 * Required Cloudflare Pages environment variables (set as secrets, not in git):
 *   DECK_ACCESS_CODE  the code you give investors
 *   DECK_SECRET       a long random string used to sign the session cookie
 *
 * If either is missing the gate fails closed.
 */

const COOKIE = "ypt_deck";
const SESSION_HOURS = 12;

const enc = new TextEncoder();

async function sign(message, secret) {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/* Compares two strings in time that does not depend on where they differ. */
function safeEqual(a, b) {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

async function makeToken(secret) {
  const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
  return `${exp}.${await sign(String(exp), secret)}`;
}

async function tokenValid(token, secret) {
  if (!token || token.indexOf(".") === -1) return false;
  const [exp, sig] = token.split(".");
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return safeEqual(sig, await sign(exp, secret));
}

function readCookie(request, name) {
  const header = request.headers.get("Cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const code = env.DECK_ACCESS_CODE;
  const secret = env.DECK_SECRET;

  /* Misconfiguration must never open the deck. */
  if (!code || !secret) {
    return html(page({ error: "This page is not available right now." }), 503);
  }

  /* Sign out. */
  const url = new URL(request.url);
  if (url.searchParams.has("signout")) {
    const res = Response.redirect(url.origin + "/investors/", 302);
    const out = new Response(res.body, res);
    out.headers.append("Set-Cookie", `${COOKIE}=; Path=/investors; Max-Age=0; HttpOnly; Secure; SameSite=Lax`);
    return out;
  }

  /* Code submitted. */
  if (request.method === "POST") {
    const form = await request.formData();
    const given = String(form.get("code") || "").trim();

    if (!safeEqual(given, code)) {
      /* Small delay blunts automated guessing. */
      await new Promise((r) => setTimeout(r, 700));
      return html(page({ error: "That code is not valid." }), 401);
    }

    const token = await makeToken(secret);
    return new Response(null, {
      status: 303,
      headers: {
        Location: "/investors/",
        "Set-Cookie": `${COOKIE}=${token}; Path=/investors; Max-Age=${SESSION_HOURS * 3600}; HttpOnly; Secure; SameSite=Lax`,
        "Cache-Control": "no-store",
      },
    });
  }

  /* Already signed in: serve the deck. */
  if (await tokenValid(readCookie(request, COOKIE), secret)) {
    const res = await next();
    const out = new Response(res.body, res);
    out.headers.set("Cache-Control", "no-store, private");
    out.headers.set("X-Robots-Tag", "noindex, nofollow");
    return out;
  }

  return html(page({}), 401);
}

function html(body, status) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function page({ error }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Investor deck | Yellow Pigment Therapeutics</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&family=Inter:wght@400;500&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;
  background:#0E0D0B;color:#F3EFE6;font-family:Inter,system-ui,sans-serif;padding:32px}
.box{width:100%;max-width:420px;text-align:center}
.mark{display:flex;align-items:center;justify-content:center;gap:14px;margin-bottom:40px}
.name{font-family:Archivo,sans-serif;font-stretch:85%;font-weight:800;font-size:19px;
  letter-spacing:.08em;text-transform:uppercase;line-height:1.1;text-align:left}
.sub{display:block;font-size:10px;letter-spacing:.27em;color:#C49B1E}
h1{font-family:Archivo,sans-serif;font-stretch:75%;font-weight:800;text-transform:uppercase;
  font-size:44px;line-height:.9;letter-spacing:-.01em;margin:0 0 16px}
p.note{margin:0 0 32px;font-size:14px;line-height:1.5;color:#A39E92}
label{display:block;text-align:left;font-size:11px;letter-spacing:.08em;text-transform:uppercase;
  color:#A39E92;margin-bottom:8px}
input{width:100%;height:52px;padding:0 16px;background:transparent;border:1px solid #4A463E;
  color:#F3EFE6;font-size:16px;font-family:Inter,sans-serif;border-radius:0}
input:focus{outline:none;border-color:#E8B230}
button{width:100%;height:52px;margin-top:12px;background:#E8B230;color:#0E0D0B;border:0;
  font-family:Inter,sans-serif;font-size:13px;font-weight:600;letter-spacing:.08em;
  text-transform:uppercase;cursor:pointer}
button:hover{background:#F5CE6A}
.err{margin-top:16px;font-size:13px;color:#E8766B;min-height:18px}
.foot{margin-top:40px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:#4A463E}
.foot a{color:#4A463E}
</style>
</head>
<body>
<div class="box">
  <div class="mark">
    <svg aria-hidden="true" width="50" height="40" viewBox="0 0 56 44" fill="none">
      <polygon points="12,22 6.3,12.5 17.7,12.5" fill="#2D6A4F"/>
      <polygon points="12,22 17.7,12.5 23.0,22.0" fill="#2D6A4F" opacity="0.72"/>
      <polygon points="12,22 23.0,22.0 17.7,31.5" fill="#2D6A4F" opacity="0.45"/>
      <polygon points="12,22 17.7,31.5 6.3,31.5" fill="#2D6A4F" opacity="0.28"/>
      <polygon points="12,22 6.3,31.5 1.0,22.0" fill="#2D6A4F" opacity="0.18"/>
      <polygon points="12,22 1.0,22.0 6.3,12.5" fill="#2D6A4F" opacity="0.55"/>
      <polygon points="44,22 38.3,12.5 49.7,12.5" fill="#C49B1E"/>
      <polygon points="44,22 49.7,12.5 55.0,22.0" fill="#C49B1E" opacity="0.72"/>
      <polygon points="44,22 55.0,22.0 49.7,31.5" fill="#C49B1E" opacity="0.45"/>
      <polygon points="44,22 49.7,31.5 38.3,31.5" fill="#C49B1E" opacity="0.28"/>
      <polygon points="44,22 38.3,31.5 33.0,22.0" fill="#C49B1E" opacity="0.18"/>
      <polygon points="44,22 33.0,22.0 38.3,12.5" fill="#C49B1E" opacity="0.55"/>
    </svg>
    <span class="name">Yellow Pigment<span class="sub">Therapeutics</span></span>
  </div>

  <h1>Investor deck</h1>
  <p class="note">This document is confidential. Access is restricted to authorised recipients.</p>

  <form method="POST" action="/investors/">
    <label for="code">Access code</label>
    <input id="code" name="code" type="password" autocomplete="off" spellcheck="false" autofocus>
    <button type="submit">Open the deck</button>
  </form>

  <div class="err">${error ? escapeHtml(error) : ""}</div>
  <div class="foot"><a href="/">yellowpigment.com</a> &middot; Confidential &middot; 2026</div>
</div>
</body>
</html>`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}
