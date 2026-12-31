# Vuoro: shift and working hours app

A web app I built for the restaurant where I work, a franchise with two shops. Staff clock in and out with a 4-digit code on the shop's counter device or their own phone, and the owner approves corrections and exports monthly hours for payroll.

It has been running in production since November 2026. This public copy has all real names, shop details, codes and server addresses removed.

## New in December 2026

* **Monthly roster from a PDF:** upload the roster and the whole month is assigned, with a review first.
* **Month calendar** for workers, with the start time on each work day.
* **Design review:** 25 usability and accessibility issues found, 24 fixed and 1 partly fixed.
* **Same text size on every phone,** with larger text and icons.
* **Forgotten clock-outs** end by themselves at 01:00.
* **A second address** through Cloudflare for phones that couldn't open the first one.

Details are in the [changelog](CHANGELOG.md).

![Team schedule, before and after the design review](docs/ux/images/05-team-list.png)

## What it does

| For staff | For the owner |
|---|---|
| Clock in and out with a PIN, at the right shop | Add workers, set their codes, deactivate them |
| See the month in a calendar or a list | Upload the monthly roster as a PDF and assign everyone's shifts |
| Add a missed shift or fix a past one | Approve or decline corrections, missed shifts and delete requests |
| Give a shift to a coworker, or claim an open shift | Correct any shift directly, and let a worker upload the roster |
| Install it on the phone like an app (PWA) | Export monthly hours as a PDF, split by employer company |

## How it is built

| Part | Choice | Why |
|---|---|---|
| Backend | [PocketBase](https://pocketbase.io) (SQLite, one small binary) | A small business needs something cheap and simple to run and back up |
| Server rules | PocketBase JavaScript hooks (`server/pb_hooks`) | Every rule is enforced on the server, not only in the app |
| Data model | Migrations (`server/pb_migrations`) | The database is created the same way every time |
| Frontend | One HTML file with plain JavaScript (`server/pb_public/index.html`) | No build step; loads fast on old phones |
| PDF export | jsPDF, bundled locally | No requests to outside services |
| Reading the roster PDF | [PDF.js](https://mozilla.github.io/pdf.js/), bundled locally (`server/pb_public/roster.js`) | The file never leaves the device |
| Deployment | Docker behind Caddy (HTTPS), on a server shared with another app | Its own Docker network, so it cannot reach the other app's database |

## Security

* Sign-in codes are stored only as an HMAC with a server secret, so the database alone does not reveal them.
* Code guessing is limited per IP with escalating lockouts, and unknown devices have hourly and daily caps.
* Rate limits, security headers and a Content Security Policy are set on the server.
* Clock in and out on shared counter devices use a one-off token that is never stored.
* The right to upload a roster is given by the owner and checked on the server. A whole month is saved completely or not at all.
* 36 attack tests passed before go-live. Report: [docs/security](docs/security/security-test-2026-11-26.md).

## Run it locally

1. Download PocketBase 0.40.6 for your system from the [PocketBase releases](https://github.com/pocketbase/pocketbase/releases).
2. From the `server` folder:

```bash
PIN_SECRET=change-me OWNER_PIN=1234 ./pocketbase serve \
  --dir ./pb_data --hooksDir ./pb_hooks --migrationsDir ./pb_migrations --publicDir ./pb_public
```

3. Open http://127.0.0.1:8090 and sign in as the owner with code 1234. Three demo workers are created without codes; the owner sets them in Team.

4. To try the roster upload, open Schedule, tap Upload Roster and choose [docs/sample-roster.pdf](docs/sample-roster.pdf). It is a made up roster for February 2027. Days that have passed are skipped.

The shop names are in `SHOPS` in `server/pb_public/index.html` and in `findShop` in `server/pb_public/roster.js`.

For production, change `--origins` in `server/Dockerfile` to your own address and keep `PIN_SECRET` in a file outside the repo.

## Tests

Node 22 and PocketBase are needed. The tests start their own empty database.

```bash
PB=/path/to/pocketbase node --test tests/*.test.mjs
```

## Docs

* User guide for new staff, 15 slides: [PDF](docs/user-guide/vuoro-from-a-to-z.pdf), or [PowerPoint with speaker notes](docs/user-guide/vuoro-from-a-to-z.pptx). The people, shops and companies in it are made up.
* [Changelog](CHANGELOG.md)
* [Security test](docs/security/security-test-2026-11-26.md)
* [UX review of the clock in and out flow](docs/ux/clock-in-out-review.md)
* [UI and UX testing, December 2026](docs/ux/ui-ux-testing-2026-12-31.md)
