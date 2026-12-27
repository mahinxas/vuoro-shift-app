const HOUR = 3600000, DAY = 24 * HOUR;
const MAX_LOG = 3000;

module.exports = {
  // 4-digit codes are stored only as an HMAC with a server secret, so the database alone doesn't reveal them
  hmac(pin) {
    const secret = $os.getenv("PIN_SECRET");
    if (!secret) throw new InternalServerError("PIN_SECRET is not set on the server.");
    return $security.hs256(String(pin), secret);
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
