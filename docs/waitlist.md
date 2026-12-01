# Walk-in waitlist

A queue for guests who walk in when the room is full. The guest follows their place on their own phone: nothing is sent by SMS, WhatsApp or e-mail, and no phone number is collected.

Switch: `waitlist` (off by default). Admin → Setup → Features, or "Switch on" on Admin → Service → Waitlist.

## Who sees what

| Who | Where | What |
|---|---|---|
| Guest | `/waitlist` (door QR) | a first name (30 characters) and a party size; one line saying the entry is deleted within 24 hours |
| Guest | `/waitlist/<token>` | their place ("2 parties ahead of you"), "about N min", the restaurant's name, **Leave the queue**; flips to "Your table is ready, please come to the host" when staff call. en, bs, hr, sr, ar |
| Staff | `/waiter/waitlist`, a link in the waiter phone's and the floor monitor's header (slot `staff.quick-links`) | called parties first (flagged when past the call time, never removed on their own), then the waiting ones in order with time waited and the quote; Call, Seat (with a table number), No-show, Remove, up/down, change the quote, add a party |
| Admin | `/admin/waitlist` | largest party on a phone, call time, queue length, default minutes per party, open only in service hours, pause; the door QR with a printable sign |

## Rules the server enforces (`supabase/migrations/20261230000100_waitlist.sql`, `…200_waitlist_functions.sql`)

- Entries hold a name, a party size and (staff only) a note of 80 characters. Deleted within 24 hours of joining, in any state: a job every 15 minutes (`tirumi-waitlist-purge`, also in `scripts/provision/schedule.sql`) and every call into the waitlist.
- The guest's token is made in the browser (64 hex characters); only its SHA-256 is stored. Nobody reads `waitlist_entries` through the table API; every read is a function that checks the token or the staff role. The same token sent twice is one entry.
- Limits on the public join: one waiting party per device, 6 joins per device per hour, 30 guest joins per restaurant per 10 minutes, the queue length cap, the largest party, only while open (when set).
- Every staff write takes `_idempotency_key` (`idem_begin` / `idem_finish`), writes audit (`waitlist.joined / called / seated / left / no_show / moved / quoted / settings_saved`) and, for the five lifecycle steps, a domain event of the same name. Audit rows, events and stored idempotency answers carry ids, party size, minutes and the table number, never a name or a note.
- Seat only marks the party seated and records the table number; it opens no check.

## The estimate

Parties ahead of you, plus you, times the minutes one party takes, rounded up to 5. The minutes per party are the average time a table stayed occupied over the last 21 days (closed table checks that sold something, 10 minutes to 8 hours) divided by the number of tables, when there are at least 8 such checks; otherwise the restaurant's default (10). Between 3 and 30. Party size is not used. A figure staff type for one party replaces it and counts down. Always worded "about N min".
