# Vuoro: clock in / clock out — flow map, audit and screen states

*2026-11-26 · Clock screen of https://your-vuoro-address.example*

**Product:** mobile web app (installable) for restaurant staff at Shop A and Shop B.
**Users:** 9 workers (Kokki, Kuljetus) on their own phones, often one-handed at the counter or by the
delivery car; The owner approves and pays.
**Constraints:** one-handed use, fast (start of a busy shift), WCAG 2.2 AA, English UI, no breaks tracked.
**Task mapped:** start and end a shift, including recovery when it goes wrong.

---

## 1. Flow map

| # | Screen / state | User action | System response | Edge case → what happens |
|---|---|---|---|---|
| 1 | Home-screen icon → **Clock** (signed in) or **Sign In** | Tap the Vuoro icon | Opens full screen; checks the saved sign-in with the server; shows Clock | Code was changed by the owner → back to Sign In, toast "Signed out". No signal → yellow banner "You're offline…" |
| 2 | **Sign In** keypad | Type 4 digits | Checked on the server; opens Clock on the right person | Wrong code → "Wrong code. Try again." (read out by screen readers). 5 wrong → "Too many wrong codes. Wait a minute…". No signal → "No connection to the server." |
| 3 | **Clock · Off Duty** | Glance at "Today 16:30–22:30, Kokki · Shop B"; tap the other shop only if needed | Shop preselected from today's shift; button reads **Clock In at Shop B** | Picked a shop that isn't today's → hint "Your shift today is at Shop B." No shift today → first shop preselected (still visible on the button) |
| 4 | **Clock · Off Duty** | Tap **Clock In at …** | Button → "Clocking in…" (disabled); server saves its own time; screen → **On Shift**, timer, toast "Clocked in at 16:31 · Shop B" | No signal → stays Off Duty + red note "Not clocked in. Your phone couldn't reach Vuoro…". Double tap → second tap ignored. Already clocked in on another phone → screen refreshes to On Shift |
| 5 | **Clock · On Shift** | Nothing; lock the phone | Timer counts from the server time; data refreshes every 15 s and when reopened | App closed/phone restarted → reopens On Shift with the right time |
| 6 | **Clock · On Shift** | Tap **Clock Out** (dark button, different from Clock In) | **Clock Out** sheet: clocked in, now, worked, shop, optional note | Pocket tap / mis-tap → **Keep Working** or close; nothing saved |
| 7 | **Clock Out** sheet | Add a note if needed, tap **Clock Out** | "Clocking out…"; server saves its time and the note; Off Duty; toast "Clocked out at 22:34 · 6.05 h" | No signal → stays in the sheet, "Still clocked in. Your phone couldn't reach Vuoro…", note kept for retry |
| 8 | **Submit Missed Punch** (from Clock) | Shop, date, in, out, note → **Send for Approval** | Saved as Pending; shown in Recent shifts with "Pending"; The owner approves in Pending | Fixing a past shift: tap it in Recent shifts → same form; the original stays until approved |

## 2. Friction, cognitive load and accessibility risks

| Risk | Type | Status |
|---|---|---|
| Clock Out appeared exactly where Clock In was: a double tap started and ended a shift, and workers can't undo it themselves | Friction / error | **Fixed**: confirm sheet; dark Clock Out button looks different from green Clock In |
| Screen said "On Shift" before the server saved it, then silently flipped back with no signal | Error / trust | **Fixed**: waits for the server; clear "Not clocked in" / "Still clocked in" |
| Shop chosen by a small chip; easy to clock in at the wrong shop | Cognitive load | **Fixed**: the button names the shop; hint when it differs from today's shift |
| White on brand green #009841 = 3.8:1 on every primary button and badge (AA needs 4.5:1) | Accessibility (1.4.3) | **Fixed**: buttons and badges use #007A34 = 5.5:1; #009841 kept for accents (3:1 is enough for non-text) |
| Grey #A1A1AA for "Off" days and footer = 2.6:1 | Accessibility (1.4.3) | **Fixed**: #71717A = 4.8:1 |
| PIN errors were only visual | Accessibility (4.1.3) | **Fixed**: message is a live status region |
| No consistent keyboard focus style | Accessibility (2.4.7 / 2.4.11) | **Fixed**: 2px dark focus outline on all controls |
| Shift note field sat on screen for the whole shift | Cognitive load | **Fixed**: asked for once, at clock-out |
| Trackpad two-finger swipe slid / bounced the whole page (browser back gesture, overscroll) | Friction (laptop) | **Fixed**: overscroll disabled for the page; the calendar and tables scroll sideways without triggering it |
| Forgotten clock-out turns into a 20-hour shift until the owner notices | Error | **Open**: see section 5 |
| Shared shop phone left signed in → next person clocks in as the previous one | Error / privacy | **Open (low)**: workers use their own phones; guide says Sign Out on shared phones |

## 3. Audit (usability + accessibility), top 3 by severity

1. **Accidental clock-out (high).** Wrong hours go straight into pay, the worker can't fix it without
   the owner, and it happens at the busiest moment (start of a shift).
   *Fix:* confirm sheet with times and worked duration; Clock Out styled dark so it never looks like
   Clock In; note moved into the sheet.
2. **Actions that looked saved but weren't (high).** A worker in a basement kitchen with no signal saw
   "Clocked in", then the screen reverted after a few seconds without them noticing — no record of the shift.
   *Fix:* the button shows "Clocking in…" until the server answers; failures say what didn't happen and
   what to do ("Not clocked in… try again"); offline banner at the top.
3. **Primary buttons fail AA contrast (high, every screen).** 3.8:1 white-on-green is hard to read in
   daylight at the delivery car or under shop lighting.
   *Fix:* #007A34 for filled buttons and badges (5.5:1), brand green kept for the active tab line,
   totals and the status dot.

**Layout / hierarchy / spacing / copy changes**
- Status card order: state pill → timer → one line of context (today's shift or "since 16:31") →
  shop choice → one primary button → error note. One primary action per state.
- Secondary actions (Missed Punch, My Hours) stay below the card in a quieter tier.
- Copy: active, concrete, no blame: "Clock In at Shop B", "Clocking in…", "Not clocked in. Your
  phone couldn't reach Vuoro. Check your connection and try again.", "Keep Working",
  "Your finished shifts will show here."

**Edge cases and breakpoints checked**
- 375 px phone: card, chips and buttons fit; shop names don't wrap the button.
- Notch phones in full-screen mode: header padded by the safe area.
- Desktop: no horizontal overflow on any screen (measured); calendar scrolls inside its own frame.
- Toasts move to the top while a sheet is open, so they never cover the note field.
- Server clock decides times; phone clock errors can't change hours.

## 4. Clock screen states

| State | What the worker sees |
|---|---|
| Off Duty | Grey pill, 00:00:00, today's/next shift, shop chips, green **Clock In at {shop}** |
| Loading | Same, button "Clocking in…" disabled |
| On Shift | Green dot pill, live timer, "At Shop B since 16:31", dark **Clock Out** |
| Confirm | Sheet: clocked in / now / worked / shop, optional note, **Clock Out**, **Keep Working** |
| Error | Red note under the button (or in the sheet): what didn't happen + what to do |
| Offline | Yellow banner under the header until the phone is back online |
| Empty | "No upcoming shifts." in the card; "Your finished shifts will show here." in Recent shifts |

Visual system: off-white #FAFAF9 / white surfaces (≈60%), charcoal and grey text (≈30%), brand
green for the one primary action and status (≈10%); 1px #E4E4E7 hairlines instead of shadows;
tabular numbers for all times; spacing mostly on an 8 px rhythm (some 10/14 px insets remain).

## 5. Recommended next

- **Forgotten clock-out guard:** flag punches longer than 12 h in the owner's Pending list and remind the
  worker on their next sign-in, so a forgotten clock-out doesn't become a 20-hour shift in pay.
- **Finnish language** if any worker prefers it (UI text is centralised enough to translate).
