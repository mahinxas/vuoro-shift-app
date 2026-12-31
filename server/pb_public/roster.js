// Reads shifts out of the monthly roster PDF (a Word calendar: weekdays across, names and times in each day).
// The PDF is read on the phone or computer itself. Only the shifts go to the server, never the file.
const MONTHS = ["tammikuu", "helmikuu", "maaliskuu", "huhtikuu", "toukokuu", "kesäkuu", "heinäkuu", "elokuu", "syyskuu", "lokakuu", "marraskuu", "joulukuu"];
const DAYS = ["maanantai", "tiistai", "keskiviikko", "torstai", "perjantai", "lauantai", "sunnuntai"];
const pad = (n) => String(n).padStart(2, "0");
const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** Text of every page with its position. `flat` is false for text that is turned sideways, like the month title. */
export async function readPages(pdfjs, data) {
  const task = pdfjs.getDocument({ data });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, 10); n++) {
      const text = await (await doc.getPage(n)).getTextContent();
      pages.push(text.items.filter((i) => i.str && i.str.trim()).map((i) => {
        const [a, b, , , x, y] = i.transform;
        return { s: i.str, x, y, w: i.width, h: Math.hypot(a, b), flat: Math.abs(b) < 0.01 && a > 0 };
      }));
    }
    return pages;
  } finally { task.destroy(); }
}

/** @returns {{month:string, shop:?string, shifts:Array, noTime:Array, problems:string[]}} */
export function parseRoster(pages, fileName = "") {
  if (!pages.some((p) => p.length)) throw new Error("This PDF has no text in it. It may be a photo or a scan. Export the roster from Word as a PDF and try again.");
  const calendars = pages.map((p) => ({ p, head: header(p) })).filter((x) => x.head);
  if (!calendars.length) throw new Error("This doesn't look like a roster calendar: the weekday names (Maanantai to Sunnuntai) weren't found.");
  if (calendars.length > 1) throw new Error("This PDF has more than one calendar page. Upload one month at a time.");
  const { p, head } = calendars[0];

  const title = p.map((w) => w.s).join(" ").toLowerCase().normalize("NFC");
  const found = [...title.matchAll(new RegExp(`(${MONTHS.join("|")})\\s*(20\\d\\d)`, "g"))];
  if (!found.length) throw new Error("The month wasn't found. The title should say, for example, \"Tammikuu 2027\".");
  const year = +found[0][2], month = MONTHS.indexOf(found[0][1]);
  const shop = findShop(title) || findShop(fileName.toLowerCase().normalize("NFC"));

  const days = [], cells = [], problems = [];
  for (const row of rows(p.filter((w) => w.flat && w.y < head.y - head.h / 2))) {
    let last = null; // the name that a time further right belongs to
    for (const g of groups(row)) {
      if (g.name) {
        // names start at the left edge of a cell, so they belong to the first weekday whose middle is further right
        const col = head.mid.findIndex((m) => m > g.x);
        last = { col: col < 0 ? 6 : col, y: g.y, name: g.s.replace(/[\s:.,;*]+$/, ""), time: null };
        cells.push(last);
      } else if (/^\d{1,2}$/.test(g.s)) {
        const mid = g.x + g.w / 2, col = nearest(head.mid, mid);
        if (last && last.col === col && !last.time) last.time = g.s; // "Alex 17": half a time, reported below
        else days.push({ col, y: g.y, day: +g.s });
      } else if (!/^[-–—]+$/.test(g.s)) {
        // times end at the right edge, so they belong to the last weekday whose middle is further left
        const right = g.x + g.w, col = Math.max(0, head.mid.findLastIndex((m) => m < right));
        if (last && last.col === col && !last.time) last.time = g.s;
        else cells.push({ col, y: g.y, name: "", time: g.s });
      }
    }
  }

  const inMonth = new Date(year, month + 1, 0).getDate();
  const wrong = days.filter((d) => d.day < 1 || d.day > inMonth || (new Date(year, month, d.day).getDay() + 6) % 7 !== d.col);
  if (wrong.length) throw new Error(`The dates don't fit ${found[0][0]}: day ${wrong[0].day} is under the wrong weekday. Check the month in the title.`);
  for (let d = 1; d <= inMonth; d++) {
    const n = days.filter((x) => x.day === d).length;
    if (n !== 1) problems.push(`${d}.${month + 1}.: this day was ${n ? "found more than once" : "not found"} in the PDF`);
  }

  const shifts = [], noTime = [];
  for (const c of cells) {
    const day = days.filter((d) => d.col === c.col && d.y > c.y).sort((a, b) => a.y - b.y)[0];
    const text = [c.name, c.time].filter(Boolean).join(" ");
    if (!day) { problems.push(`Text outside the days: "${text}"`); continue; }
    const date = `${year}-${pad(month + 1)}-${pad(day.day)}`;
    if (c.name && !c.time) { noTime.push({ date, name: c.name }); continue; }
    const t = parseTime(c.time);
    if (!c.name || !t) { problems.push(`${day.day}.${month + 1}.: couldn't read "${text}"`); continue; }
    shifts.push({ date, name: c.name, ...t });
  }
  const order = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  return { month: `${year}-${pad(month + 1)}`, shop, shifts: shifts.sort(order), noTime: noTime.sort(order), problems };
}

// change these to what your roster calls the shops
function findShop(s) { return /shop\s*a\b/.test(s) ? "topo" : /shop\s*b\b/.test(s) ? "tolo" : null; }
function nearest(list, v) { return list.reduce((best, m, i) => (Math.abs(m - v) < Math.abs(list[best] - v) ? i : best), 0); }

// "10.30 - 21" -> 10:30 to 21:00. Midnight is written 24 on the roster and 00:00 in Vuoro.
function parseTime(s) {
  const m = /^(\d{1,2})(?:[.:](\d{2}))?\s*[-–—]\s*(\d{1,2})(?:[.:](\d{2}))?$/.exec(s || "");
  if (!m) return null;
  const [h1, m1, h2, m2] = [+m[1], +(m[2] || 0), +m[3], +(m[4] || 0)];
  if (h1 > 23 || h2 > 24 || m1 > 59 || m2 > 59 || (h2 === 24 && m2)) return null;
  const start = `${pad(h1)}:${pad(m1)}`, end = `${pad(h2 % 24)}:${pad(m2)}`;
  return start === end ? null : { start, end };
}

// the row with all seven weekday names, and the middle of each column
function header(p) {
  for (const row of rows(p.filter((w) => w.flat))) {
    const hit = DAYS.map((d) => row.find((w) => w.s.trim().toLowerCase() === d));
    if (hit.every(Boolean)) return { y: hit[0].y, h: hit[0].h, mid: hit.map((w) => w.x + w.w / 2) };
  }
  return null;
}

// words on the same line, top to bottom and left to right
function rows(words) {
  const out = [];
  for (const w of [...words].sort((a, b) => b.y - a.y)) {
    const r = out[out.length - 1];
    if (r && Math.abs(r.y - w.y) < w.h * 0.45) r.words.push(w); else out.push({ y: w.y, words: [w] });
  }
  return out.map((r) => r.words.sort((a, b) => a.x - b.x));
}

// Splits a line into names and times. Word can store "Julia 10.30 - 21" as one piece or as several.
function groups(row) {
  const words = row.flatMap((w) => {
    const each = w.w / w.s.length;
    return [...w.s.matchAll(/\S+/g)].map((m) => ({ s: m[0], x: w.x + m.index * each, w: m[0].length * each, h: w.h, y: w.y }));
  });
  const out = [];
  for (const w of words) {
    const name = /\p{L}/u.test(w.s), g = out[out.length - 1];
    const gap = g ? w.x - (g.x + g.w) : Infinity;
    if (g && g.name === name && gap < w.h * (name ? 0.7 : 1.5)) { g.s += " " + w.s; g.w = w.x + w.w - g.x; }
    else out.push({ ...w, name });
  }
  return out;
}

function distance(a, b) {
  let row = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

/** Who a roster name is. A sure match gives `id`; a similar name is only a `guess` that a person must confirm. */
export function matchName(name, people) {
  const n = plain(name);
  const exact = people.filter((p) => plain(p.name) === n || p.also.some((a) => plain(a) === n));
  if (exact.length) return { id: exact.length === 1 ? exact[0].id : null, guess: null };
  const part = people.filter((p) => plain(p.name).split(" ").includes(n));
  if (part.length) return { id: part.length === 1 ? part[0].id : null, guess: null };
  const near = people.map((p) => ({ id: p.id, d: Math.min(...[p.name, ...p.also].flatMap((x) => [plain(x), ...plain(x).split(" ")]).map((x) => distance(n, x))) }))
    .filter((x) => x.d <= 2 && x.d < n.length / 1.5).sort((a, b) => a.d - b.d);
  return { id: null, guess: near.length && (near.length === 1 || near[0].d < near[1].d) ? near[0].id : null };
}
