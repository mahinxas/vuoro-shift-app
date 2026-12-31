// Turns the shifts read from a monthly roster PDF into shifts in Vuoro. Used by /api/vuoro/roster in vuoro.pb.js.
const MAX = 500;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const isTime = (t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

// start and end in minutes on one long line, so shifts that pass midnight compare correctly
function range(s) {
  const [y, m, d] = s.date.split("-").map(Number), [h1, m1] = s.start.split(":").map(Number), [h2, m2] = s.end.split(":").map(Number);
  const day = Date.UTC(y, m - 1, d) / 60000, a = day + h1 * 60 + m1, b = day + h2 * 60 + m2;
  return [a, b <= a ? b + 1440 : b];
}
const overlaps = (x, y) => { const [a, b] = range(x), [c, d] = range(y); return a < d && c < b; };
const same = (x, y) => x.staffId === y.staffId && x.date === y.date && x.start === y.start && x.end === y.end;
const plain = (r) => ({ id: r.id, staffId: r.getString("staffId"), date: r.getString("date"), start: r.getString("start"), end: r.getString("end"), shop: r.getString("shop") });
const names = (u) => { try { const v = JSON.parse(u.getString("roster_names") || "[]"); return Array.isArray(v) ? v : []; } catch (_) { return []; } };

module.exports = {
  allowed(e) {
    return !!e.auth && e.auth.getBool("active") && (e.auth.getString("kind") === "owner" || e.auth.getBool("can_roster"));
  },

  log() {
    return $app.findRecordsByFilter("roster_uploads", "id != ''", "-at", 5, 0).map((r) => {
      let by = "";
      try { by = $app.findRecordById("users", r.getString("by")).getString("name"); } catch (_) {}
      return { by, at: r.getInt("at"), month: r.getString("month"), shop: r.getString("shop"), added: r.getInt("added"), changed: r.getInt("changed"), removed: r.getInt("removed") };
    });
  },

  // body: { shop, month: "2027-01", shifts: [{staffId, date, start, end}], names: {"Al": staffId}, remove: [shiftId], check }
  // With `check` nothing is saved; the answer says what would happen.
  run(e, body) {
    const bad = (m) => { throw new BadRequestError(m); };
    const { shop, month } = body;
    if (shop !== "topo" && shop !== "tolo") bad("Pick the shop.");
    if (typeof month !== "string" || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) bad("The month is missing.");
    if (!Array.isArray(body.shifts) || !body.shifts.length) bad("There are no shifts to assign.");
    if (body.shifts.length > MAX) bad(`Too many shifts for one month (over ${MAX}).`);
    const [y, m] = month.split("-").map(Number), days = new Date(y, m, 0).getDate();
    const first = `${month}-01`, last = `${month}-${pad(days)}`, today = ymd(new Date());

    const people = {};
    $app.findRecordsByFilter("users", "active = true", "", 500, 0).forEach((u) => { people[u.id] = u; });
    const wanted = body.shifts.map((s) => {
      const ok = s && typeof s.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.date) && s.date >= first && s.date <= last && isTime(s.start) && isTime(s.end) && s.start !== s.end;
      if (!ok) bad("One of the shifts has a wrong date or time.");
      if (typeof s.staffId !== "string" || !people[s.staffId]) bad("One of the shifts is for somebody who isn't in the team.");
      return { staffId: s.staffId, date: s.date, start: s.start, end: s.end };
    });
    const called = body.names && typeof body.names === "object" ? Object.keys(body.names).map((n) => [n.trim().slice(0, 80), body.names[n]]).filter(([n]) => n) : [];
    if (called.length > 100 || called.some(([, id]) => typeof id !== "string" || !people[id])) bad("One of the names is for somebody who isn't in the team.");
    const remove = Array.isArray(body.remove) ? body.remove : [];

    let out;
    $app.runInTransaction((tx) => {
      // a day extra on both sides, for shifts that pass midnight
      const from = ymd(new Date(y, m - 1, 0)), to = ymd(new Date(y, m, 1));
      const all = tx.findRecordsByFilter("shifts", "date >= {:from} && date <= {:to}", "date,start", 0, 0, { from, to }).map(plain);
      const here = all.filter((s) => s.shop === shop && s.date >= first && s.date <= last);
      const given = {}; // shifts that moved to somebody else with an approved transfer: shift id -> who had them
      tx.findRecordsByFilter("transfers", "status = 'approved' && at > {:at}", "", 0, 0, { at: new Date(y, m - 1, 1).getTime() - 120 * 864e5 })
        .forEach((t) => { (given[t.getString("shiftId")] = given[t.getString("shiftId")] || []).push(t.getString("fromId")); });

      const used = {}, seen = [];
      const open = []; // shifts from the PDF that aren't in Vuoro yet
      let past = 0, already = 0;
      wanted.forEach((w) => {
        if (seen.some((s) => same(s, w))) return;
        seen.push(w);
        if (w.date < today) { past++; return; }
        const hit = here.find((s) => !used[s.id] && same(s, w))
          || here.find((s) => !used[s.id] && (given[s.id] || []).includes(w.staffId) && same({ ...s, staffId: w.staffId }, w));
        if (hit) { used[hit.id] = true; already++; } else open.push(w);
      });

      const change = [], add = [], clash = [];
      // what each person will be doing: starts with everything that stays, then grows with every accepted shift
      const mine = open.map((w) => { const s = here.find((x) => !used[x.id] && x.staffId === w.staffId && x.date === w.date); if (s) used[s.id] = true; return s; });
      const extra = here.filter((s) => !used[s.id] && s.staffId && s.date >= today);
      const gone = extra.filter((s) => remove.includes(s.id));
      const changing = mine.filter(Boolean).map((s) => s.id);
      const busy = all.filter((s) => s.staffId && !changing.includes(s.id) && !gone.some((g) => g.id === s.id));
      open.forEach((w, i) => {
        const other = busy.find((s) => s.staffId === w.staffId && overlaps(s, w));
        if (other) { clash.push({ ...w, with: { date: other.date, start: other.start, end: other.end, shop: other.shop || shop } }); if (mine[i]) busy.push(mine[i]); return; }
        busy.push({ ...w, shop });
        if (mine[i]) change.push({ ...w, id: mine[i].id, from: { start: mine[i].start, end: mine[i].end } }); else add.push(w);
      });
      out = { add, change, clash, extra, same: already, past, removed: gone.length, done: !body.check };
      if (body.check) return;

      const col = tx.findCollectionByNameOrId("shifts");
      gone.forEach((s) => tx.delete(tx.findRecordById("shifts", s.id)));
      change.forEach((c) => { const r = tx.findRecordById("shifts", c.id); r.set("start", c.start); r.set("end", c.end); tx.save(r); });
      add.forEach((w) => {
        const r = new Record(col);
        ["staffId", "date", "start", "end"].forEach((f) => r.set(f, w[f]));
        r.set("shop", shop);
        r.set("position", people[w.staffId].getString("role") || "Kokki");
        tx.save(r);
      });

      // remember what people are called on the roster, so the next upload asks nothing
      const key = (n) => n.toLowerCase(), changed = {};
      called.forEach(([n, id]) => Object.keys(people).forEach((uid) => {
        const list = changed[uid] || names(people[uid]), has = list.some((x) => key(x) === key(n));
        if (uid === id && !has) changed[uid] = [...list, n].slice(-10);
        if (uid !== id && has) changed[uid] = list.filter((x) => key(x) !== key(n));
      }));
      Object.keys(changed).forEach((uid) => { const u = tx.findRecordById("users", uid); u.set("roster_names", changed[uid]); tx.save(u); });

      if (add.length || change.length || gone.length) {
        const r = new Record(tx.findCollectionByNameOrId("roster_uploads"));
        r.set("by", e.auth.id); r.set("at", Date.now()); r.set("month", month); r.set("shop", shop);
        r.set("added", add.length); r.set("changed", change.length); r.set("removed", gone.length);
        tx.save(r);
      }
    });
    return out;
  },
};
