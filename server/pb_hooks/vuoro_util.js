const HOUR = 3600000, DAY = 24 * HOUR;
const MAX_LOG = 3000;

module.exports = {
  // 4-digit codes are stored only as an HMAC with a server secret, so the database alone doesn't reveal them
  hmac(pin) {
    const secret = $os.getenv("PIN_SECRET");
    if (!secret) throw new InternalServerError("PIN_SECRET is not set on the server.");
    return $security.hs256(String(pin), secret);
  },
  // One phone or home network has a whole block of IPv6 addresses (/64) and keeps changing between them, so
  // the first half counts as the address. IPv4 addresses are used as they are.
  addr(ip) {
    return ip.includes(":") && !ip.includes(".") ? ip.split(":").slice(0, 4).join(":") + "::/64" : ip;
  },
  // Shops close at 00:00 and overtime is at most 1 hour, so a shift ends by 01:00 at the latest:
  // the first 01:00 (server time, Europe/Helsinki) after clock-in.
  cutoff(inIso) {
    const start = new Date(inIso);
    const end = new Date(start);
    end.setHours(1, 0, 0, 0);
    if (end <= start) end.setDate(end.getDate() + 1);
    return end;
  },
  // Ends a forgotten shift at the cut-off and marks it, so the worker and owner can see and fix it.
  closeAtCutoff(r) {
    const mark = "Auto clock-out (forgot to clock out)";
    const note = String(r.get("note") || "");
    r.set("out", this.cutoff(r.get("in")).toISOString());
    r.set("note", (note ? `${note} | ${mark}` : mark).slice(0, 500));
  },
  autoClockOut(now) {
    const open = $app.findRecordsByFilter("punches", "out = ''", "", 200, 0);
    open.forEach((r) => {
      try {
        if (now < this.cutoff(r.get("in")).getTime()) return;
        this.closeAtCutoff(r);
        $app.save(r);
      } catch (err) {
        console.log("auto clock-out failed for punch " + r.id + ": " + err);
      }
    });
  },
  // Workers' own missed punches and edits follow the same limit; the owner can still record longer shifts.
  checkCutoff(inIso, outIso) {
    if (new Date(outIso) > this.cutoff(inIso)) {
      throw new BadRequestError("A shift can't end after 01:00. If you really worked later, ask the owner.");
    }
  },
  isOwner(e) {
    return !!(e.auth && e.auth.get("kind") === "owner");
  },

  // Brute-force guard for the 4-digit sign-in. Kept in PocketBase's in-memory store.
  guard() {
    const store = $app.store();
    const ipKey = (ip) => "vg_ip_" + ip;
    const knownKey = (ip) => "vg_known_" + ip;
    const getJ = (k, d) => { const v = store.get(k); try { return v ? JSON.parse(v) : d; } catch (_) { return d; } };
    const log = () => getJ("vg_fail_log", []);
    return {
      ipState(ip, now) {
        const s = getJ(ipKey(ip), { fails: 0, level: 0, lockUntil: 0, last: 0 });
        if (now - s.last > DAY) { s.level = 0; s.fails = 0; }
        else if (now - s.last > HOUR) { s.fails = 0; }
        return s;
      },
      isKnown(ip, now) {
        const t = Number(store.get(knownKey(ip)) || 0);
        return !!t && now - t < 30 * DAY;
      },
      unknownCapped(now) {
        const l = log();
        let hour = 0, day = 0;
        for (let i = l.length - 1; i >= 0; i--) {
          const age = now - l[i].t;
          if (age > DAY) break;
          if (l[i].known) continue;
          day++; if (age <= HOUR) hour++;
        }
        return hour >= 30 || day >= 100;
      },
      fail(ip, s, now) {
        s.fails++; s.last = now;
        if (s.fails >= 5) {
          s.level = Math.min(s.level + 1, 6);
          s.lockUntil = now + Math.min(5 * 60000 * Math.pow(2, s.level - 1), 2 * HOUR);
          s.fails = 0;
        }
        store.set(ipKey(ip), JSON.stringify(s));
        const l = log().filter((x) => now - x.t <= DAY);
        l.push({ t: now, known: this.isKnown(ip, now) });
        while (l.length > MAX_LOG) l.shift();
        store.set("vg_fail_log", JSON.stringify(l));
      },
      success(ip, now) {
        store.remove(ipKey(ip));
        store.set(knownKey(ip), String(now));
      },
      summary(now) {
        const l = log();
        let hour = 0, day = 0;
        for (const x of l) { const age = now - x.t; if (age <= DAY) { day++; if (age <= HOUR) hour++; } }
        return { wrongCodesLastHour: hour, wrongCodesLast24h: day, newDevicesPaused: this.unknownCapped(now) };
      },
    };
  },
};
