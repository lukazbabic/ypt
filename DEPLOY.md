# Deploying the site and the investor deck

## What is where

```
public/index.html              the public website
public/media/                  hero video and the two illustrations
public/investors/index.html    the investor deck (16 slides)
public/images/                 portraits, logo, og-card
functions/api/subscribe.js     the sign-up form handler
```

The homepage is public. Everything under `/investors/` sits behind Cloudflare
Access, which is configured in the Zero Trust dashboard rather than in this
repository. See "Investor access" below.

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
npx wrangler pages dev public
```

Cloudflare Access does not run locally, so `/investors/` is open when you serve
the site this way. That is expected.

Then open http://localhost:8788 and http://localhost:8788/investors/.

If workerd fails to start with an SQLite I/O error, the project folder is on a
synced or network drive. Copy it to a local path, or add
`--persist-to /tmp/ypt-state`.


---

# Investor access

Everything under `/investors/` is protected by **Cloudflare Access**, configured
in the Zero Trust dashboard. There is no password or access code anywhere in
this repository, and no gate code in the site itself.

A visitor opening `/investors/` is intercepted by Cloudflare before any file is
served. They enter their email address, Cloudflare emails them a one-time PIN,
and the policy decides whether that address is allowed in. The PIN expires ten
minutes after it is requested.

## Where it is configured

**Cloudflare One > Access controls > Applications > YPT investor deck.**

The application is set to domain `yellowpigment.com`, path `investors`, with
One-time PIN as the only login method.

## The two policies

Order matters. The first policy that matches a person is the one that applies,
so the known list has to sit above the open one.

| # | Policy            | Include         | Extra settings                                                        |
|---|-------------------|-----------------|-----------------------------------------------------------------------|
| 1 | Known investors   | Emails: the list | none. They enter an email, take the PIN, and they are in             |
| 2 | Request access    | Everyone        | Purpose justification On, Temporary authentication On, approver `luka@ypt.bio` |

Anyone not on the list lands in policy 2, writes a reason, and waits. You get an
email with their address, their reason and their location, and approve or deny
from it. Approvals last up to 24 hours and have to be requested again next time.

To give someone permanent access, add their address to policy 1.

Every request, approval and denial is recorded under **Logs > Access**.

## Signing out

The deck sidebar links to `/cdn-cgi/access/logout`, which ends the Cloudflare
Access session.

## Checking it

In a private window:

- `yellowpigment.com` loads with no prompt
- `yellowpigment.com/investors` asks for an email
- `yellowpigment.com/investors/index.html` also asks for an email

That third one matters. It catches a path rule that is too narrow and would
otherwise leave the deck reachable by its direct filename.

## If you ever need to turn Access off

Disabling the application in Zero Trust leaves `/investors/` open to anyone,
immediately. There is no second lock behind it. Remove the deck files or put a
policy back before disabling the application.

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
