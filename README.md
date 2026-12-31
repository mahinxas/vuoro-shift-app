# Vuoro: shift and working hours app

A web app I built for the restaurant where I work, a franchise with two shops. Staff clock in and out with a 4-digit code on the shop's counter device or their own phone, and the owner approves corrections and exports monthly hours for payroll.

It has been running in production since November 2026. This public copy has all real names, shop details, codes and server addresses removed.

## What it does

| For staff | For the owner |
|---|---|
| Clock in and out with a PIN, at the right shop | Add workers, set their codes, deactivate them |
| See their schedule and recent shifts | See who is on shift |
| Submit a missed punch or fix a past shift | Approve or decline corrections, missed punches and delete requests |
| Swap a shift with a coworker, or claim an open shift | Correct any shift directly, end forgotten clock-outs |
| Install it on the phone like an app (PWA) | Export monthly hours as a PDF, split by employer company |

## How it is built

| Part | Choice | Why |
|---|---|---|
| Backend | [PocketBase](https://pocketbase.io) (SQLite, one small binary) | A small business needs something cheap and simple to run and back up |
| Server rules | PocketBase JavaScript hooks (`server/pb_hooks`) | Every rule is enforced on the server, not only in the app |
| Data model | Migrations (`server/pb_migrations`) | The database is created the same way every time |
| Frontend | One HTML file with plain JavaScript (`server/pb_public/index.html`) | No build step; loads fast on old phones |
| PDF export | jsPDF, bundled locally | No requests to outside services |
| Deployment | Docker behind Caddy (HTTPS), on a server shared with another app | Its own Docker network, so it cannot reach the other app's database |

## Security

* Sign-in codes are stored only as an HMAC with a server secret, so the database alone does not reveal them.
* Code guessing is limited per IP with escalating lockouts, and unknown devices have hourly and daily caps.
* Rate limits, security headers and a Content Security Policy are set on the server.
* Clock in and out on shared counter devices use a one-off token that is never stored.
* 36 attack tests passed before go-live. Report: [docs/security](docs/security/security-test-2026-11-26.md).

## Run it locally

1. Download PocketBase 0.40.6 for your system from the [PocketBase releases](https://github.com/pocketbase/pocketbase/releases).
2. From the `server` folder:

```bash
PIN_SECRET=change-me OWNER_PIN=1234 ./pocketbase serve \
  --dir ./pb_data --hooksDir ./pb_hooks --migrationsDir ./pb_migrations --publicDir ./pb_public
```

3. Open http://127.0.0.1:8090 and sign in as the owner with code 1234. Three demo workers are created without codes; the owner sets them in Team.

For production, change `--origins` in `server/Dockerfile` to your own address and keep `PIN_SECRET` in a file outside the repo.

## Docs

* [Security test](docs/security/security-test-2026-11-26.md)
* [UX review of the clock in and out flow](docs/ux/clock-in-out-review.md)
* [UI and UX testing, December 2026](docs/ux/ui-ux-testing-2026-12-31.md)
