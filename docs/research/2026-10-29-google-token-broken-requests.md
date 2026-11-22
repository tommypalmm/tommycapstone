# Google token exchange: broken-request test (2026-10-29)

What happens when the request the app makes in `connectGoogle` (`POST https://oauth2.googleapis.com/token`, see `src/lib/calendar.ts`) is changed in ways the app never would. Every run used a fake auth code (`not-a-real-code`) and the real `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `APP_URL` from `.env.local`, unless the row says otherwise. Run from the terminal with curl; no secrets are recorded here.

| # | Change | HTTP | Content-Type | `error` | `error_description` |
|---|---|---|---|---|---|
| 0 | None (baseline, fake code) | 400 | JSON | `invalid_grant` | Malformed auth code. |
| 1 | Left out `client_secret` | 400 | JSON | `invalid_request` | client_secret is missing. |
| 2 | Left out `code` | 400 | JSON | `invalid_request` | Missing required parameter: code |
| 3 | `grant_type=dog_treats` (doesn't exist) | 400 | JSON | `unsupported_grant_type` | Invalid grant_type: dog_treats |
| 4 | `client_id` that doesn't exist | 401 | JSON | `invalid_client` | The OAuth client was not found. |
| 5 | Wrong `client_secret` | 401 | JSON | `invalid_client` | The provided client secret is invalid. |
| 6 | `GET` instead of `POST` | 404 | HTML (empty body) | — | — |
| 7 | Endpoint that doesn't exist (`/tokens`) | 404 | HTML (Google "Error 404" page) | — | — |
| 8 | Nonsense body (`}{ woof woof &&&===`) | 400 | JSON | `unsupported_grant_type` | Invalid grant_type: (blank) |
| 9 | JSON body sent as form data | 400 | JSON | `unsupported_grant_type` | Invalid grant_type: (blank) |

## What this tells us

- Google checks the request in this order: grant type, required fields, client ID and secret, then the code. Row 0's `invalid_grant` therefore confirms the real client ID and secret are valid.
- A bad client ID or secret gets a 401. Everything else wrong with the body gets a 400.
- If Google can't read the body (rows 8 and 9), it reports the grant type as missing rather than saying the body is malformed.
- A wrong method or wrong URL gets a 404 with HTML instead of JSON. The app's `tokenRequest` calls `res.json()` before it checks `res.ok`, so an HTML response would make the owner see a JSON parse error ("Unexpected token '<' …") instead of a readable message. The app never sends these requests, but a Google outage page (for example a 502 or 503 with HTML) would hit the same path. **Fixed the same day:** `tokenRequest` now reads the reply as JSON only if it can, and otherwise shows "Google didn't respond properly (HTTP 404). Try again in a few minutes."
