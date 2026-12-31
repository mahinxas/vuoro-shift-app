// Tests for reading shifts out of a monthly roster PDF (server/pb_public/roster.js).
// The expected shifts were typed from the sample roster, not taken from the reader's own output.
// Run: node --test tests/roster-pdf.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as pdfjs from "../server/pb_public/vendor/pdf.min.mjs";
import { readPages, parseRoster, matchName } from "../server/pb_public/roster.js";

const root = path.resolve(import.meta.dirname, "..");
pdfjs.GlobalWorkerOptions.workerSrc = new URL("../server/pb_public/vendor/pdf.worker.min.mjs", import.meta.url).href;
const load = async (f) => parseRoster(await readPages(pdfjs, new Uint8Array(readFileSync(path.join(root, "docs", f)))), f);

// "day: Name start-end, Name -" ("-" = the roster gives no time)
const SAMPLE = `1: Bea 10.30-21, Dani 10.30-17, Grace 16-24, Alex 17-24
2: Fiona 10.30-21, Dani 10.30-21, Alex 17-24, Owner 21-24
3: Bea 10.30-21, Grace 16-24, Alex 18-24
4: Bea 10.30-21.30, Dani 10.30-21, Grace 16-24, Owner -
5: Bea 10.30-21, Grace 10.30-21, Chris 11.30-22, Alex 16-24, Julia 17-24
6: Dani 11-21, Grace 15-24, Alex 17-23, Julia 16-24
7: Fiona 11-16, Dani 11-21, Alex 12-22, Owner -
8: Bea 10.30-21, Dani 10.30-17, Grace 16-24, Alex 17-24
9: Fiona 10.30-21, Dani 10.30-18, Alex 18-24
10: Bea 10.30-21, Grace 16-24, Alex 18-24
11: Bea 10.30-21.30, Dani 10.30-21, Grace 16-24, Owner -
12: Bea 10.30-21, Grace 10.30-21, Chris 11.30-22, Alex 16-24, Julia 17-24
13: Dani 11-21, Grace 14.30-22.30, Alex 16-24
14: Fiona 11-16, Dani 11-21, Alex 12-22, Owner -
15: Bea 10.30-21, Dani 10.30-17, Grace 16-24, Alex 17-24
16: Fiona 10.30-21, Dani 10.30-21, Alex 17-24, Owner 21-24
17: Bea 10.30-21, Grace 16-24, Alex 18-24
18: Bea 10.30-21.30, Dani 10.30-21, Grace 16-24, Owner -
19: Bea 10.30-21, Grace 10.30-21, Chris 11.30-22, Alex 16-24, Julia 17-24
20: Dani 11-21, Grace 15-24, Alex 17-23, Julia 16-24
21: Fiona 11-16, Dani 11-21, Alex 12-22, Owner -
22: Bea 10.30-21, Dani 10.30-17, Grace 16-24, Alex 17-24
23: Fiona 10.30-21, Dani 10.30-21, Alex 17-24, Owner 21-24
24: Bea -, Grace 16-24, Chris 18-24
25: Bea 10.30-21.30, Dani 10.30-21, Grace 16-24, Owner -
26: Bea 10.30-21, Grace 10.30-21, Chris 11.30-22, Alex 16-24, Julia 17-24
27: Dani 11-21, Grace 15-24, Alex 17-23, Julia 16-24
28: Fiona 11-16, Dani 11-21, Alex 12-22, Owner -`;
function expected(text, month) {
  const t = (s) => { const [h, m = "00"] = s.split("."); return `${h === "24" ? "00" : h.padStart(2, "0")}:${m}`; };
  const shifts = [], noTime = [];
  for (const line of text.split("\n")) {
    const [d, rest] = line.split(": ");
    for (const x of rest.split(", ")) {
      const [name, time] = x.split(" "), date = `${month}-${d.padStart(2, "0")}`;
      if (time === "-") noTime.push(`${date} ${name}`);
      else { const [a, b] = time.split("-"); shifts.push(`${date} ${name} ${t(a)} ${t(b)}`); }
    }
  }
  return { shifts: shifts.sort(), noTime: noTime.sort() };
}
const flat = (r) => ({
  shifts: r.shifts.map((s) => `${s.date} ${s.name} ${s.start} ${s.end}`).sort(),
  noTime: r.noTime.map((s) => `${s.date} ${s.name}`).sort(),
});

test("the sample roster: every shift and every name without a time", async () => {
  const r = await load("sample-roster.pdf");
  assert.equal(r.month, "2027-02");
  assert.equal(r.shop, "topo");
  assert.deepEqual(r.problems, []);
  assert.deepEqual(flat(r), expected(SAMPLE, "2027-02"));
});

// ---- small made-up pages for things the real rosters don't show ----
const HEAD = ["Maanantai", "Tiistai", "Keskiviikko", "Torstai", "Perjantai", "Lauantai", "Sunnuntai"];
const word = (s, x, y) => ({ s, x, y, w: s.length * 6, h: 12, flat: true });
const page = (title, cells) => [word(title, 5, 900), ...HEAD.map((d, i) => word(d, 100 + i * 150 + 40, 800)), ...cells];
// February 2027 starts on a Monday and has 28 days
const feb = (extra = [], skip = []) => page("Helmikuu 2027 - Shop B", [...Array(28)].flatMap((_, i) => skip.includes(i + 1) ? [] : [word(String(i + 1).padStart(2, "0"), 100 + (i % 7) * 150 + 60, 780 - Math.floor(i / 7) * 150)]).concat(extra));

test("reads the other shop and a two word name", () => {
  const r = parseRoster([feb([word("Grace Lee", 105, 760), word("9.15 – 17.45", 180, 760)])], "x.pdf");
  assert.equal(r.shop, "tolo");
  assert.deepEqual(r.shifts, [{ date: "2027-02-01", name: "Grace Lee", start: "09:15", end: "17:45" }]);
  assert.deepEqual(r.problems, []);
});
test("anything it can't read is reported, never dropped", () => {
  const r = parseRoster([feb([word("Alex", 105, 760), word("17 - 25", 190, 760), word("12 - 18", 340, 760), word("Chris", 405, 760), word("10-", 490, 760)])], "x.pdf");
  assert.deepEqual(r.shifts, []);
  assert.equal(r.problems.length, 3);
  assert.match(r.problems[0], /1\.2\..*17 - 25/);
  assert.match(r.problems[1], /2\.2\..*12 - 18/);
  assert.match(r.problems[2], /3\.2\..*10-/);
});
test("a missing day is reported", () => {
  const r = parseRoster([feb([], [9])], "x.pdf");
  assert.ok(r.problems.some((p) => /9\.2\./.test(p)), r.problems.join());
});
test("a title that doesn't fit the calendar is refused", () => {
  // April 2027 starts on a Thursday, this calendar on a Monday
  const cells = feb().map((w) => (w.s.startsWith("Helmikuu") ? { ...w, s: "Huhtikuu 2027" } : w));
  assert.throws(() => parseRoster([cells], "x.pdf"), /weekday/i);
});
test("other PDFs are refused with a clear message", () => {
  assert.throws(() => parseRoster([[word("Lasku 1234", 10, 10)]], "x.pdf"), /calendar/i);
  assert.throws(() => parseRoster([[]], "x.pdf"), /photo|scan/i);
  assert.throws(() => parseRoster([page("Roster", [])], "x.pdf"), /month/i);
});

test("names: exact and remembered ones match, similar ones are only suggested", () => {
  const people = [{ id: "a", name: "Emil", also: [] }, { id: "n", name: "Fiona", also: ["Fia"] }, { id: "o", name: "Grace Lee", also: [] }, { id: "r", name: "Chris", also: [] }, { id: "p", name: "Ivan", also: [] }, { id: "m", name: "A Alex", also: [] }];
  assert.deepEqual(matchName("chris", people), { id: "r", guess: null });
  assert.deepEqual(matchName("Fia", people), { id: "n", guess: null });
  assert.deepEqual(matchName("Alex", people), { id: "m", guess: null });
  assert.deepEqual(matchName("Emel", people), { id: null, guess: "a" });
  assert.deepEqual(matchName("Lea", people), { id: null, guess: "o" });
  assert.deepEqual(matchName("Beatrice", people), { id: null, guess: null });
  // two people share the name: never pick one silently
  assert.equal(matchName("Chris", [...people, { id: "r2", name: "Chris K", also: [] }]).id, "r");
  assert.equal(matchName("Ali", [{ id: "1", name: "Ali A", also: [] }, { id: "2", name: "Ali B", also: [] }]).id, null);
});
