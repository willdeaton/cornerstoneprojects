# Cornerstone Project Tracker

A project pipeline, active-jobs, notes, and time-tracking dashboard for
**Cornerstone Facility Solutions** (DLOM Group).

Built with Next.js 15 (App Router) + TypeScript, Tailwind CSS, PostgreSQL
(`pg`), SheetJS for Excel import, and Recharts for the dashboard.

## Features

- **Dashboard** — pipeline vs. sold/in-progress, pipeline by customer, and a
  sold-by-status breakdown, with headline KPIs.
- **Open Quotes** — the prospective pipeline. Add quotes manually or **upload a
  weekly Excel/CSV file** (auto-detects Customer / Project / Category / Bid
  Value columns, with a preview before import). Mark a quote **Sold** to turn it
  into a project in one click.
  - **Quote numbers name themselves** — picking a customer with a three-letter
    abbreviation numbers the quote `XXXMMDDYY` (the code, then the issue date):
    `ARH082526`. Change the issue date and the number follows; a second quote
    for the same customer on the same day becomes `…-2`. Typing your own number
    stops the generator, and the field offers the generated one back if you
    want it. A customer with no abbreviation just leaves the field to you.
  - **Supporting documents** — internal reference files (never on the customer
    PDF) live under the quote's Internal Notes & Documents card. Drag them onto
    the drop zone, several at a time, or click to browse — the same uploader a
    project's Files tab uses.
  - **Change history** — every save that changes a quote is kept as a numbered
    version: when, who, and a one-line summary of what moved (the total first,
    then lines added, changed or removed, then the header fields), with the
    field-by-field detail a click away. Open any version and the quote renders
    exactly as it was saved then — the same customer document, downloadable as
    a PDF — so "what did we send them in March?" has an answer. A save that
    changes nothing writes nothing. Quotes older than the history get a
    baseline version of how they stood when tracking began.
  - **Marking a quote sold asks about the PO** — before the job exists, a
    dialog asks whether a purchase order came with the award. **PO received**
    takes the number (and optionally the amount it authorizes and the date);
    **Awaiting PO** flags the job on the billing desk until the number is
    recorded; **No PO** is for a customer who doesn't issue them, and asks
    who to bill — a contact picked from the customer's list, added to it on
    the spot, or typed in when the customer isn't on the books. The answer is
    written with the job in the same transaction. Marking several sold at once
    asks the question for each in turn, and cancelling part-way sells none.
- **Active Projects** — sold work with status (Not Started / In Progress /
  Completed), progress, value, hours logged, and due dates.
- **Project detail** — editable status & progress, **job notes**, and a
  per-job **time clock**. It is tabbed: Overview, Schedule, Billing, Time,
  **Notes & Files** — what was said about the job and the paperwork that came
  with it, since they are looked at in the same visit — and Receipts.
  - **Completing a job completes its schedule** — marking a job **Completed**
    marks every phase on its schedule complete with it, and tells every open
    Schedule and TV board to re-read. A finished job whose phases still read
    "in progress" says two different things about the same week, and it is the
    schedule that the crew, the status board and the history all read. Only
    ever forwards: reopening a job leaves its phases where they are, since
    which phase is actually back in progress isn't something the job's status
    can answer.
  - **Where the job is** — a lifecycle strip under the header (Quoted → Sold →
    Scheduled → In Progress → Completed → Invoiced → Paid → Closed) read off
    the facts the app already keeps, never stored, with the one obvious next
    move as a link ("Plan the schedule", "Bill it on the desk", …). The
    Schedule and Billing tabs each link out to the job's own row on the
    Schedule board and the Billing desk.
  - **The way back** — a job opened from Billing, Schedule or Quotes carries
    where it came from, so "← Back" returns to that page with its tab, filters
    and scroll as they were, instead of to the Projects list.
- **Billing** — the desk between "the work is finished" and "the money is in",
  and a page that stands on its own: **opening a job's row bills it right
  there** — its invoice ledger, its stage decisions, all of it inline — so a
  pass down the queue never leaves the page. **Details** on any row slides the
  whole job in from the side — schedule, billing figures, notes, time,
  receipts, each a link into its tab — without leaving the desk; the same
  panel opens from the Schedule board. A job can be sent straight to its row
  with `/billing?job=<id>` (and to the board with `/schedule?job=<id>`). Marking a job **Completed** stamps
  its completion and puts it on the billing queue; from there it moves itself
  along as the invoices are ticked **Sent** and **Paid**.
  - **The customer's PO, recorded before the billing** — a PO normally arrives
    with the award, weeks before the first invoice, and a job whose PO was never
    written down anywhere is a job that gets billed and then bounced. So it is
    recorded against the **job** — number, what it authorizes, the day it came in
    — from the Purchase Order card on the job's Billing tab or inline on the
    billing desk, and every invoice raised afterwards starts out billed against
    it. A finished job with nothing on file is flagged on the desk before anybody
    raises an invoice, and a job invoiced past what its PO authorizes says so.
    A job billed across two POs still overrides it per invoice — the invoice's
    own PO is the truth for that invoice, and the job's is the default it starts
    from. The card also carries the answer given at the sale: a PO on its way
    reads **Awaiting PO** (and the desk says so, instead of just "none on
    file"), and a customer who doesn't issue them reads **No PO** with the
    contact the invoice goes to — not flagged as waiting on paperwork, because
    it isn't. Either can be changed from the card, with the same choices.
  - **One row per invoice**, carrying everything the desk has to answer for:
    the invoice number, the customer's **PO number**, the **amount billed**,
    the **date it was sent**, whether it has been paid, and the **invoice PDF**
    that went out. Ticking Sent fills in today's date; typing a date is the
    other way of saying it went out. The PDF lives behind the billing gate
    rather than in the job's Files tab — an invoice is A/R paperwork.
  - **Mark billed / mark paid, with no invoicing details** — plenty of work is
    invoiced and collected outside this app, and a queue that demands an invoice
    number and a send date before a finished job can leave it is a queue people
    stop updating. One click marks every invoice on the job sent, or sent and
    paid; a job with nothing raised against it gets one invoice for its contract
    value, with no number and no PDF, billed against the job's PO if one is on
    file. It writes an ordinary invoice row
    rather than a special "billed anyway" flag, so every figure and every stage
    follows from it exactly as if it had been typed — and the ledger is where it
    gets a number later, or gets undone.
  - **Left to bill** — the contract value less what has actually gone out,
    shown on the invoice card as you type, on the job's billing card, and per
    job and desk-wide on the Billing page. An invoice raised but not yet sent
    still counts as left to bill, which is the honest reading.
  - **The stage is derived, never stored** — it falls out of the job's status
    and its invoice rows, so there is no second thing to keep in step. Tick an
    invoice Paid on the project and the job leaves the outstanding queue by
    itself. The stages are **Ready to Bill** (finished, nothing sent) →
    **Invoiced** (out, money still owed) → **Paid**, plus **On Hold** and
    **Closed**.
  - **Aging** — a job is aged from when it was *completed*, not from the end
    date somebody typed for the work. Billing that hasn't gone out is chased in
    days (7 to watch, 14 is late); an invoice that's out is measured against
    normal net-30 terms (30 / 45). Late jobs ring their badge and are counted
    under **Needs Chasing**.
  - **Contract vs. invoiced** — the queue calls out a job billed short of its
    contract value, one billed *over* it (worth checking for a change order),
    and money sitting on an invoice that was raised but never sent.
  - **Change orders** — what a sold job is worth *does* move: extra scope, a
    line deleted, a negotiated credit. Moving it is a deliberate act with a
    required reason and an optional CO number, logged as history, so a job
    answers "why is this worth more than we sold it for?" and the over-billed
    warning above has something to check against. The job shows **sold at** next
    to what it is worth now, and admins and managers are the only ones who can
    move it. A job whose billing has settled — every invoice paid, or signed off
    the desk — is locked: untick Paid, or reopen the billing, and then record the
    change.
  - **On Hold** — a job that shouldn't be chased (retainage, a dispute, a
    customer waiting on paperwork) is parked with a reason, and stops being
    counted late. The reason is required — the point of a hold is that the next
    person through the queue knows why nobody is on it.
  - **Close Out** — signing a job off the billing desk is a deliberate act, not
    something the invoices imply: a fully paid job still wants a final look, and
    a no-charge job closes with nothing raised at all. Closing is allowed with a
    balance outstanding (a write-off has to be able to leave the queue) and the
    page says so rather than blocking it.
  - Admins and managers only — what every customer owes is not an employee's view,
    which is the same line Settings draws. The desk and the job's Billing tab
    render the same components against the same actions, so billing reads and
    behaves identically whichever way you came at it; the job page is still
    there for everything that isn't billing.
- **Schedule** — scheduling is two steps, in two views over the same data.
  **Job Timeline** plans the *work*: each job is a set of phases carrying a
  duration in working days, who does it — our own crew as a headcount, or a
  named subcontractor — and optional links between phases. **Crew Week** then staffs that work: one row
  per employee, one column per day, with the work still to staff sitting above the
  grid as cards, each filed under the column of the week it starts in.
  Weekends and non-working days never count toward a duration and are drawn as
  breaks, so work carrying into the next week reads as separate stretches rather
  than continuous weekend work — until a weekend is deliberately opened up and
  worked.
  - **Plan the work, then staff it** — the timeline never names our own people.
    A phase says "2 people for 4 days", which is a budget of 8 crew-days; the
    crew week spends that budget by booking real people onto real days. The
    budget is a *total*, not a per-day quota, so four people Monday and one
    Friday is a legitimate way to cover a 2-crew, 5-day phase — which is how a
    week usually falls. A day carrying more people than planned is flagged,
    never blocked, and nothing can be booked past the total.
  - **Subcontracted phases** — a sub *is* picked on the timeline, because that's
    when the work is contracted. Mark a phase as a subcontractor's and choose
    them, and they're on site every working day of it: their dates follow the
    phase, so a phase that slips takes them with it and there's nothing to
    re-book. A subcontracted phase can still carry a headcount for the people we
    send alongside them — the supervisor — which the crew week books as usual.
    Subs appear in the crew week (tick "Include subs") with their contracted days
    shown dashed and un-clickable, and the same sub on two different jobs over
    the same days is flagged as a double-booking exactly like an employee.
  - **Staffing a week** — pick a job card, then click the day cells of the
    people working it; the card counts its crew-days down as you go, and cells
    stop offering to book once the phase is full. Drag a card onto a day to book
    that day, or onto somebody's name to put them on every working day of the
    phase on screen. Taking somebody back off is the **×** in the corner of
    their booking — clicking the booking itself opens the job.
  - **A job across several days at once** — with a card picked (or by grabbing a
    booking somebody already has), press and drag sideways along their row: every
    day the drag covers is booked in one pass, as far as the phase's budget goes.
  - **Weekends when they're needed** — Saturday and Sunday stay off the grid
    until you press **Show weekends**, or somebody is already booked on one, so a
    normal fortnight is ten columns wide and nobody reads a weekend into the
    plan. A weekend that is worked is bookable like any other day, ringed amber,
    and shown to the crew on their own schedule. It doesn't eat the weekdays'
    budget either: an extra day of work brings an extra day of crew with it,
    while durations stay measured in working days.
  - **Who has worked a phase** — the phase editor on the timeline carries a
    synopsis of the crew days actually booked: everybody who has been on it with
    their day count and the stretches they worked, then the phase day by day with
    the names on each. Days an edit in progress would push outside the phase are
    called out, because those are the bookings about to be dropped.
  - **One booking, one card** — a run of days somebody works on the same job at
    the same time is drawn as a *single* card across those columns, because it is
    one visit rather than one chip per day: two days on a job that week reads as
    one two-day card, and the card says how many days it covers. A different
    start time on one of the days breaks the run into its own card, since a card
    that spans days is stating one shift for all of them — and so does a week
    boundary, which the grid bands apart anyway. Cards a person has on
    overlapping days stack in lanes, so a two-day job and the half day beside it
    each keep a line of their own.
  - **Job cards** — click a booking on the grid, or a phase's ⋯ above it, and the
    job opens: what was sold (proposal number, service, job, phase, location,
    value), the crew-days it carries and who is on it, the days it runs week by
    week with that person's days marked, the time the crew starts — a different
    time on any individual day, for a 6 AM delivery or a late inspection — the
    notes they read before turning up, and the job's own crew notes. Most of it
    lives here rather than on the timeline because none of it makes sense without
    the days in front of you. Clicking never removes anything: taking somebody
    off a day is the **×** in the corner of the card, and a phase on a finished
    job opens editable but says so — it is the record of a week that has been
    worked, so every change to one is confirmed first.
  - **The Warehouse card** — a card that is always there, beside the "Work to
    staff" heading rather than filed under a week, because warehouse work
    doesn't start in one. Somebody has to load out, take the delivery and put
    the stock away whatever is on site, so the card takes any day of any of our
    own people and never fills up: no customer, no phases, no crew budget. It
    is deliberately not a job — a project invented to hold it would land on the
    billing desk and in the dashboard's counts. Book it exactly like a phase:
    pick it and click days, drag it onto a day, drag it onto a name for every
    working day on screen, or drag sideways along a row. Subs never appear on
    it — they're contracted to a job's phase on the timeline. A warehouse day
    alongside a job isn't counted as a double-booking (loading out in the
    morning and driving to site after is an ordinary day), it carries no start
    time or phase notes of its own, and it isn't part of publishing: there are
    no customer dates to baseline, and the employee sees it on their own week
    as soon as it's saved.
  - **The Site visit card** — the other card that isn't a job: a day at a
    hospital when there's nothing sold to book it under. A walkthrough, a look
    at a leak, a meeting with facilities — real work at a real address, and no
    project, because there's nothing to bill and a project invented to hold it
    would land on the billing desk and in the dashboard's counts. Pick where
    they're going in the **Site visit** strip above the grid — any customer on
    the books, with its address, or type a hospital that isn't one yet — add
    what they're there for, and the card books exactly like every other: drag it
    onto a day, onto a name for every working day on screen, pick it and click
    days, or drag sideways along a row. Our own people only, never on a day
    marked off, and nothing about it publishes or emails: the person sees it on
    their own week, with the address to drive to and the reason, as soon as it's
    saved. Somebody out on one is counted as booked — on the crew week, and on
    the TV board, where they're on the **Site visits today** list rather than
    among the people with nothing on.
  - **Every job on the board** — jobs with nothing scheduled are listed too,
    with their status, so it's obvious which ones haven't been planned yet.
    Each job is its own block: a colour of its own down the left edge and washed
    across its header band, a gutter above it, and its name leading the row — so
    one job can be followed across six weeks of columns without counting rules.
    Expand a job for its phases; collapsed, it still shows the stretch its work
    covers as a single bar in the job's own colour. Each phase row reads either "2 people × 4 days" plus how much of
    that the crew week has covered, or the subcontractor carrying it, and the
    board can be filtered to phases still needing crew.
  - **Whole weeks from Monday** — the Week, 2-Week and 6-Week views always start
    on a Monday and run to a Sunday, with each week's Monday held in a band
    above its days, so the same weekday is always in the same column. The ‹ ›
    arrows move **one week per press** whatever width is on screen, on the
    timeline and the crew week alike: a 6-week view that paged six weeks at a
    time skipped everything in between. **This Week** jumps back to today.
  - **Change reasons** — moving a phase's dates, duration or link *always*
    requires a typed reason, published or not. It's kept in the job's change
    history with an auto-generated summary of what moved ("Start Mar 3 → Mar 5;
    Duration 5 → 7 working days"), readable from the job or the timeline.
    Marking a phase in progress or complete is progress, not a schedule change,
    and needs no reason. Booking crew never needs one either — who turns up is
    exactly what a manager is expected to keep adjusting.
  - **Draft, Save, Publish** — the schedule is a draft while it's being worked
    on. Edits (phases, bookings, start times, crew notes) collect in the browser,
    the board redraws from them at once, and they're written to the database
    every ten seconds or the moment you hit **Save**. Saving emails nobody, so a
    week can be planned and re-planned without anything going out.
    **Publish & Send** is what tells people: it baselines each job's dates as
    the version its crew is working to and emails everyone booked on that work
    their own days — the only schedule email the app sends. The bar above the
    views keeps count of unsaved changes and of the jobs whose dates have moved
    since they were last published, and the publish dialog lists exactly who
    will be emailed before anything is sent. A single job can be published from
    its row on the timeline. After a publish, changes to the headcount, the
    subcontractor, start times and phase notes need a reason too.
  - **Moved work drops stale bookings** — shortening or moving a phase releases
    anyone booked on days it no longer covers, across the whole job, since a
    phase that slips takes everything after it along.
  - **Hard finish date** — a date a job *must* be done by, separate from the due
    date it's aimed at. The schedule warns whenever the planned work runs past
    it, and moving a date that was already promised is recorded with a reason.
  - **On hold** — a job waiting on somebody else (the GC hasn't poured the slab,
    the owner hasn't picked a colour, another trade isn't out of the room) can be
    parked from the timeline, the job's Schedule tab or its Overview. It is
    deliberately *not* a status: the job stays not started or in progress, keeps
    its dates and its phases, and stays on the board and in the counts — a hold
    records that nothing is waiting on **us**. The reason is required and travels
    with it: badged on the timeline block, flagged on the crew week card so
    nobody staffs four people onto work that can't start, and shown on the job
    itself with how long it has been sitting. **Back To Work** releases it.
  - **Correcting a finished job** — page back and finished jobs appear on the
    weeks they ran, drawn back and out of every count of work still to plan or
    staff. They are still editable in both views, because a plan or a record that
    was entered wrong has to be fixable without reopening the whole job — behind
    a confirmation naming the job and what is about to change, and logged with a
    reason like any other schedule change.
  - **Site address & crew notes** — each job carries the full address crews drive
    to (with a directions link) and a **Crew Notes** list — gate codes, parking,
    who to ask for on site — written by managers and read by everyone booked on
    the job.
  - **Double-bookings** — crew is booked a day at a time, so someone running one
    job Monday and Wednesday and another on Tuesday is not a clash. Only days
    genuinely shared between two different jobs are flagged.
  - **Overlapping phases** — a phase can start a set number of working days
    after the previous phase *starts* (start-to-start), instead of waiting for
    it to finish, so a sub can work alongside the crew ahead of them.
  - **Status board (TV)** — `/tv`, the schedule for a screen on the office wall.
    Full-bleed and dark, with no sidebar and nothing to click. It rotates between
    three screens: **today** — every job with somebody on it, the time they
    start, the crew by name, the site address, plus the next day with work,
    who's in the warehouse, who's out on a site visit with no job behind it and
    who isn't booked; the **crew week** — one row per
    person over the fortnight, so "where is everybody" is answered in the shape
    the question comes in, with the days somebody is free left blank; and the
    **job timeline**, the same phase bars the Schedule draws, one row per job
    over the next few weeks. Anything worth interrupting a room for sits across
    the top: a double-booking, a job planned past its hard finish date, crew days
    still to book on work starting within the week.
  - **The same fortnight the Schedule shows** — the board loads the finished
    jobs whose work ran inside the weeks on screen, exactly as the Schedule
    does, so a job completed on Tuesday doesn't take Monday's crew off the wall
    with it. Those phases are history: dimmed, counted out of "still to book",
    and never raising a clash or a hard-finish alert — a day already worked has
    nothing left to resolve.
  - **Reading it from across the room** — every job on today gets a card,
    always: as the day fills up the grid divides and the cards shed the detail
    that stops fitting (the status word, then the address), so nothing is ever
    hidden behind a "+3 more". A phase bar too narrow for its own name is
    labelled in the empty days beside it rather than cut to three letters, and
    the crew week and timeline page through people and jobs rather than
    shrinking them. **Pause** holds the screen you're reading — it's a button on
    the board, the space bar, or simply stepping with the arrows — and a held
    screen is remembered, so a TV that reboots overnight comes back to it.
  - **Left running** — it re-reads the schedule every 90 seconds and whenever the
    tab comes back, rolls itself over at midnight, and keeps the screen awake
    where the browser allows it. The URL carries the settings:
    `/tv?panel=today`, `?panel=crew` or `?panel=timeline` pins one screen,
    `?rotate=40` slows the turnover, `?weeks=6` shows a longer timeline. It's a
    signed-in page like every other — sign the TV in once as a manager or
    admin — and it only ever reads: nothing on it can change a booking. Open it
    from the **TV board** button on the Schedule.
  - **My Schedule** — employees get their own week: one card per day they're
    booked, showing the start time, the job, the address, the phase notes and
    the crew notes, with arrows to step through the weeks. A day in the
    warehouse shows the same way, with no address to drive to; a site visit with
    no job behind it shows with one, plus what they're going for.
- **Time Clock** — crew clock in/out of jobs, a live timer, weekly hours, "my
  recent time," and a live "on the clock now" panel.
- **Users & Auth** — email/password login, sign out, and user management
  (add users, set roles, reset passwords, deactivate). A session left alone
  for **20 minutes** is signed out automatically; a dialog asks "Are you still
  there?" for the last minute, and one click keeps you in. Working in any tab
  of the app counts, and the server ends an idle session on its own, so a
  browser that was simply closed is covered too. (The `/tv` wall board keeps
  its own session alive while it is on screen.) Roles: **admin**,
  **manager**, **employee** — an employee gets the time clock and their own
  schedule, nothing else. User management lives under **Settings → Users**.
  Being scheduled is its own switch there — **Remove from scheduling** keeps
  somebody out of the crew week entirely (an estimator, an office manager,
  anyone who clocks in but isn't crew) without touching their access or their
  time. Days they are already booked on are left exactly where they are, and
  they still show in the crew week while those days stand.
- **View as role** (admins only) — a "View as" switcher in the sidebar lets an
  admin preview the app exactly as a **manager** or **employee** would see it
  (hidden nav, page redirects, and restricted actions all apply). An amber
  banner marks the preview; "Exit preview" or picking **Admin** returns to full
  access. Previewing only ever lowers access — it can never escalate.
- **Settings** (admins & managers) — a tabbed area with **Company** (name,
  address, phone, email, and website shown on customer-facing quote PDFs),
  **Customers**, **Email** (sender identity for automated notifications), and
  **Users**.
- **Customers** — one list of everyone on the books, and one page per customer.
  The list reads like a register: abbreviation, main contact, city and state,
  **region**, the last job finished and the last estimate raised (each with its
  quote number), how many contacts and estimates, and whether the customer is
  active. Region chips across the top count the list and filter it; the
  default view is active customers only, since inactive ones stay listed and
  searchable rather than deleted. Clicking a row opens the customer's card:
  the **company** (name, a **residential** tick, the three-letter
  **abbreviation** new quotes are numbered from, region, street / city / state
  / zip, status, notes), **billing** (a billing address and a site address when
  either differs from the street address — quotes use the billing one, the
  schedule drives to the site one — plus terms, tax code and an out-of-town
  flag), and the **contacts**, one of whom is the **main** contact the list
  shows. A residential customer is always coded `RES` and always sits in the
  Core region; every other abbreviation is unique to its customer.

## Getting started

You need a PostgreSQL database. Point the app at it with `DATABASE_URL`:

```bash
npm install
export DATABASE_URL="postgresql://user:password@localhost:5432/cornerstone"
npm run dev
```

Open http://localhost:3000. The tables are created and **seeded on first run**.
If `DATABASE_URL` is unset, the app falls back to
`postgresql://postgres:postgres@localhost:5432/cornerstone` for local dev.
Connections to non-local hosts use SSL automatically (set `PGSSL=false` to
disable, or `PGSSL=true` to force it); see **Security** below for verifying
the server's certificate.

### Admin login (staging / production)

Set the admin account on the app service with environment variables (see
`.env.example`):

| Variable         | Required | Meaning                                                   |
| ---------------- | -------- | --------------------------------------------------------- |
| `ADMIN_EMAIL`    | yes      | Login email (the username on the sign-in screen)          |
| `ADMIN_PASSWORD` | yes      | Login password: 12+ characters, nothing common            |
| `ADMIN_NAME`     | no       | Display name for the account (default `Administrator`)    |
| `ADMIN_RESET`    | no       | `true` for one boot: force the account back to this password and the admin role (ends its sessions). Unset it afterwards. |

The account is created the first time the app boots against a database that
doesn't have it. After that it is left alone: change the password in the app
(or by the emailed reset link), and the change sticks. `ADMIN_RESET=true` is
the recovery path for the day the only admin is locked out.

### Default logins (local dev only)

Outside production, an empty database gets the demo data and these logins
(`SEED_DEMO_DATA=false` turns that off). In production the demo set is never
seeded unless `SEED_DEMO_DATA=true`; a fresh production database holds exactly
one account, the admin from the variables above.

| Role     | Email                    | Password               |
| -------- | ------------------------ | ---------------------- |
| Admin    | wdeaton@dlomgroup.com    | `cornerstone-dev-2026` |
| Employee | mike@dlomgroup.com       | `welcome-dev-2026`     |
| Employee | dave@dlomgroup.com       | `welcome-dev-2026`     |

Used only when `ADMIN_EMAIL` / `ADMIN_PASSWORD` are not set at first run.

### Security

- **Passwords** are 12+ characters, and the app refuses the common ones and
  anything built from the account's email. Every place a password is set
  applies the same rule.
- **Sign-in is rate limited**: 8 failed attempts lock an account for 15
  minutes, and one address gets 40 attempts in that time. "Forgot password"
  sends at most 3 emails an hour per address, and always looks the same from
  outside, so it can't be used to find out which emails are registered.
- **Idle sessions** end after 20 minutes (see Users & Auth above), and **Sign
  out of all devices** in the sidebar ends every session an account has.
- **Admin accounts are admins' alone to touch.** A manager can add and manage
  employees and other managers, but cannot create an admin, reset an admin's
  password, or change, deactivate or delete an admin account.
- **Uploads are typed from their bytes**, not from the browser's claim. Only
  PDFs, photos, Office documents, CSV and text are kept, and only images and
  PDFs are ever shown in the page; everything else downloads. Files are served
  with `nosniff` and a sandboxing policy.
- **Security headers** on every response: a Content Security Policy that keeps
  scripts, connections and frames to this origin, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy`, and HSTS in production.
- **Activity log** under **Settings → Activity Log**: sign-ins, failed
  attempts, lockouts, password resets and every change to an account, with the
  address it came from.
- **Database TLS** is encrypted to any non-local host; give the app the CA
  (`PGSSL_CA` or `PGSSLROOTCERT`) or set `PGSSL_VERIFY=true` for a publicly
  issued certificate and the server is verified too. Until then the log says
  so at boot. See `.env.example`.
- **No secrets in the database.** The email provider key is read from
  `SENDGRID_API_KEY`; the old SMTP password column is wiped and no longer
  written.

## Production

```bash
npm run build
npm start
```

Runs as a normal Node server, so it can be deployed on any Node host (Railway,
Render, Fly.io, a VPS, etc.).

### Docker / Railway

A `Dockerfile` is included and is the recommended way to deploy. Since the app
talks to PostgreSQL through the pure-JS `pg` driver, no native build toolchain
is needed. Railway auto-detects the `Dockerfile` and uses it; the app listens on
`$PORT` automatically.

**Set `DATABASE_URL`** to your Postgres connection string (Railway → add a
PostgreSQL plugin, then reference its `DATABASE_URL` on the app service), and
**`ADMIN_EMAIL` / `ADMIN_PASSWORD`** for the admin login (see above). The
schema is created and seeded automatically on first connection, and the data
lives in Postgres, so it survives redeploys with no volume to manage. Serverless
platforms (e.g. Vercel) work too, as long as `DATABASE_URL` points at a hosted
Postgres.

```bash
# build & run locally with Docker (pointing at a Postgres you provide)
docker build -t cornerstone .
docker run -p 3000:3000 -e DATABASE_URL="postgresql://user:pass@host:5432/cornerstone" cornerstone
```

To start fresh, drop and recreate the database (or `TRUNCATE` its tables).

## Email notifications

Automated email (sender identity, per-user subscriptions, and the daily
sold-work / completed-jobs digests) is built in.

- **Sender identity** lives in a single settings row, edited under **Settings →
  Email Settings** (`from_name` / `from_email`). The from address must be a
  sender authenticated with your email provider.
- **Transport** is the provider's HTTP API (SendGrid v3 `/mail/send`) — not
  SMTP. The API key is read from the **`SENDGRID_API_KEY`** environment variable
  and is never stored in the database. Nothing is sent unless both the key and a
  `from_email` are set.
- **Who receives what** is controlled per-user with subscription checkboxes in
  the user add/edit forms (Users page). Addresses resolve
  `personal_email → work_email → login email`.
- **Daily digests** are the two subscription emails. Selling a quote or
  completing a job no longer emails anybody on the spot — each one queues an
  event, and once a day the queue goes out as ONE email per kind with a summary
  line and the list behind it:
  - **Sold work** — everything marked sold and converted into a project (single
    or bulk convert), with the total value won.
  - **Completed jobs** — every project whose status was set to *completed*, with
    the total value finished.

  They send from **17:00** in the payroll timezone (`PAYROLL_TZ`, default
  `America/Chicago`); set **`DIGEST_SEND_HOUR`** (0–23) to move that. A digest
  covers everything still unreported, so a day the server was down or email was
  unconfigured is carried into the next one rather than lost, and each row shows
  the day it landed. A day with nothing to report sends nothing.

  Queueing is best-effort: it never blocks the underlying action, and a job
  deleted (or a completed job reopened) before the digest runs is dropped from
  it. Send a test message with `POST /api/test-email`.
- **Monthly backup** is the third subscription email. When a month closes, the
  backup covering it — the same `data.xlsx`, invoice PDFs and project files that
  **Settings → Backup** downloads — goes out as a ZIP to everyone with the
  *Monthly backup* box ticked on the Users page. It sends on the **first
  morning of the new month** (from **06:00** in the payroll timezone; set
  **`BACKUP_SEND_HOUR`** to move it), with a catch-up window through the 7th so
  a server that was down on the 1st still sends the month. A settings-table
  run-lock keyed by the month means it goes out once, whatever the server does.

  The ZIP is attached when it fits the provider's message limit (up to 20 MB
  raw; **`BACKUP_EMAIL_MAX_MB`** lowers that) and otherwise the email links to
  **Settings → Backup** with that month preset. The quote PDFs are only in the
  browser export, since they are rendered from the print layout in the browser;
  every quote and line item is still in the workbook. Admins can send last
  month's backup again at any time from **Settings → Email Settings**.

Email body/HTML content is authored in `src/lib/email/templates.ts`.

## Excel upload format

Any `.xlsx`/`.csv` with a header row works — columns are matched by name. Grab a
starter file from the **Download the template** link in the upload dialog.

- **Quote header** columns: `Customer` (required), `Quote Number`,
  `Project`/`Description`, `Category`, `Date Received`, `Notes`, and optional
  `Tax Rate %` / `Markup %`.
- **Line items & pricing** (optional): add `Item Type`, `Item Description`,
  `Qty`, `Unit`, `Unit Price`, and `Amount` columns to import a full quote
  document. Rows that share the same **Quote Number** roll up into a single
  quote with many line items — repeat the header fields on the first row of each
  quote and leave them blank on the continuation rows.
- **Item Type** is either `Line Item` (customer-facing, shown on the quote PDF,
  priced from `Amount`) or `Pricing` (internal cost worksheet, priced from
  `Qty × Unit Price`, never shown to the customer). A blank type defaults to
  `Line Item`. A quote's bid value is recalculated from its line items.

If a sheet has no line-item columns, each row imports as one simple pipeline
quote, exactly as before (matched on Customer / Project / Category / Bid Value).

## Brand

Colors and logo from the Cornerstone Brand Guidelines — primary green
`#98C73A`, secondary gray `#777777`.
