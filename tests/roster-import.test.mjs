// Tests for assigning a whole month from the roster PDF (POST /api/vuoro/roster).
// Starts a throwaway PocketBase with an empty database; the live server is never contacted.
// Run: PB=/path/to/pocketbase node --test tests/roster-import.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const PORT = 18095, URL_ = `http://127.0.0.1:${PORT}`;
let pb, owner, id = {}, tok = {};

const pad = (n) => String(n).padStart(2, "0");
const now = new Date(), next = new Date(now.getFullYear(), now.getMonth() + 1, 1), prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const M = `${next.getFullYear()}-${pad(next.getMonth() + 1)}`, OLD = `${prev.getFullYear()}-${pad(prev.getMonth() + 1)}`;
const day = (d) => `${M}-${pad(d)}`;

async function call(method, p, body, t) {
  const r = await fetch(URL_ + p, { method, headers: { "content-type": "application/json", ...(t ? { authorization: t } : {}) }, body: body && JSON.stringify(body) });
  const text = await r.text();
  return { status: r.status, data: text ? JSON.parse(text) : null };
}
const roster = (body, t = owner) => call("POST", "/api/vuoro/roster", { shop: "topo", month: M, ...body }, t);
const shifts = async () => (await call("GET", "/api/collections/shifts/records?perPage=500&sort=date,start", null, owner)).data.items;
const clear = async () => { for (const s of await shifts()) await call("DELETE", `/api/collections/shifts/records/${s.id}`, null, owner); };
const S = (who, d, start, end) => ({ staffId: id[who], date: day(d), start, end });
const login = async (pin) => (await call("POST", "/api/vuoro/pin-login", { pin })).data.token;

before(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "vuoro-"));
  for (const d of ["pb_hooks", "pb_migrations", "pb_public"]) cpSync(path.join(root, "server", d), path.join(dir, d), { recursive: true });
  pb = spawn(process.env.PB, ["serve", `--http=127.0.0.1:${PORT}`, `--dir=${dir}/pb_data`, `--hooksDir=${dir}/pb_hooks`, `--migrationsDir=${dir}/pb_migrations`, `--publicDir=${dir}/pb_public`],
    { env: { ...process.env, PIN_SECRET: "test-secret", OWNER_PIN: "1234", TZ: "Europe/Helsinki" }, stdio: process.env.VERBOSE ? "inherit" : "ignore" });
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`${URL_}/api/health`)).ok) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  owner = await login("1234");
  for (const [name, role] of [["Chris", "Kuljetus"], ["Henry", "Kokki"], ["Bea", "Kuljetus"], ["Ivan", "Kokki"], ["Fiona", "Kokki"], ["Julia", "Kuljetus"]])
    await call("POST", "/api/collections/users/records", { name, role, kind: "worker", active: true }, owner);
  for (const u of (await call("GET", "/api/collections/users/records?perPage=100", null, owner)).data.items) id[u.name] = u.id;
  for (const [n, pin] of [["Chris", "4821"], ["Henry", "4822"]]) {
    await call("PATCH", `/api/collections/users/records/${id[n]}`, { pin }, owner);
    tok[n] = await login(pin);
  }
});
after(() => pb?.kill());

test("only the owner, or someone the owner allows, can assign a roster", async () => {
  const body = { shifts: [S("Chris", 3, "10:30", "21:00")] };
  assert.equal((await roster(body, null)).status, 401);
  assert.equal((await roster(body, tok.Chris)).status, 403);
  // a worker can't switch it on for himself
  assert.notEqual((await call("PATCH", `/api/collections/users/records/${id.Chris}`, { can_roster: true }, tok.Chris)).status, 200);
  assert.equal((await roster(body, tok.Chris)).status, 403);
  assert.equal((await call("PATCH", `/api/collections/users/records/${id.Chris}`, { can_roster: true }, owner)).status, 200);
  assert.equal((await roster(body, tok.Chris)).status, 200);
  // being allowed to upload gives no other rights
  assert.notEqual((await call("POST", "/api/collections/shifts/records", { ...S("Chris", 5, "10:00", "12:00"), position: "Kokki", shop: "topo" }, tok.Chris)).status, 200);
  assert.notEqual((await call("PATCH", `/api/collections/users/records/${id.Henry}`, { name: "X" }, tok.Chris)).status, 200);
  // and it can be taken away again
  await call("PATCH", `/api/collections/users/records/${id.Chris}`, { can_roster: false }, owner);
  assert.equal((await roster(body, tok.Chris)).status, 403);
  await clear();
});

test("a check changes nothing; assigning gives each person their shift with their own position", async () => {
  const body = { shifts: [S("Chris", 3, "10:30", "21:00"), S("Henry", 3, "17:00", "00:00"), S("Owner", 4, "21:00", "00:00")] };
  const check = await roster({ ...body, check: true });
  assert.equal(check.status, 200);
  assert.deepEqual([check.data.add.length, check.data.same, check.data.done], [3, 0, false]);
  assert.equal((await shifts()).length, 0);
  const r = await roster(body);
  assert.deepEqual([r.data.add.length, r.data.done], [3, true]);
  const got = (await shifts()).map((s) => [s.staffId, s.date, s.start, s.end, s.position, s.shop]);
  assert.deepEqual(got, [
    [id.Chris, day(3), "10:30", "21:00", "Kuljetus", "topo"], [id.Henry, day(3), "17:00", "00:00", "Kokki", "topo"], [id.Owner, day(4), "21:00", "00:00", "Kokki", "topo"]]);
});

test("the same PDF twice adds nothing", async () => {
  const r = await roster({ shifts: [S("Chris", 3, "10:30", "21:00"), S("Henry", 3, "17:00", "00:00"), S("Owner", 4, "21:00", "00:00")] });
  assert.deepEqual([r.data.add.length, r.data.change.length, r.data.extra.length, r.data.same], [0, 0, 0, 3]);
  assert.equal((await shifts()).length, 3);
});

test("a corrected PDF changes times and keeps the shift; missing shifts go only when asked", async () => {
  const before = await shifts(), chris = before.find((s) => s.staffId === id.Chris);
  const body = { shifts: [S("Chris", 3, "11:30", "22:00"), S("Henry", 3, "17:00", "00:00")] };
  const r = await roster(body);
  assert.equal(r.data.change.length, 1);
  assert.deepEqual([r.data.change[0].from.start, r.data.change[0].start], ["10:30", "11:30"]);
  assert.equal(r.data.extra.length, 1);
  assert.equal((await shifts()).length, 3);
  assert.equal((await shifts()).find((s) => s.id === chris.id).start, "11:30");
  const r2 = await roster({ ...body, remove: [r.data.extra[0].id] });
  assert.equal(r2.data.removed, 1);
  assert.equal((await shifts()).length, 2);
});

test("remove only works on shifts that really are extra", async () => {
  const all = await shifts();
  await roster({ shifts: [S("Chris", 3, "11:30", "22:00"), S("Henry", 3, "17:00", "00:00")], remove: all.map((s) => s.id) });
  assert.equal((await shifts()).length, 2);
  await clear();
});

test("open shifts, the other shop and other months are left alone", async () => {
  await call("POST", "/api/collections/shifts/records", { staffId: "", date: day(6), start: "10:00", end: "15:00", position: "Kokki", shop: "topo" }, owner);
  await call("POST", "/api/collections/shifts/records", { ...S("Henry", 6, "10:00", "15:00"), position: "Kokki", shop: "tolo" }, owner);
  const r = await roster({ shifts: [S("Henry", 6, "14:00", "20:00"), S("Chris", 6, "10:00", "15:00")] });
  assert.equal(r.data.extra.length, 0);
  // already working in the other shop at that time: reported, not assigned
  assert.equal(r.data.clash.length, 1);
  assert.equal(r.data.add.length, 1);
  assert.equal((await shifts()).length, 3);
  await clear();
});

test("two shifts at the same time in one PDF: the second is reported", async () => {
  const r = await roster({ shifts: [S("Henry", 7, "10:00", "15:00"), S("Henry", 7, "14:00", "20:00"), S("Henry", 7, "10:00", "15:00")] });
  assert.deepEqual([r.data.add.length, r.data.clash.length], [1, 1]);
  await clear();
});

test("a shift past midnight clashes with the next morning only if they overlap", async () => {
  const r = await roster({ shifts: [S("Henry", 7, "17:00", "02:00"), S("Henry", 8, "01:00", "05:00"), S("Henry", 9, "17:00", "00:00"), S("Henry", 10, "00:00", "05:00")] });
  assert.deepEqual([r.data.add.length, r.data.clash.length], [3, 1]);
  await clear();
});

test("an approved transfer survives uploading the same roster again", async () => {
  await roster({ shifts: [S("Chris", 12, "16:00", "23:00")] });
  const [s] = await shifts();
  await call("POST", "/api/collections/transfers/records", { shiftId: s.id, fromId: id.Chris, toId: id.Henry, type: "direct", status: "approved", at: Date.now() }, owner);
  await call("PATCH", `/api/collections/shifts/records/${s.id}`, { staffId: id.Henry }, owner);
  const r = await roster({ shifts: [S("Chris", 12, "16:00", "23:00")] });
  assert.deepEqual([r.data.add.length, r.data.same, r.data.extra.length], [0, 1, 0]);
  assert.equal((await shifts())[0].staffId, id.Henry);
  await clear();
});

test("days that have passed are left alone", async () => {
  const r = await call("POST", "/api/vuoro/roster", { shop: "topo", month: OLD, shifts: [{ staffId: id.Chris, date: `${OLD}-10`, start: "10:00", end: "12:00" }] }, owner);
  assert.deepEqual([r.data.add.length, r.data.past], [0, 1]);
  assert.equal((await shifts()).length, 0);
});

test("bad input is refused and nothing is saved", async () => {
  const good = S("Chris", 3, "10:30", "21:00");
  for (const [name, body] of Object.entries({
    shop: { shop: "x", shifts: [good] }, month: { month: "2027-13", shifts: [good] }, "no shifts": { shifts: [] }, "not a list": { shifts: "x" },
    "other month": { shifts: [good, { ...good, date: `${OLD}-03` }] }, "day 32": { shifts: [good, { ...good, date: `${M}-32` }] },
    time: { shifts: [good, { ...good, end: "25:00" }] }, "zero length": { shifts: [good, { ...good, end: "10:30" }] },
    person: { shifts: [good, { ...good, staffId: "nobodynobodyno" }] }, filter: { shifts: [{ ...good, staffId: "' || 1=1 || '" }] },
    many: { shifts: Array(501).fill(good) }, "name for nobody": { shifts: [good], names: { Fia: "nobodynobodyno" } },
  })) assert.equal((await roster(body)).status, 400, name);
  assert.equal((await shifts()).length, 0);
});

test("a former worker can't get shifts", async () => {
  await call("PATCH", `/api/collections/users/records/${id.Julia}`, { active: false }, owner);
  assert.equal((await roster({ shifts: [S("Julia", 3, "10:30", "21:00")] })).status, 400);
});

test("roster names are remembered, and move when someone corrects them", async () => {
  const names = async (n) => (await call("GET", `/api/collections/users/records/${id[n]}`, null, owner)).data.roster_names;
  const one = [S("Fiona", 14, "11:00", "16:00")];
  await roster({ shifts: one, names: { Fia: id.Fiona }, check: true });
  assert.deepEqual(await names("Fiona") || [], []);
  await roster({ shifts: one, names: { Fia: id.Fiona } });
  await roster({ shifts: one, names: { Fia: id.Fiona } });
  assert.deepEqual(await names("Fiona"), ["Fia"]);
  await roster({ shifts: one, names: { fia: id.Bea } });
  assert.deepEqual([await names("Fiona"), await names("Bea")], [[], ["fia"]]);
  await clear();
});

test("a whole month goes in with one request, and the owner sees who uploaded it", async () => {
  await call("PATCH", `/api/collections/users/records/${id.Chris}`, { can_roster: true }, owner);
  const many = [];
  for (let d = 1; d <= 28; d++) for (const n of ["Chris", "Henry", "Bea", "Ivan"]) many.push(S(n, d, "10:30", "21:00"));
  assert.equal((await roster({ shifts: many }, tok.Chris)).data.add.length, 112);
  const log = await call("GET", "/api/vuoro/roster", null, owner);
  assert.equal(log.status, 200);
  assert.deepEqual([log.data.items[0].by, log.data.items[0].month, log.data.items[0].added], ["Chris", M, 112]);
  assert.equal((await call("GET", "/api/vuoro/roster", null, tok.Henry)).status, 403);
  await clear();
});
