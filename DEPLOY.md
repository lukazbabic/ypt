# Deploying the site and the investor deck

## What is where

```
public/index.html              the public website
public/media/                  hero video and the two illustrations
public/investors/index.html    the investor deck (16 slides)
public/images/                 portraits, logo, og-card
functions/investors/           the access gate (runs on Cloudflare, not in the browser)
```

The homepage is public. Everything under `/investors/` is served only after a
valid access code has been entered. The gate runs as a Cloudflare Pages
Function, so an unauthenticated request never receives the deck HTML. There is
no code or password anywhere in the files that get sent to a browser.

## One-time setup: the two secrets

The gate needs two environment variables. Set them in the Cloudflare dashboard
under **Workers & Pages > ypt > Settings > Environment variables**, as
**encrypted** values, for both Production and Preview:

| Name               | Value                                                |
|--------------------|------------------------------------------------------|
| `DECK_ACCESS_CODE` | the code you give investors                           |
| `DECK_SECRET`      | a long random string, used to sign the session cookie |

Generate a good secret:

```
openssl rand -hex 32
```

Or set them from the command line:

```
npx wrangler pages secret put DECK_ACCESS_CODE --project-name=ypt
npx wrangler pages secret put DECK_SECRET      --project-name=ypt
```

If either variable is missing the gate denies everyone and returns a plain
"not available" page. It never falls open.

## Deploying

Pushing to `main` triggers the existing GitHub Action, which runs
`wrangler pages deploy public --project-name=ypt`. The `functions/` directory at
the repo root is picked up automatically, because the action runs from the repo
root.

```
git add -A
git commit -m "New site, deck moved behind a server-side access gate"
git push
```

## Testing locally

```
npx wrangler pages dev public \
  --binding DECK_ACCESS_CODE=test-code DECK_SECRET=test-secret
```

Then open http://localhost:8788 and http://localhost:8788/investors/.

If workerd fails to start with an SQLite I/O error, the project folder is on a
synced or network drive. Copy it to a local path, or add
`--persist-to /tmp/ypt-state`.

## How the gate works

1. A request to `/investors/*` with no valid cookie gets the access-code page,
   HTTP 401. The deck is never fetched.
2. Submitting the correct code sets `ypt_deck`, an HttpOnly, Secure,
   SameSite=Lax cookie holding an expiry plus an HMAC-SHA256 signature of that
   expiry. The code itself is never stored in the cookie.
3. Later requests are allowed only if the signature verifies and the expiry is
   in the future. A changed expiry or signature fails.
4. Sessions last 12 hours. `/investors/?signout=1` clears the cookie, and the
   deck sidebar has a "Sign out" link.
5. Deck responses carry `Cache-Control: no-store, private` and
   `X-Robots-Tag: noindex, nofollow`.

To change the session length, edit `SESSION_HOURS` in
`functions/investors/_middleware.js`.

## Rotating the code

Change `DECK_ACCESS_CODE` in Cloudflare. Changing `DECK_SECRET` as well signs
out everyone who is currently in, immediately.

## Worth knowing

- One shared code means you cannot tell which investor opened the deck, and
  anyone who has the code can pass it on. If you want per-investor access and
  a record of who opened what, Cloudflare Access (Zero Trust) sends each person
  a one-time PIN by email and logs every entry. It needs no code in the repo and
  can sit in front of the same path.
- The gate stops the deck being served. It cannot stop someone who is already
  inside from taking screenshots or saving the page.
- Add rate limiting in the Cloudflare dashboard (Security > WAF > Rate limiting)
  on `/investors/` if you want guessing attempts throttled at the edge. The
  function already delays each failed attempt.

---

# Investor access: letting people request it

Cloudflare Access can ask you to approve someone before they get in, and it
emails you the request. No code involved, it is a setting on the policy.

In **Cloudflare One > Access controls > Applications**, open the investor deck
application, open its **Allow** policy, and under **Additional settings**:

1. Turn on **Purpose justification**. The visitor is asked why they want access.
2. Turn on **Temporary authentication**.
3. Under **Email addresses of the approvers**, enter `luka@ypt.bio`.
4. Save.

Anyone matched by that policy now has to ask. You get an email with who they
are, what they wrote, and their location, and you approve or deny from the
message. Approvals are temporary, up to 24 hours, and the person has to ask
again next time.

## Two tiers is usually what you want

Run two Allow policies on the same application:

| Policy        | Who it matches                     | Settings                                  |
|---------------|------------------------------------|-------------------------------------------|
| Known investors | Include > Emails: the people you have already said yes to | nothing extra, they walk straight in |
| Everyone else | Include > Everyone                  | Purpose justification + Temporary authentication, approver `luka@ypt.bio` |

Order matters. Put the known-investor policy first, so those people are never
asked to justify themselves. Move someone from the second tier to the first by
adding their address to the first policy.

Every request and decision is recorded under **Logs > Access**.

---

# The sign-up form on the homepage

The footer form posts to `/api/subscribe`, a Pages Function that emails you the
address. Nothing is stored. Replying to the notification answers the person
directly, because their address is set as the reply-to.

## Setting it up

The form needs an email provider. Cloudflare stopped offering free sending
through MailChannels in 2024, so the function uses Resend.

1. Create an account at resend.com. The free tier covers 100 emails a day and
   3,000 a month, far beyond what a sign-up form needs.
2. Add `yellowpigment.com` as a domain and add the DNS records Resend gives you.
   Those records go in the same Cloudflare dashboard, under DNS.
3. Create an API key.
4. In **Workers & Pages > ypt > Settings > Environment variables**, add:

| Name             | Type      | Value                        |
|------------------|-----------|------------------------------|
| `RESEND_API_KEY` | encrypted | the key from Resend          |
| `NOTIFY_TO`      | plain     | `luka@ypt.bio`               |
| `NOTIFY_FROM`    | plain     | `website@yellowpigment.com`  |

`NOTIFY_FROM` has to be on the domain you verified in Resend. It does not need
to be a real mailbox.

Until these are set the form returns "Sign-up is not available right now" and
logs the reason. It never fails silently.

## What is already handled

- A hidden field catches most bots. They get a success response and no email is
  sent, so they learn nothing.
- Addresses with newlines in them are rejected, which blocks header injection.
- Length and format are checked before anything is sent.

If the form starts attracting spam despite this, add Cloudflare Turnstile. It
is free and takes one script tag plus one check in the function.

## An alternative worth knowing

Cloudflare launched its own Email Service for sending, in public beta since
April 2026. It would keep everything inside Cloudflare and remove the Resend
account. It was still beta at the time of writing, so the function uses Resend,
which is the path Cloudflare's own documentation currently points to. Switching
later means changing one fetch call in `functions/api/subscribe.js`.
