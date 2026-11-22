# PetProOS architecture map

CP-M3 · Oct 11. Used by [`03-architecture.md`](../03-architecture.md).

```
                       PEOPLE
   Pet owner (client)            Business owner / staff
   phone browser                 phone or laptop browser
        |      ^                        |
        |      | texts                  | logs in
        v      |                        v
 +--------------------------------------------------------------+
 |  VERCEL  (one Next.js app, server-rendered)                  |
 |                                                              |
 |  Public                         Logged in (cookie session)   |
 |  /book?b=<slug>  booking page   /app        Today            |
 |  /embed.js       site widget    /app/...    bookings,        |
 |  /c/<token>      manage link                clients, texts,  |
 |  /n/<token>      session notes              settings, export |
 |                                                              |
 |  Server actions + src/lib  (availability, bookings, jobs,    |
 |  sms, calendar, auth). Every query filters by account_id.    |
 |                                                              |
 |  API routes                                                  |
 |  /api/sms/inbound      <- Twilio (client replies C/X/STOP)   |
 |  /api/cron/tick        <- cron-job.org, every minute         |
 |  /api/google/*         <- Google OAuth (connect calendar)    |
 +--------------------------------------------------------------+
        |  SQL (Transaction pooler, port 6543)     |  HTTPS
        v                                          v
 +---------------------------+     +-----------------------------+
 |  SUPABASE POSTGRES        |     |  OUTSIDE SERVICES           |
 |  us-east-2, one shared DB |     |  Twilio: send texts,        |
 |                           |     |    receive replies          |
 |  accounts  users sessions |     |  Google Calendar: read busy |
 |  staff  calendar_conns    |     |    times, write bookings    |
 |  services  clients  dogs  |     |  cron-job.org: calls tick   |
 |  bookings  session_notes  |     |  Meta Pixel: runs in the    |
 |  jobs  sms_log            |     |    client's browser         |
 |  slot_attempts            |     +-----------------------------+
 +---------------------------+

 On a laptop: same app, `npm run dev`, with PGlite (embedded Postgres in
 .data/) in place of Supabase, and texts logged instead of sent.
```

## One story traced: a client books a groom (S1)

```
1  Client taps the owner's link     browser -> Vercel   GET /book?b=happy-paws
2  Find the business                Vercel -> DB        accounts by slug
3  Work out open times              Vercel -> DB        hours, services, staff, bookings
                                    Vercel -> Google    freeBusy for each staff calendar
                                    (drop slots < min notice or > max days ahead)
4  Page comes back with open times  Vercel -> browser   server-rendered HTML
5  Client picks a time, submits     browser -> Vercel   server action submitBooking
6  Collision check                  Vercel -> DB        insert slot_attempts, wait 1.5s,
                                                        reject if another attempt landed
7  Save it (one transaction)        Vercel -> DB        client (match by phone), dog,
                                                        booking, jobs: confirmation + reminder
                                    (unique index on staff + start time blocks a double book)
8  Put it on the calendar           Vercel -> Google    create event on staff's calendar
9  Show "you're booked"             Vercel -> browser   confirmation page
10 Send the confirmation text       Vercel -> DB        claim job (FOR UPDATE SKIP LOCKED)
   (right after the response)       Vercel -> Twilio    send SMS, write sms_log
11 Reminder 24h before              cron-job.org -> /api/cron/tick -> DB -> Twilio
12 Client replies "C"               Twilio -> /api/sms/inbound -> DB (mark confirmed)
```
