# Vuoro: UI and UX testing

*31 December 2026. Tested version: the production app of the same day.*

Vuoro is a web app where restaurant staff clock in, see their shifts and swap them, and where the owner plans shifts and approves hours. This document records how the interface was tested, what was wrong, what was fixed and what is still open.

All names, shops and shifts in the text and pictures are made up. The code in this public repo is an older copy, so some screens shown here are not in it yet.

## Result

| | |
|---|---|
| Screens reviewed | 25 (21 on a phone, 4 on a computer) |
| Issues found in the design review | 25 |
| Fixed | 24 |
| Partly fixed | 1 (too much bold text, see issue 25) |
| Interface checks after the fixes | 50 of 50 pass |
| First complete run | 48 of 50 passed. Sign-in did not fit on two small phones and was fixed |
| Tested with real users | One: the developer, who also works in the shop. See [Limits](#limits) |

## How it was tested

1. **Real use.** The developer used the app on his own Android phone and reported what felt wrong (round 1).
2. **Design review.** Every main screen was opened with realistic data and judged against common usability principles, such as preventing errors, showing the current state and keeping words consistent (round 2).
3. **Measurements.** Scripts measured contrast, tap sizes, field labels, headings and page width on all 25 screens, before and after the fixes. The accessibility limits come from WCAG 2.2 level AA.
4. **Task checks.** An automated browser did the real tasks as a worker and as the owner, and compared the screen and the saved data with what was expected.

The review, measurements and automated checks were done with an AI assistant (Claude), directed by the developer. Everything ran on a separate test copy, so no live data was changed.

**Screen sizes**

| Device | Size in CSS pixels | Used for |
|---|---|---|
| Developer's Android phone, Brave browser | 461 x 853 | All phone screens and task checks |
| Small phones | 360 x 640, 360 x 740, 390 x 664 | Sign-in and page width |
| Large phone | 430 x 790 | Sign-in and page width |
| Computer | 1280 x 860 | Four main screens |

## Round 1: real use on a real phone

| Finding | Cause | Fix |
|---|---|---|
| The schedule shows only one week at a time | It was a list of seven days | Month calendar with the start time on each work day, plus a list |
| Text and icons feel too small | The phone reports a screen 461 pixels wide, while many phones report about 360 to 412. The same text came out about 20% smaller | In portrait, every phone now lays the page out 380 pixels wide. Text and icons were also made larger |
| The line under today's date runs into the start time | Underline too close to the text below | Today's date sits in its own small badge |
| The ring around the selected day is cut off | The panel below covered it | More space under the last row |

What the size fix changed on that phone, in physical pixels (the screen is 1084 pixels wide):

| | Before | After |
|---|---|---|
| Dates in the calendar | 38 | 48 |
| Start times | 26 | 34 |
| Menu labels | 28 | 37 |
| Menu icons | 52 | 74 |

**Lesson:** the first calendar was tested at the wrong width, so the problem only showed up on the real phone. The real size is now part of every check.

![Schedule before and after](images/01-schedule.png)

## Round 2: design review

### High: can cause a wrong shift or wrong hours

| # | Who | Issue | Fix |
|---|---|---|---|
| 1 | Owner | The shift list was 470 pixels wide on a 380 pixel screen, so names were cut off | Rows fit the screen, with the name above the position and shop |
| 2 | Owner | In Pending, shift details were squeezed into a narrow column beside three buttons | One card per request, buttons below the details |
| 3 | Owner | Assign Shift picked the first worker by itself | Nobody is picked. Saving without a person shows an error |
| 4 | Worker | The missed shift form started with invented times (16:30 to 22:30) | Filled in from the planned shift that has no clock-in. Otherwise the times are empty |
| 5 | Owner | A floating button covered shifts | The button moved above the schedule |
| 6 | Owner | The week calendar opened on Monday and hid today on a phone | It opens on today and keeps its place after a refresh |
| 7 | Worker | A worker could try to claim a shift that overlaps their own, and could not undo a claim | Overlapping shifts say "You're working". Claims can be cancelled |
| 8 | Worker | A shift could be offered to a coworker who already works at that time | Busy coworkers are marked and cannot be picked |
| 9 | Owner | Declining a missed shift deleted it without asking | The app asks first |

### Medium: slows people down

| # | Who | Issue | Fix |
|---|---|---|---|
| 10 | Worker | The largest text on the Clock page was 00:00:00 while off duty | The next shift is shown large, with the time left until it starts |
| 11 | All | The phone's Back button left the app when a window was open | Back closes the window |
| 12 | All | Sign-in was 766 pixels tall on a 704 pixel screen | Fits on one screen at all five tested phone sizes |
| 13 | All | Form errors disappeared after 2 seconds | Errors stay in the form |
| 14 | Worker | Three links on the Clock page led to the same Hours page | The extra button is gone |
| 15 | All | Unclear words: "punch", "This counter", "PDF for Manager" | "Missed shift", "Clock in at", "Download Timesheet (PDF)" |
| 16 | All | Hours listed the oldest shift first | Newest first. The PDF still runs from the first to the last day |
| 17 | Owner | In long forms the main button was below the screen | The button stays visible at the bottom |
| 18 | Owner | Three similar buttons in the transfer window, two without a gap | Two buttons that say what happens: "Give to Chris", "Keep with Dani" |
| 19 | Owner | Remove Worker looked like a normal button | Red text |
| 20 | Owner | The hint in the login code field was cut off | Smaller hint text that fits |

### Low: look and accessibility

| # | Who | Issue | Fix |
|---|---|---|---|
| 21 | All | The Notes column on a computer turned yellow. This was a bug from an update earlier the same day | Style renamed so it no longer reaches the table |
| 22 | All | Zeros with a line through them were hard to read | Normal round digits |
| 23 | All | Form fields had no names, pages had no title and windows were not announced as windows (WCAG 1.3.1, 4.1.2) | Labels, page titles and window roles added. Focus moves into a window and back |
| 24 | All | A help link 19 pixels high (WCAG 2.5.8 asks for 24) and white text on green at 3.73:1 (WCAG 1.4.3 asks for 4.5:1, or 3:1 for large text) | Larger tap areas. The text is now large and bold |
| 25 | All | Capital headings, too much bold text and unneeded text | **Partly fixed.** Capital headings and extra text are gone, but the share of bold text did not go down |

## Measurements

Counted by script on the same 25 screens before and after round 2.

| | Before | After |
|---|---|---|
| Screens with text below the contrast limit | 6 | 0 |
| Form fields without a name | 13 | 0 |
| Screens without a page title | 22 | 0 |
| Screens wider than the display | 1 | 0 |
| Screens with something smaller than 24 pixels to tap | 25 | 1 |
| Height of sign-in on a 704 pixel screen | 766 | 704 |
| Average share of bold text | 50% | 50% |

The one small target left is a 20 pixel checkbox. Its whole label can be tapped too.

## Test cases

All cases below pass. "Saved" means the test also checked the record in the database.

### Worker

| ID | Task | Expected |
|---|---|---|
| W1 | Open Clock while off duty | The next shift is shown with its time |
| W2 | Open Add Missed Shift after missing a planned shift | Date, shop and times are filled in from the schedule |
| W3 | Open a window | The page behind cannot be used or scrolled, and focus is in the window |
| W4 | Press Back with a window open | The window closes and the app stays open |
| W5 | Close a window | Focus returns to the button that opened it |
| W6 | Press Escape | The window closes |
| W7 | Press Back on another tab | The app goes to Clock |
| W8 | Send a missed shift without a start time | The error is still visible after 3.5 seconds |
| W9 | Send a complete missed shift | Saved as pending, at the right shop |
| W10 | Open the form again with nothing missed | The times are empty |
| W11 | Look at an open shift that overlaps an own shift | No Claim button, and the reason is shown |
| W12 | Look at the number on Open Shifts | Counts only shifts the worker can take |
| W13 | Claim a shift | Saved, and shown as waiting for the owner |
| W14 | Cancel the claim | Saved as cancelled, and the shift can be claimed again |
| W15 | Transfer a shift | A coworker who already works then cannot be picked |
| W16 | Send a transfer without choosing anyone | The form asks to pick someone |
| W17 | Send a transfer to a free coworker | Saved with the right person |
| W18 | Clock in | The timer runs on one line |
| W19 | Clock out | The state changes to Off Duty |

### Owner

| ID | Task | Expected |
|---|---|---|
| O1 | Open the team schedule on a phone for the first time | The list opens and nothing is wider than the screen |
| O2 | Read the list | No shop name is cut off |
| O3 | Open the week calendar | Today is fully visible |
| O4 | Let the page refresh | The calendar keeps its place |
| O5 | Open Assign Shift | Nobody is picked in advance |
| O6 | Look for the main button | Visible without scrolling |
| O7 | Assign without a person | An error is shown and nothing is saved |
| O8 | Assign to a worker | Saved |
| O9 | Open Pending with six requests | Date and time fit on one line on every card |
| O10 | Approve a claim | Saved, and the worker has the shift |
| O11 | Change a transfer | The button names who gets the shift |
| O12 | Pick someone else | The button text follows |
| O13 | Confirm the change | Saved with the new person |
| O14 | Approve a missed shift | Saved, and it counts |
| O15 | Decline a missed shift | The app asks first, then removes it |
| O16 | Handle every request | A short message says nothing is waiting |
| O17 | Add a worker without a name | An error is shown |
| O18 | Add a worker | The code is shown once and the worker is in the list |
| O19 | Open a worker's hours | The newest shift is first |
| O20 | Download the timesheet | The PDF runs from the first to the last shift of the month |

### Screen sizes and errors

| ID | Check | Sizes |
|---|---|---|
| S1 to S5 | Sign-in fits on one screen | 461 x 853, 360 x 640, 360 x 740, 390 x 664, 430 x 790 |
| S6 to S10 | No worker page is wider than the screen | The same five |
| S11 | No script errors during the worker and owner tasks | 461 x 853 |

## Before and after

**Clock**

![Clock before and after](images/02-clock.png)

**Missed shift**

![Missed shift form before and after](images/03-missed-shift.png)

**Open Shifts**

![Open Shifts before and after](images/04-open-shifts.png)

**Team schedule (owner)**

![Team schedule list before and after](images/05-team-list.png)

**Pending (owner)**

![Pending requests before and after](images/06-pending.png)

**Assign Shift (owner)**

![Assign Shift before and after](images/07-assign-shift.png)

**Sign-in**

![Sign-in before and after](images/08-sign-in.png)

## Limits

* Apart from the developer, no staff member or owner has tested this version yet.
* The automated checks ran in Chromium with simulated phone sizes. Safari on iPhone was not tested.
* No screen reader was used. Labels and roles were checked by script only.
* The app is in English. How well it works for staff who read other languages better was not tested.

## Next: a short test with staff

Ask three workers and the owner to do these tasks on their own phones. Watch without helping, and write down where they stop or tap the wrong thing.

| Who | Task | Goal |
|---|---|---|
| Worker | Clock in, then clock out | Done without help |
| Worker | Find out when you work next Friday | Under 10 seconds |
| Worker | You forgot to clock in yesterday. Fix it | Sent with the right times |
| Worker | You can't work on Saturday. Give the shift to someone | Sent to a free coworker |
| Owner | Approve one request and decline another | Right request each time |
| Owner | Assign a shift for tomorrow | Right person, shop and time |

Also open:

* Reduce the bold text (issue 25).
* Tell workers when the owner approves or declines something. Today they have to open the app to see it.
