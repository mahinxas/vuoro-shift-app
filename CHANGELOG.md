# What changed

The newest changes are at the top. All of them run in production.

## 31 December 2026

**Monthly roster from a PDF**
* The owner uploads the Word roster saved as a PDF, and everyone's shifts for the month are assigned in one step.
* The PDF is read on the phone or computer itself. Only the shifts are sent to the server, never the file.
* Every shift is shown for review before anything is saved. Names the app doesn't know are asked once and remembered.
* Uploading a corrected roster changes only the differences. A shift is removed only when the owner ticks the box for it.
* Days that have passed, open shifts, the other shop and approved transfers are left alone.
* The owner can let a worker do the upload. The server checks this right and keeps a log of who uploaded what.

**Month calendar for workers**
* The whole month on one screen, with the start time on each work day.
* Tap a day to see the shift, and tap the shift for the start, end, length and shop.
* A list view, and three numbers at the top: upcoming shifts, open shifts and planned hours.

**Same text size on every phone**
* Some phones showed everything about 20% smaller than others. In portrait, all phones now get the same layout width.
* Larger text and icons, darker grey text and round digits.

**Design review: 25 issues**
* The Clock page shows the next shift and when it starts.
* The missed shift form fills itself in from the schedule.
* Overlapping open shifts can't be claimed, and a claim can be cancelled.
* Requests to the owner are shown as clear cards. Declining a missed shift asks first.
* The phone's Back button closes a window instead of leaving the app.
* Form errors stay until they are fixed.
* Labels, page titles and focus were added for screen readers.
* The full list, measurements and pictures are in [UI and UX testing](docs/ux/ui-ux-testing-2026-12-31.md).

**A second address through Cloudflare**
* Some phones could not open the first address on mobile data. `cloudflare/site/_worker.js` passes requests on to the server from a Cloudflare Pages address.
* A shared key proves which phone a request came from, so wrong codes lock one phone and not everybody.
* Phones with IPv6 are now counted by network, so changing the end of the address doesn't avoid the lock.

**Tests**
* 31 automated tests for reading the PDF, assigning a roster and the second address.
* One more checks that the guide and the server give the same waiting time after wrong codes. The guide said one minute, the server uses five.

## 28 December 2026

**Forgotten clock-outs**
* A shift that is still running at 01:00 ends by itself and gets a note. The shops close at midnight, and overtime is one hour at most.
* Workers can't send in a missed shift that ends after 01:00. The owner still can.
