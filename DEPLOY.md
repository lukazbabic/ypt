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
