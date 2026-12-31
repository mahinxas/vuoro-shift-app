/// <reference path="../pb_data/types.d.ts" />
// Server-side rules for Vuoro that access rules alone can't express.
// Each handler runs in its own scope, so shared helpers live in vuoro_util.js.

// ---------- requests that come through Cloudflare (see cloudflare/site/_worker.js) ----------
// Cloudflare passes them on, so without this they would all seem to come from Cloudflare and five wrong codes
// from one person would lock everybody out. The phone's own address is believed only together with the secret
// PROXY_KEY (vuoro.env, same value in Cloudflare). Runs before PocketBase's request limits and log (-1000).
routerUse(new Middleware((e) => {
  const h = e.request.header;
  const sent = h.get("X-Vuoro-Key"), ip = h.get("X-Vuoro-IP"), key = $os.getenv("PROXY_KEY");
  if (key && sent && ip && $security.equal(sent, key)) h.set("X-Forwarded-For", ip);
  h.del("X-Vuoro-Key");
  h.del("X-Vuoro-IP");
  return e.next();
}, -2000, "vuoroProxyAddress"));

// ---------- caching + browser security headers (Vuoro-owned, so the shared Caddy stays untouched) ----------
// App page, guide and manifest are re-checked on every open (cheap 304 when unchanged); icons, fonts and the
// PDF tool may be kept for a day. The PocketBase admin screen (/_/) keeps PocketBase's own headers.
routerUse((e) => {
  const path = e.request.url.path || "/";
  const h = e.response.header();
  if (!path.startsWith("/_/")) {
    h.set("Strict-Transport-Security", "max-age=31536000");
    h.set("Referrer-Policy", "no-referrer");
    h.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()");
    h.set("X-Content-Type-Options", "nosniff");
    h.set("X-Frame-Options", "DENY");
  }
  if (!path.startsWith("/api/") && !path.startsWith("/_/")) {
    const longLived = /^\/(vendor|fonts|icons)\//.test(path) || path === "/logo.jpg";
    h.set("Cache-Control", longLived ? "public, max-age=86400" : "no-cache");
    // Only this server may supply scripts, styles, fonts, images and API calls; no framing, no plugins.
    h.set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
  }
  return e.next();
});

// ---------- sign in with a 4-digit code ----------
// 4-digit codes are only safe if guessing is slow. Limits (state kept in memory; it resets on restart):
//  - per address: 5 wrong codes -> locked 5 min, then 10, 20, 40, 80, max 120 min; a correct code clears it.
//  - addresses that never signed in successfully ("unknown") are also capped together: once there were
//    30 wrong codes in the last hour or 100 in the last 24 h, unknown addresses are refused until it drops.
//    Addresses with a successful sign-in in the last 30 days (the shop, staff phones) are not affected,
//    so an attacker can't lock the staff out this way.
// With these limits a guesser gets at most ~100 tries a day, and the owner sees a warning in Pending.
routerAdd("POST", "/api/vuoro/pin-login", (e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  const g = u.guard();
  const ip = u.addr(e.realIP());
  const now = Date.now();
  const st = g.ipState(ip, now);
  if (now < st.lockUntil) {
    throw new TooManyRequestsError(`Too many wrong codes. Try again in ${Math.ceil((st.lockUntil - now) / 60000)} min.`);
  }
  const known = g.isKnown(ip, now);
  if (!known && g.unknownCapped(now)) {
    throw new TooManyRequestsError("Sign-in is paused for new devices because of many wrong codes. Try again later or use a device that signed in before.");
  }

  const pin = String((e.requestInfo().body || {}).pin || "");
  let rec = null;
  if (/^\d{4}$/.test(pin)) {
    try { rec = $app.findFirstRecordByData("users", "pin_hmac", u.hmac(pin)); } catch (_) { rec = null; }
  }
  if (!rec || !rec.getBool("active")) {
    g.fail(ip, st, now);
    throw new BadRequestError("Wrong code.");
  }
  g.success(ip, now);
  return $apis.recordAuthResponse(e, rec, "pin");
});

// Owner-only summary of wrong-code activity, shown as a warning in Pending.
routerAdd("GET", "/api/vuoro/security", (e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  if (!u.isOwner(e)) throw new ForbiddenError("Only the owner can see this.");
  return e.json(200, u.guard().summary(Date.now()));
});

// ---------- the monthly roster PDF ----------
// The phone reads the PDF; the shifts come here in one request, so a month is assigned completely or not at all.
// Only the owner, and workers the owner allows in Team (can_roster), may do this.
routerAdd("POST", "/api/vuoro/roster", (e) => {
  const r = require(`${__hooks}/vuoro_roster.js`);
  if (!e.auth) throw new UnauthorizedError("Sign in first.");
  if (!r.allowed(e)) throw new ForbiddenError("Ask the owner to let you upload the roster.");
  return e.json(200, r.run(e, e.requestInfo().body || {}));
});
routerAdd("GET", "/api/vuoro/roster", (e) => {
  const r = require(`${__hooks}/vuoro_roster.js`);
  if (!e.auth) throw new UnauthorizedError("Sign in first.");
  if (!r.allowed(e)) throw new ForbiddenError("Ask the owner to let you upload the roster.");
  return e.json(200, { items: r.log() });
});

// ---------- users: the owner sets 4-digit codes; codes are stored only as an HMAC ----------
onRecordCreateRequest((e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  // the app sends only name/role/pin; fill the parts PocketBase needs for an auth record
  e.record.set("email", `${$security.randomString(12).toLowerCase()}@vuoro.invalid`);
  e.record.setPassword($security.randomString(40));
  e.record.set("active", true);
  const body = e.requestInfo().body || {};
  if (body.pin !== undefined && body.pin !== null && body.pin !== "") {
    const pin = String(body.pin);
    if (!/^\d{4}$/.test(pin)) throw new BadRequestError("The code must be 4 digits.");
    const h = u.hmac(pin);
    let other = null;
    try { other = $app.findFirstRecordByData("users", "pin_hmac", h); } catch (_) { other = null; }
    if (other) throw new BadRequestError("That code is already in use.");
    e.record.set("pin_hmac", h);
  } else {
    e.record.set("pin_hmac", "");
  }
  e.record.set("kind", "worker");
  e.record.set("has_pin", !!e.record.get("pin_hmac"));
  e.next();
}, "users");
onRecordUpdateRequest((e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  const body = e.requestInfo().body || {};
  const orig = e.record.original();
  e.record.set("kind", orig.get("kind"));
  e.record.set("email", orig.get("email"));
  if (orig.get("kind") === "owner") e.record.set("active", true);
  if (body.pin !== undefined && body.pin !== null && body.pin !== "") {
    const pin = String(body.pin);
    if (!/^\d{4}$/.test(pin)) throw new BadRequestError("The code must be 4 digits.");
    const h = u.hmac(pin);
    let other = null;
    try { other = $app.findFirstRecordByData("users", "pin_hmac", h); } catch (_) { other = null; }
    if (other && other.id !== e.record.id) throw new BadRequestError("That code is already in use.");
    if (orig.get("pin_hmac") !== h) { e.record.set("pin_hmac", h); e.record.refreshTokenKey(); }
  } else {
    e.record.set("pin_hmac", orig.get("pin_hmac"));
  }
  if (orig.getBool("active") && !e.record.getBool("active")) e.record.refreshTokenKey();
  e.record.set("has_pin", !!e.record.get("pin_hmac"));
  e.next();
}, "users");

// ---------- forgotten clock-outs: checked every minute, whether or not anyone has the app open ----------
cronAdd("vuoro_auto_clock_out", "* * * * *", () => {
  require(`${__hooks}/vuoro_util.js`).autoClockOut(Date.now());
});

// ---------- punches: workers' clock times come from the server clock ----------
onRecordCreateRequest((e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  if (u.isOwner(e)) return e.next();
  const me = e.auth.id;
  e.record.set("staffId", me);
  e.record.set("prev", null);
  e.record.set("del_req", false);
  if (e.record.getBool("missed")) {
    // missed punch: worker gives the times, the owner must approve it
    e.record.set("status", "pending");
    e.record.set("edit", false);
    if (!e.record.get("out")) throw new BadRequestError("A missed punch needs a clock-out time.");
    u.checkCutoff(e.record.get("in"), e.record.get("out"));
  } else {
    // clock in now (first end any forgotten shift, so it never blocks the next one)
    u.autoClockOut(Date.now());
    const open = $app.findRecordsByFilter("punches", "staffId = {:me} && out = ''", "", 1, 0, { me });
    if (open.length) throw new BadRequestError("You are already clocked in.");
    const now = new Date();
    e.record.set("in", now.toISOString());
    e.record.set("out", "");
    e.record.set("status", "ok");
    e.record.set("edit", false);
  }
  e.next();
}, "punches");

onRecordUpdateRequest((e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  if (u.isOwner(e)) return e.next();
  const orig = e.record.original();
  const body = e.requestInfo().body || {};
  ["staffId"].forEach((f) => e.record.set(f, orig.get(f)));
  e.record.set("missed", orig.getBool("missed"));
  e.record.set("del_req", orig.getBool("del_req"));
  if (body.del_req === true && orig.get("out")) {
    // delete request: nothing else changes and the shift keeps counting until the owner decides
    if (orig.get("status") !== "ok") throw new BadRequestError("This shift is already waiting for approval.");
    ["shop", "date", "in", "out", "note", "status", "edit", "prev"].forEach((f) => e.record.set(f, orig.get(f)));
    e.record.set("del_req", true);
    return e.next();
  }
  if (orig.get("out") && body.out !== undefined && body.in === undefined) {
    // clock out sent twice (the reply to the first one got lost on mobile data): keep the first, change nothing
    ["shop", "date", "in", "out", "note", "status", "edit", "prev"].forEach((f) => e.record.set(f, orig.get(f)));
    return e.next();
  }
  if (!orig.get("out")) {
    // active punch: the worker may add a note and clock out (at server time) — nothing else
    const wantsOut = !!e.record.get("out");
    ["shop", "date", "in", "status", "edit", "prev"].forEach((f) => e.record.set(f, orig.get(f)));
    e.record.set("out", wantsOut ? new Date().toISOString() : "");
    // clocking out after the cut-off (before the minute check ran) still ends at the cut-off
    if (wantsOut && Date.now() > u.cutoff(orig.get("in")).getTime()) u.closeAtCutoff(e.record);
  } else {
    // finished punch: a change is an edit request the owner must approve
    e.record.set("status", "pending");
    e.record.set("edit", true);
    if (orig.get("status") === "ok") {
      e.record.set("prev", { shop: orig.get("shop"), date: orig.get("date"), in: orig.get("in"), out: orig.get("out"), note: orig.get("note") });
    } else {
      e.record.set("prev", orig.get("prev"));
    }
    if (!e.record.get("out")) throw new BadRequestError("Clock-out time is required.");
    if (e.record.get("in") !== orig.get("in") || e.record.get("out") !== orig.get("out")) u.checkCutoff(e.record.get("in"), e.record.get("out"));
  }
  e.next();
}, "punches");

onRecordDeleteRequest((e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  if (u.isOwner(e)) return e.next();
  const r = e.record;
  if (r.get("staffId") !== e.auth.id) throw new ForbiddenError("You can only delete your own shifts.");
  const withdrawMissed = r.getBool("missed") && r.get("status") === "pending";
  let accidental = false;
  if (r.get("status") === "ok" && r.get("out")) {
    const ms = new Date(r.get("out")).getTime() - new Date(r.get("in")).getTime();
    accidental = ms >= 0 && ms < 5 * 60000;
  }
  if (!withdrawMissed && !accidental) throw new ForbiddenError("Only the owner can delete this shift. Use Ask to Delete.");
  e.next();
}, "punches");

// ---------- transfers ----------
onRecordCreateRequest((e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  if (u.isOwner(e)) return e.next();
  const shift = $app.findRecordById("shifts", e.record.get("shiftId"));
  e.record.set("status", "pending");
  e.record.set("at", Date.now());
  if (e.record.get("type") === "claim") {
    e.record.set("toId", e.auth.id);
    e.record.set("fromId", shift.get("staffId") || "");
  } else {
    if (shift.get("staffId") !== e.auth.id) throw new ForbiddenError("You can only transfer your own shifts.");
    e.record.set("fromId", e.auth.id);
    if (e.record.get("type") === "open") e.record.set("toId", "");
  }
  e.next();
}, "transfers");

onRecordUpdateRequest((e) => {
  const u = require(`${__hooks}/vuoro_util.js`);
  if (u.isOwner(e)) return e.next();
  const orig = e.record.original();
  const status = e.record.get("status");
  ["shiftId", "fromId", "toId", "type", "postId", "at"].forEach((f) => e.record.set(f, orig.get(f)));
  if (orig.get("status") !== "pending" || status !== "cancelled") throw new ForbiddenError("You can only cancel your own pending request.");
  const mineToCancel = orig.get("type") === "claim" ? orig.get("toId") === e.auth.id : orig.get("fromId") === e.auth.id;
  if (!mineToCancel) throw new ForbiddenError("You can only cancel your own request.");
  e.next();
}, "transfers");

// when a give-away is cancelled, close any claims waiting on that shift
onRecordAfterUpdateSuccess((e) => {
  if (e.record.get("status") !== "cancelled" || e.record.get("type") === "claim") return e.next();
  const claims = $app.findRecordsByFilter("transfers", "shiftId = {:s} && type = 'claim' && status = 'pending'", "", 50, 0, { s: e.record.get("shiftId") });
  claims.forEach((c) => { c.set("status", "closed"); $app.save(c); });
  e.next();
}, "transfers");
