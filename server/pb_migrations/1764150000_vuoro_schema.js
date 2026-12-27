/// <reference path="../pb_data/types.d.ts" />
// Vuoro schema: workers/owner (users), shifts, punches, transfers.
// Access rules: the owner can do everything; workers can read the schedule and
// names, and only touch their own punches and transfers. pb_hooks/vuoro.pb.js adds
// the checks a rule cannot express (server clock times, PIN hashing, allowed edits).

const OWNER = '@request.auth.kind = "owner"';
const AUTHED = '@request.auth.id != ""';

migrate((app) => {
  // ---- users: owner + workers, sign in only with a 4-digit code ----
  const users = app.findCollectionByNameOrId("users");
  users.fields.add(new TextField({ name: "name", required: true, max: 80 }));
  users.fields.add(new SelectField({ name: "kind", required: true, maxSelect: 1, values: ["owner", "worker"] }));
  users.fields.add(new SelectField({ name: "role", maxSelect: 1, values: ["Kokki", "Kuljetus"] }));
  users.fields.add(new BoolField({ name: "active" }));
  users.fields.add(new TextField({ name: "pin_hmac", hidden: true }));
  users.fields.add(new BoolField({ name: "has_pin" }));
  users.listRule = AUTHED;
  users.viewRule = AUTHED;
  users.createRule = OWNER;
  users.updateRule = OWNER;
  users.deleteRule = null; // nobody deletes people; "Remove worker" sets active = false
  users.passwordAuth.enabled = false; // the only way in is POST /api/vuoro/pin-login
  users.oauth2.enabled = false;
  users.otp.enabled = false;
  users.mfa.enabled = false;
  app.save(users);

  // ---- shifts ----
  const shifts = new Collection({
    type: "base",
    name: "shifts",
    listRule: AUTHED,
    viewRule: AUTHED,
    createRule: OWNER,
    updateRule: OWNER,
    deleteRule: OWNER,
    fields: [
      { name: "staffId", type: "relation", collectionId: users.id, maxSelect: 1, cascadeDelete: false },
      { name: "date", type: "text", required: true, pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      { name: "start", type: "text", required: true, pattern: "^\\d{2}:\\d{2}$" },
      { name: "end", type: "text", required: true, pattern: "^\\d{2}:\\d{2}$" },
      { name: "position", type: "select", required: true, maxSelect: 1, values: ["Kokki", "Kuljetus"] },
      { name: "shop", type: "select", required: true, maxSelect: 1, values: ["topo", "tolo"] },
    ],
    indexes: ["CREATE INDEX idx_shifts_date ON shifts (date)"],
  });
  app.save(shifts);

  // ---- punches (clock in / out records) ----
  const mine = "staffId = @request.auth.id";
  const punches = new Collection({
    type: "base",
    name: "punches",
    listRule: `${OWNER} || ${mine}`,
    viewRule: `${OWNER} || ${mine}`,
    createRule: `${OWNER} || @request.body.staffId = @request.auth.id`,
    updateRule: `${OWNER} || ${mine}`,
    deleteRule: OWNER,
    fields: [
      { name: "staffId", type: "relation", required: true, collectionId: users.id, maxSelect: 1, cascadeDelete: false },
      { name: "shop", type: "select", required: true, maxSelect: 1, values: ["topo", "tolo"] },
      { name: "date", type: "text", required: true, pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      { name: "in", type: "text", required: true },
      { name: "out", type: "text" },
      { name: "note", type: "text", max: 500 },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["ok", "pending"] },
      { name: "missed", type: "bool" },
      { name: "edit", type: "bool" },
      { name: "prev", type: "json" },
    ],
    indexes: ["CREATE INDEX idx_punches_staff ON punches (staffId, date)"],
  });
  app.save(punches);

  // ---- transfers / claims ----
  const transfers = new Collection({
    type: "base",
    name: "transfers",
    listRule: AUTHED,
    viewRule: AUTHED,
    createRule: `${OWNER} || (@request.body.type != "claim" && @request.body.fromId = @request.auth.id) || (@request.body.type = "claim" && @request.body.toId = @request.auth.id)`,
    updateRule: `${OWNER} || fromId = @request.auth.id || toId = @request.auth.id`,
    deleteRule: OWNER,
    fields: [
      { name: "shiftId", type: "relation", required: true, collectionId: shifts.id, maxSelect: 1, cascadeDelete: true },
      { name: "fromId", type: "relation", collectionId: users.id, maxSelect: 1, cascadeDelete: false },
      { name: "toId", type: "relation", collectionId: users.id, maxSelect: 1, cascadeDelete: false },
      { name: "type", type: "select", required: true, maxSelect: 1, values: ["direct", "open", "claim"] },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["pending", "approved", "declined", "cancelled", "closed"] },
      { name: "postId", type: "text" },
      { name: "at", type: "number" },
    ],
  });
  app.save(transfers);

  // ---- the owner account (code from the OWNER_PIN environment variable) and demo workers (no code yet: the owner sets codes in Team) ----
  const secret = $os.getenv("PIN_SECRET");
  if (!secret) throw new Error("PIN_SECRET is not set. Start PocketBase with PIN_SECRET in the environment.");
  const mk = (name, kind, role, pin) => {
    const r = new Record(users);
    r.set("email", `${$security.randomString(12).toLowerCase()}@vuoro.invalid`);
    r.setPassword($security.randomString(40));
    r.set("name", name);
    r.set("kind", kind);
    if (role) r.set("role", role);
    r.set("active", true);
    if (pin) { r.set("pin_hmac", $security.hs256(pin, secret)); r.set("has_pin", true); }
    app.save(r);
  };
  mk("Owner", "owner", "", $os.getenv("OWNER_PIN") || "");
  [
    ["Worker A", "Kokki"], ["Worker B", "Kuljetus"], ["Worker C", "Kokki"],
  ].forEach(([n, r]) => mk(n, "worker", r, ""));
}, (app) => {
  ["transfers", "punches", "shifts"].forEach((n) => app.delete(app.findCollectionByNameOrId(n)));
});
