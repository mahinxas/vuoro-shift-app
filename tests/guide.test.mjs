// The guide must tell the same waiting time after wrong codes as the server really uses.
// Run: node --test tests/guide.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (f) => readFileSync(path.join(root, "server", f), "utf8");

test("the guide gives the server's limit for wrong codes", () => {
  const util = read("pb_hooks/vuoro_util.js"), guide = read("pb_public/guide.html");
  const tries = /s\.fails >= (\d+)/.exec(util)?.[1], minutes = /Math\.min\((\d+) \* 60000 \* Math\.pow\(2/.exec(util)?.[1];
  assert.ok(tries && minutes, "the limit was not found in vuoro_util.js");
  assert.match(guide, new RegExp(`${tries} wrong codes in a row[^<]*\\b${minutes} minutes`));
});
