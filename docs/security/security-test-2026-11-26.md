# Vuoro security test — 2026-11-26

**Scope:** the Vuoro app (PocketBase server rules, sign-in, app page) and its live address.
**Method:** attack tests run against an identical local copy, so real staff were never locked out,
plus read-only checks of the live site. HawkScan (DAST) was not run: it
needs a StackHawk account and API key, which this machine doesn't have.

## Result

36 of 36 attack tests pass after the fixes below. Four issues were found and fixed. What the test does
not show is at the end.

## Attack tests (local copy)

| Area | What was tried | Result |
|---|---|---|
| Not signed in | List workers, shifts, clock-ins, transfers; read settings/schema; create a shift; password login | Blocked / nothing returned |
| Worker vs worker | Read a coworker's hours (incl. via filter); see codes or emails; create users; make self owner; change another code; create, edit, delete or steal shifts; clock in as someone else | Blocked |
| Faking hours | Send a fake clock-in/out time; move own clock-in; change who a punch belongs to; approve own missed punch or edit; delete punches | Server clock always used; edits become "pending"; blocked |
| Transfers | Give away a coworker's shift; self-approve a claim; cancel someone else's claim | Blocked; claims always pending |
| Sessions | Old sign-in after the owner changes a code | Stops working immediately |
| Injection | Script in a worker name; SQL/filter-style strings as a code | Stored as text, shown escaped; login not fooled |
| Code guessing | 5+ wrong codes from one device; many devices in rotation; admin password guessing | Limited (see fix 1 and 3) |

## Live checks (read-only)

| Check | Result |
|---|---|
| HTTPS | TLS 1.2/1.3 only (1.0/1.1 refused), Let's Encrypt certificate, http → https redirect |
| Internal port 8090 | Closed to the internet |
| Data without sign-in | Nothing returned |
| Admin API without login | 403 |
| Browser security headers | Only `nosniff` and `SAMEORIGIN` were set → fixed (4) |
| Cross-site requests (CORS) | Any website allowed → fixed (4) |

## Issues found and fixed

1. **Code guessing across many devices — High.** The old limits stopped one device but allowed about
   30 wrong codes a minute in total. With 10 valid codes out of 10 000, an attacker rotating addresses
   could expect to hit one in about an hour.
   **Fix:** a device is locked after 5 wrong codes (5 min, doubling up to 2 h; a correct code clears it).
   Devices that have never signed in are capped together at 30 wrong codes per hour and 100 per day;
   devices that signed in during the last 30 days (shop counter, staff phones) are not affected, so an
   attacker can't lock the staff out. The owner sees a warning in **Pending** from 10 wrong codes a day.
   The one-hour attack is no longer possible, and the owner is warned while someone is trying.
2. **Outdated PDF library — Medium.** jsPDF 2.5.1 had published advisories (rated up to critical: PDF
   injection, denial of service; also in the bundled DOMPurify). Vuoro only used the unaffected text/table
   features, but the library is replaced. **Fix:** jsPDF 4.2.1 + jspdf-autotable 5.0.9 (npm audit clean
   for these versions), checksum-verified, served from the server.
3. **No server-wide request limits — Medium.** The admin login could be guessed without limit.
   **Fix:** PocketBase rate limits on: logins 5/min, code sign-in 30/min, creates 40/10 s, API 300/10 s
   per address.
4. **Missing browser protections — Low.** **Fix:** HSTS, Content-Security-Policy (only this server may
   supply scripts, styles, fonts, images and API calls; no framing; no plugins), `X-Frame-Options: DENY`,
   `Referrer-Policy: no-referrer`, `Permissions-Policy` (camera, microphone, location off); the API only
   answers the Vuoro address (`--origins`).

## What this test does not show

* It shows that these 36 attacks fail. It says nothing about an attack that was not tried.
* The app was tested by the person who built it. Someone else could find things he missed.
* A 4-digit code is short by nature. The limits above slow guessing down, but a longer code would be stronger.

Notes about running the live server are kept outside this public copy.
