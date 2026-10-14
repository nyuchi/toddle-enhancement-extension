# Launch plan — Toddle Enhancement Extension

Written to be executed, not admired. Every section says who does what, and the
sentences you can send are written out rather than described.

Distribution is the Chrome Web Store. Install is one click. There is no
download, no `.zip`, no Developer mode — remove those words wherever you find
them, because they are where a teacher gives up.

---

## Now → launch (as of 2 October 2026)

The extension is live on the store (id `ofliokikjmkkdkinbdnadbjjdmkjdjfi`),
0.8.2 is in review, licences sell and deliver themselves, and the launch
content is in draft. Six steps remain, in order:

| #   | Step              | You                                               | Claude                                                   |
| --- | ----------------- | ------------------------------------------------- | -------------------------------------------------------- |
| 1   | 0.8.2 approved    | Click **Publish** in the store dashboard (staged) | —                                                        |
| 2   | Legal pages live  | Merge learning PR #54                             | Keep it green until then                                 |
| 3   | Help centre       | Say go on the drafts                              | Finish and publish the Intercom articles                 |
| 4   | Blog              | Say go on the drafts                              | Publish the Sanity posts                                 |
| 5   | Social            | Approve the drafts                                | Schedule the Buffer/Postiz posts                         |
| 6   | Store screenshots | Upload them in the dashboard                      | Capture fresh masked 0.8.2 shots (store, Sanity, social) |

The owner-side detail, and the housekeeping that does not block launch, is in
[the launch checklist](../launch-checklist.md).

---

## 1. The honest arithmetic, first

Marketing plans go wrong when nobody writes down what success is worth.

|              |                                               |
| ------------ | --------------------------------------------- |
| Individual   | US$5 / year                                   |
| Organisation | US$149.99 / year, one key for the whole staff |
| 100 schools  | ~US$15,000 / year                             |
| 200 schools  | ~US$30,000 / year                             |
| 500 schools  | ~US$75,000 / year                             |

Two conclusions follow, and the whole plan rests on them.

**The organisation tier is the revenue line. The individual tier is a marketing
cost.** At US$5 a year, one support email costs more than the licence earns.
That is fine — but book it as customer acquisition, not income. Its job is to
get the extension into staffrooms so that schools buy the US$149.99 tier.

**This is not a standalone business at these numbers, and it does not need to
be.** It is three things at once: Nyuchi's first recurring revenue line, proof
that Nyuchi ships software international schools will pay for, and a way into
the IT conversation at schools who later need a website, a platform, or
anything else Nyuchi Web Services sells. Judge the launch on all three, not
only the first.

---

## 2. Positioning

One line, everywhere:

> **See your whole gradebook at once — and share your screen without exposing a
> child.**

Two jobs, and the second one is free. Never lead with "browser extension" or
"productivity tool". Lead with the two moments a teacher recognises.

### The three proof points, in this order

1. **It shows you what Toddle hides behind a click.** Every assessment tool —
   rubrics, checklists, scores, comments, learning goals — expanded into one
   column per criterion, every student visible at once.
2. **It conceals student flags with one switch,** across the gradebook, attendance,
   portfolios, submissions and search. So you can project your screen in a
   moderation meeting or a parents' evening.
3. **It sends your students' data precisely nowhere.** Nothing from Toddle
   leaves the browser. No account, no analytics, no telemetry. Its only call
   of its own is a once-a-day check of Nyuchi's signed list of cancelled
   licence keys, carrying no key and no identifier. Your IT lead can read
   every line of the installed package.

Point 3 is not a footnote. In international schools, the person who can kill
this is the data protection lead, and point 3 is what turns them from a blocker
into an advocate. Put it on the page, in the store listing, and in the first
email.

### What never to say

- Never imply Toddle endorses, supplies or partners in this. It is "for Toddle",
  "works with Toddle" — nominative use only.
- Never frame concealing flags as a criticism of Toddle's safeguarding design. It is
  a _projection_ feature: the information is right, the audience is wrong.
- Never promise it cannot break. It rides on an interface Toddle does not
  publish. Saying so out loud is a trust asset, and a school that hears it from
  you first forgives the outage.

---

## 3. Who you are actually selling to

Four people, and only one of them pays.

| Who                                            | What they feel                                  | What converts them                                                 |
| ---------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------ |
| **Teacher** — the user and the advocate        | "I click into a panel for every single student" | The free flag switch, and one screenshot of the expanded grid      |
| **Coordinator** (PYP/MYP/DP, curriculum lead)  | "I cannot moderate a cohort from this view"     | The Excel export, and seeing a whole year group at once            |
| **IT / data protection lead** — the gatekeeper | "What does this extension see?"                 | The privacy page, the permission justifications, "read the source" |
| **Head / business manager** — signs it         | "Is US$149.99 a year worth an argument?"        | It is not worth an argument. That is the point.                    |

The buying unit is the school. The _adopting_ unit is one teacher. Everything
below is about turning the second into the first.

---

## 4. The funnel, as it will really happen

```
free flag switch  →  teacher installs (1 click)
                  →  uses it in a meeting, projector on
                  →  colleague asks "how did you do that?"
                  →  colleague installs
                  →  report season: someone hits the paid wall
                  →  coordinator asks IT to buy it for everyone
                  →  organisation licence
```

Name it plainly: **land with the free feature, expand to the org licence.**

The two moments worth engineering for are the _projector moment_ (a colleague
sees it working, in a room) and _report season_ (the pain is acute and dated).
Time your outreach to the second: the weeks before reports go home are when a
coordinator will act.

---

## 5. How to measure any of this without telemetry

The extension sends nothing from Toddle anywhere. Its only outside calls are
feedback a teacher chooses to send and, for licensed users, the daily
revocation check, which carries no identifier. That is the product's central
promise, and it means
you cannot instrument usage. Do not break the promise to get a
dashboard. Use these proxies instead — all of them already exist.

| Signal                                  | Where it comes from                           | What it tells you                             |
| --------------------------------------- | --------------------------------------------- | --------------------------------------------- |
| Weekly installs                         | Chrome Web Store dashboard                    | Is anything working                           |
| Uninstall rate                          | Chrome Web Store dashboard                    | Whether it broke after a Toddle release       |
| Impressions → installs                  | Chrome Web Store dashboard                    | Whether the listing copy and screenshots work |
| Licence activations                     | Your own key issuance records                 | Actual revenue                                |
| **Activations grouped by email domain** | Same records, sorted by the bit after the `@` | **Which schools to call this week**           |
| Support conversations per 100 installs  | Intercom                                      | Whether it is confusing or broken             |

### The email-domain signal is your growth engine

Every licence key carries the purchaser's email. Sort your buyers by domain.
When three or four people at `@somewhere.edu` have each bought a US$5 licence,
you have found a school that is already using it, already paying, and paying
_more in aggregate than the org tier costs._ That is the warmest sales lead
there is, and it costs nothing to generate.

The email for that moment is in §8. Send it the day the third licence at a
domain activates. Make that a standing rule, not a someday.

---

## 6. Channels, ranked by cost to first customer

**1. The Chrome Web Store itself.** Free, compounding, and the only channel
where people are already looking. Two things matter: the search terms in your
listing, and the first ten reviews.

Put these phrases in the listing's description because they are what people
type: _Toddle gradebook, Toddle rubric, Toddle standards, export Toddle to Excel,
export Toddle to CSV, Toddle gradebook columns, conceal student flags._

**2. Direct outreach to named schools.** Highest conversion for the org tier, by
a long way. Build a list of 30 schools you can reach — start with Zimbabwe and
Southern Africa where Nyuchi has standing, then international schools more
widely. One email each, from §8. Do not buy a list; 30 researched schools beat
3,000 scraped ones.

**3. Search, on your own site.** The queries are low-volume and extremely
high-intent. One page per query, on `learning.nyuchi.com`:

- "how to export Toddle gradebook to Excel" (and to CSV)
- "see all Toddle standards at once"
- "hide student flags in Toddle when sharing screen"
- "Toddle gradebook columns per criterion"

Each page answers the question honestly — including what Toddle can already do
on its own — and mentions the extension where it is genuinely the answer. This
compounds and costs only writing time.

**4. IB and international-educator communities.** Facebook groups (IB Educators,
PYP/MYP teacher groups), LinkedIn, subject-association forums. Most ban
promotion, and rightly. The approach is to be useful for weeks before
mentioning the tool: answer gradebook and assessment questions, then mention it
only where it actually answers the question asked. One promotional post gets you
removed; twenty helpful answers get you recommended by other people, which is
worth more anyway.

**5. Conferences and associations.** ECIS, AISA, IB regional workshops. The
cheap version is not a booth — it is submitting a session on assessment
moderation or on data protection in classroom tooling, and talking to people.
Budget this for quarter two, not launch.

---

## 7. The sequence

### Phase 0 — before anything is public

Nothing here is marketing; it is the launch being possible at all.

- [x] Real licence keypair generated; the real public key is in
      `src/lib/licence.ts` (first `src/licence.js`, then `app/lib/licence.ts`).
- [x] Chrome Web Store listing live — 0.7.1 was the first published version.
- [x] Publishing automated (Chrome Web Store API v2, staged: approval waits
      for you to press Publish).
- [x] Licences on sale as Buy Me a Coffee shop items (US$5 and US$149.99), with
      keys minted and emailed by nyuchi-licence-server at
      `licenses.nyuchi.com` — hardened and redeployed on 2 October 2026.
- [x] Legal pages written and reviewed (learning PR #54, merging once 0.8.2 is
      live).
- [ ] 0.8.2 through review and published — the version teachers should meet
      first.
- [ ] One test purchase made end to end on Buy Me a Coffee, with the key
      emailed and activated.
- [ ] Help centre articles published (drafts being written in Intercom).
- [ ] **Five friendly schools in private beta.** This is the step everyone skips
      and it is the one that decides the launch. You need testimonials, you need
      the first reviews, and you need to find out what breaks before strangers
      do.

### Phase 1 — soft launch, weeks 1–4: stay quiet

Loud launches are for products that cannot break. This one rides on an
undocumented API.

- Store listing refreshed: 0.8.2 published, with its own screenshots.
- The 30 researched schools get the §8 email, in batches of ten so you can fix
  the email between batches.
- Ask every beta user to leave an honest Web Store review. Not a favour — an
  honest one, including what annoyed them.
- Targets: **100 installs, 10 reviews, 10 organisation conversations, 3 paying
  schools.**

### Phase 2 — amplify, weeks 5–12

- The four search pages live.
- LinkedIn launch post (§8), from your own account, not a company page.
- Community presence begun — helpful answers, no pitching.
- The domain-clustering rule running weekly.
- Targets: **500 installs, 15 paying schools, first written case study.**

### Phase 3 — institutional, quarter 2

- Case study from the best beta school, with a named quote.
- Conference session proposal submitted.
- Open the partnership conversation with Toddle (§9) — from a position of
  evidence.

---

## 8. The words to send

Marketing is a weakness you have named, so here are the actual messages. Change
the details, keep the shape.

### 8a. Cold email to a school — to the coordinator, not IT

> **Subject:** A free way to conceal student flags when you project Toddle
>
> Hello [name],
>
> I build a small Chrome extension for the Toddle gradebook, and one part of it
> is free and might be useful to you regardless of the rest: a single switch
> that conceals student flags across Toddle — gradebook, attendance, portfolios,
> submissions — so you can put your screen on a projector in a moderation
> meeting without exposing anything about a particular child.
>
> That part is free and will stay free. The paid part expands every assessment
> tool into one column per criterion, so you can see a whole cohort at once
> instead of clicking into a panel per student, and exports it to Excel. That is
> US$149.99 a year for your whole staff.
>
> The thing your IT lead will want to know first: nothing from Toddle leaves
> the browser. No account, no analytics. It reads your gradebook inside your
> own browser and that is the end of it. Full detail here: [privacy page]
>
> One click to install, from the Chrome Web Store: [link]
>
> Happy to answer anything, including "what happens when Toddle changes?" —
> which is the right question to ask.
>
> [you]
> Nyuchi Web Services

Why this shape: it leads with the free safeguarding feature (which asks nothing
of them), states the price plainly, pre-empts the gatekeeper's objection before
they have to raise it, and invites the hardest question instead of dodging it.

### 8b. The domain-cluster email — your highest-converting message

Send this when the third licence at one email domain activates.

> **Subject:** Three of your teachers are paying for this separately
>
> Hello [name],
>
> Three teachers at [school] have each bought an individual licence for our
> Toddle gradebook extension in the last few weeks. Between them that is
> US$15 a year, and they are each managing their own key.
>
> An organisation licence is US$149.99 a year: one key that covers everyone who
> signs in to Toddle with an @[domain] address — so anyone else who wants it
> just has it, your IT team can push it to every
> teaching machine from the Google Admin console in one step, and you get one
> invoice instead of three people expensing five dollars.
>
> I am not trying to upsell you by much. It is mostly that the current
> arrangement is more admin than it needs to be for everyone.
>
> Shall I send a quote?
>
> [you]

Why it works: it is true, it is specific, it describes their actual annoyance,
and the ask is tiny.

### 8c. LinkedIn launch post — personal account

> For two years I have watched teachers at international schools click into a
> side panel, one student at a time, to read a single rubric descriptor. Then
> click out. Then do it again. Thirty times, per assessment.
>
> So we built the thing that shows all of it at once.
>
> But the part I am actually proud of is smaller. Toddle shows student flags —
> the quiet markers about a child that a teacher needs and a room full of
> parents does not. So there is one switch that hides them everywhere, and it is
> free, and it will stay free. You should not have to pay to avoid exposing a
> child on a projector.
>
> Nothing from Toddle leaves your browser. No analytics, no account. Built in
> Harare, by Nyuchi Web Services, for schools anywhere.
>
> One click: [link]

Why this shape: a specific observed detail, then the free feature as the moral
centre, then the privacy claim, then the origin as a fact rather than a plea.
No hashtag salad.

### 8d. The store listing hook — first two lines

These are the only two lines most people read:

> Every Toddle assessment tool, expanded into one column per criterion — see a
> whole class at once instead of clicking into a panel per student.
>
> Plus one switch that conceals student flags across Toddle, so you can share your
> screen safely. Free, and staying free.

---

## 9. The strategic risk nobody else will raise

The extension reads an interface Toddle does not publish, and uses their name.
Marketing increases the chance Toddle notices. Three things could then happen.

1. **They change the API.** Likely eventually, regardless of marketing. It is
   why the extension fails visibly, and why the terms say so plainly.
2. **They object to the trademark.** Manageable if your use stays nominative.
   Keep "not affiliated with Toddle" on the site and in the listing. Never use
   their logo or colours.
3. **They build it themselves.** The real competitive risk. If the flag switch
   ships inside Toddle, that part of the product is gone — and honestly, that
   would be a good outcome for children, which is worth being clear-eyed about.

**Recommendation: do not ask permission before launch, and do approach them
after.** Asking first invites a "no" that puts you on notice and forecloses
everything. Launching quietly, gathering evidence that teachers want this, and
_then_ opening a conversation means you arrive with something they want —
demonstrated demand and a feature their own roadmap has not reached — rather
than a request. A blessed integration is worth far more than a grey one, but you
can only negotiate for it from evidence.

Until then: keep the trademark use clean, keep the privacy claim absolutely
true, and never say anything about Toddle you would not say to their product
lead.

---

## 10. What to do first, this week

In order. Stop at the first one you have not done.

1. Work through "Now → launch" at the top: Publish 0.8.2, merge the legal
   pages, publish the help centre and blog, schedule the social posts, and
   update the store screenshots.
2. Make one test purchase, end to end, and activate the key yourself.
3. Pick five schools you can telephone and ask them to beta test.
4. Write the 30-school list. Names and a real person at each.

Only then send the first ten emails.

Already behind you: the licence keypair, the store listing, automatic
publishing, the licence server, and the legal pages.
