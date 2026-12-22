# Random Site

A mobile-first web app for iOS Safari that opens a random obscure public website on the clearnet. Each tap of **Find a new site** loads a live HTTPS page that can be embedded in a frame. Websites already shown to the same IP address are not repeated, including other pages on the same host.

This app only uses public clearnet pages. It does not load Tor, `.onion`, or other dark-web addresses.

## Run

```bash
npm install
npm start
```

The server listens on `http://0.0.0.0:3000`. Open that address in iOS Safari.

## How discovery works

A background worker collects candidate URLs from live small-web sources, including Marginalia Explore, Wiby, Neocities browse pages, Mwmbl, indie webrings, tilde directories, and personal-site indexes. Every candidate is checked before it is stored:

- HTTPS
- HTTP 200 with HTML
- no `X-Frame-Options: DENY` or `SAMEORIGIN`
- no restrictive CSP `frame-ancestors` directive

Verified sites are kept in Postgres when `DATABASE_URL` is set, and in a local PGlite database otherwise. Seen websites are stored per client IP by hostname, using `X-Forwarded-For` when present. In production, `198.18.0.0/15` is treated as a private range.

## Tests

```bash
npm test
```
