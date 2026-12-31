// Tests for vuoro.example (cloudflare/site/_worker.js) together with the server rules (server/pb_hooks).
// Starts a throwaway PocketBase with an empty database; the live server is never contacted.
// Run: PB=/path/to/pocketbase node --test tests/new-address.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import worker from "../cloudflare/site/_worker.js";

const KEY = "test-proxy-key-0123456789abcdef0123456789abcdef";
const root = path.resolve(import.meta.dirname, "..");
const PB_PORT = 18090, CADDY_PORT = 18091;
const ORIGIN = `http://127.0.0.1:${CADDY_PORT}`;
let pb, caddy;

// Stands in for Caddy: like the real one it throws away any X-Forwarded-For it is sent and writes the
// address the connection came from (here: x-test-remote, or a Cloudflare address by default).
function startCaddy() {
  return new Promise((ok) => {
    const s = http.createServer((q, r) => {
      const headers = { ...q.headers, "x-forwarded-for": q.headers["x-test-remote"] || "172.71.10.20" };
      delete headers["x-test-remote"];
      const p = http.request({ port: PB_PORT, path: q.url, method: q.method, headers }, (a) => { r.writeHead(a.statusCode, a.headers); a.pipe(r); });
      p.on("error", () => { r.writeHead(502); r.end(); });
      q.pipe(p);
    }).listen(CADDY_PORT, () => ok(s));
  });
}
before(async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "vuoro-"));
  for (const d of ["pb_hooks", "pb_migrations", "pb_public"]) cpSync(path.join(root, "server", d), path.join(dir, d), { recursive: true });
  pb = spawn(process.env.PB, ["serve", `--http=127.0.0.1:${PB_PORT}`, "--origins=https://your-vuoro-address.example", `--dir=${dir}/pb_data`, `--hooksDir=${dir}/pb_hooks`, `--migrationsDir=${dir}/pb_migrations`, `--publicDir=${dir}/pb_public`],
    { env: { ...process.env, PIN_SECRET: "test-secret", OWNER_PIN: "1234", PROXY_KEY: KEY, TZ: "Europe/Helsinki" }, stdio: process.env.VERBOSE ? "inherit" : "ignore" });
  caddy = await startCaddy();
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${PB_PORT}/api/health`)).ok) return; } catch {} await new Promise((r) => setTimeout(r, 100)); }
  throw new Error("PocketBase did not start");
});
after(() => { pb?.kill(); caddy?.close(); });

// a phone opening vuoro.example
const via = (ip, p, { method = "GET", body, headers = {}, env = {} } = {}) => worker.fetch(new Request("https://vuoro.example" + p, {
  method, body: body ? JSON.stringify(body) : undefined,
  headers: { "cf-connecting-ip": ip, "content-type": "application/json", ...headers },
}), { ORIGIN, PROXY_KEY: KEY, ...env });
// a phone (or an attacker) opening the old address directly
const direct = (ip, p, { method = "GET", body, headers = {} } = {}) => fetch(ORIGIN + p, { method, body: body ? JSON.stringify(body) : undefined, headers: { "x-test-remote": ip, "content-type": "application/json", ...headers } });
const login = (send, ip, pin, headers) => send(ip, "/api/vuoro/pin-login", { method: "POST", body: { pin }, headers });
const OWNER = "1234"; // the start code of an empty test database

test("wrong codes on one phone don't lock out another phone on the new address", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await login(via, "81.1.1.1", "0000")).status, 400);
  assert.equal((await login(via, "81.1.1.1", OWNER)).status, 429, "the guessing phone is locked");
  assert.equal((await login(via, "81.1.1.2", OWNER)).status, 200, "another phone still gets in");
});
test("changing the end of an IPv6 address doesn't avoid the lock", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await login(via, `2001:14ba:1:2::${i + 1}`, "0000")).status, 400);
  assert.equal((await login(via, "2001:14ba:1:2:aaaa::9", OWNER)).status, 429);
  assert.equal((await login(via, "2001:14ba:1:3::1", OWNER)).status, 200);
});
test("nobody can fake their address without the key", async () => {
  const fake = (i) => ({ "x-vuoro-ip": `9.9.9.${i}`, ...(i % 2 ? { "x-vuoro-key": "wrong" } : {}) });
  for (let i = 0; i < 5; i++) assert.equal((await login(direct, "82.1.1.1", "0000", fake(i))).status, 400);
  for (const i of [98, 99]) assert.equal((await login(direct, "82.1.1.1", OWNER, fake(i))).status, 429);
});
test("a phone can't fake its address through the new address either", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await login(via, "83.1.1.1", "0000", { "x-vuoro-ip": `9.9.8.${i}`, "x-forwarded-for": `9.9.8.${i}` })).status, 400);
  assert.equal((await login(via, "83.1.1.1", OWNER, { "x-vuoro-ip": "9.9.8.99" })).status, 429);
});
test("the old address still works and still locks per phone", async () => {
  for (let i = 0; i < 5; i++) assert.equal((await login(direct, "84.1.1.1", "0000")).status, 400);
  assert.equal((await login(direct, "84.1.1.1", OWNER)).status, 429);
  assert.equal((await login(direct, "84.1.1.2", OWNER)).status, 200);
});
test("the app page, service worker and guide open on the new address", async () => {
  const r = await via("85.1.1.1", "/");
  assert.equal(r.status, 200);
  assert.match(await r.text(), /<title>Vuoro/);
  assert.match(r.headers.get("content-security-policy"), /default-src 'self'/);
  const sw = await via("85.1.1.1", "/sw.js");
  assert.match(sw.headers.get("content-type"), /javascript/);
  assert.equal((await via("85.1.1.1", "/guide.html")).status, 200);
});
test("a worker can sign in, clock in and clock out on the new address", async () => {
  const site = { origin: "https://vuoro.example" };
  const o = await (await login(via, "86.1.1.1", OWNER, site)).json();
  const list = await (await via("86.1.1.1", "/api/collections/users/records?perPage=500&filter=" + encodeURIComponent('kind="worker"'), { headers: { ...site, authorization: o.token } })).json();
  const w = list.items[0];
  assert.equal((await via("86.1.1.1", "/api/collections/users/records/" + w.id, { method: "PATCH", body: { pin: "4321" }, headers: { ...site, authorization: o.token } })).status, 200);
  const me = await (await login(via, "86.1.1.2", "4321", site)).json();
  const h = { ...site, authorization: me.token };
  const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Helsinki" });
  const src = await via("86.1.1.2", "/api/collections/punches/records", { method: "POST", headers: h, body: { staffId: w.id, date: day, shop: "topo", in: new Date().toISOString(), out: "", status: "ok" } });
  const p = await src.json();
  assert.equal(src.status, 200, JSON.stringify(p));
  const out = await via("86.1.1.2", "/api/collections/punches/records/" + p.id, { method: "PATCH", headers: h, body: { out: new Date().toISOString() } });
  const done = await out.json();
  assert.equal(out.status, 200, JSON.stringify(done));
  assert.ok(done.out);
});
test("the admin screen and admin API are not on the new address", async () => {
  for (const p of ["/_/", "/_/index.html", "/%5F/", "/api/settings", "/api/logs", "/api/backups", "/api/collections", "/api/collections/_superusers/auth-with-password", "/api/collections/%5Fsuperusers/records", "/api/collections/users/../_superusers/records", "/api/batch"]) assert.equal((await via("87.1.1.1", p)).status, 404, p);
});
test("a server that doesn't answer is reported so the app retries", async () => {
  assert.equal((await via("88.1.1.1", "/api/vuoro/security", { env: { ORIGIN: "http://127.0.0.1:1" } })).status, 502);
});
test("no key set: refuses instead of mixing up everyone's address", async () => {
  assert.equal((await via("89.1.1.1", "/", { env: { PROXY_KEY: "" } })).status, 500);
});
