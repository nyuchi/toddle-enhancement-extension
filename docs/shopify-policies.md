# Shopify store policies

Copy for the four policies on `tukmart.nyuchi.com`.

**Where these go:** Shopify admin → **Settings** → **Policies**. Each has its own
box; paste the body and save. Shopify links them automatically from the footer
and from the checkout.

**Why they are here rather than applied for you:** the Shopify connection this
repo talks to does not hold the `write_legal_policies` scope, so policies are
the one thing that has to be pasted by hand. Everything else about the store
can be changed through the API.

## Why the generated ones had to go

Shopify seeds a new store with boilerplate written for physical goods. On a
store that sells licence keys it does not merely read oddly — it is wrong, and
some of it is a promise you cannot keep:

- The refund policy required returned items to be **"unworn or unused, with
  tags, and in its original packaging"**, and offered a **return shipping
  label**. There is no item, no tag and no package.
- It excluded **"sale items or gift cards"** from returns and listed
  non-returnable categories — perishable goods, flammable liquids — that have
  nothing to do with anything sold here.
- The privacy policy stated the store **"sold" and "shared" personal
  information over the preceding 12 months for advertising**. The store had
  made no sales at all at that point. That is a false statement about your data
  practices sitting on a public page.
- The terms named the operator as **"Nyuchi Zimbabwe"**, which is not the
  registered entity.

The versions below describe what actually happens.

> **Read these before publishing them.** They are accurate about the software,
> because that is checkable. They are not legal advice, and a policy covering a
> product used by teachers on classes of children is exactly the place to get a
> qualified opinion rather than take a chatbot's word for it.

---

## Refund policy

```html
<p><em>Last updated: 6 October 2026</em></p>

<p>We sell licence keys for the Toddle Enhancement Extension. There is nothing to
ship back, so the usual returns process does not apply. This is what does.</p>

<h2>Try it before you buy it</h2>
<p>The part of the extension that conceals student flags is <strong>free and always
will be</strong>. You do not need a licence, an account, or a card to use it. A
licence unlocks the paid features: the expanded gradebook columns and the CSV
export, the student sidebar, primary teacher names, and the student details on
the Attendance dashboard.</p>
<p>We would rather you installed the free version first and bought a licence once
you know it works on your gradebook.</p>

<h2>Refunds</h2>
<p><strong>We give a full refund within 30 days of purchase, for any reason
related to the product.</strong> Ask and we will refund you. Email
<a href="mailto:support@nyuchi.com">support@nyuchi.com</a> from the address you
bought with.</p>
<p>We will also refund at any point in the licence year if the extension stops
working for you because of a change on Toddle's side that we cannot fix within a
reasonable time. That failure is ours, not yours, and you should not pay for a
year you cannot use.</p>

<h2>What happens to the key</h2>
<p>When we refund you, the licence key is cancelled. It stops working after the
extension's next daily check, which looks the key up in our public list of
cancelled keys (a signed list of fingerprints of keys; it is not told who you
are). The free flag switch keeps working.</p>

<h2>Organisation licences</h2>
<p>The same 30 days apply. Where a school has paid by invoice, the refund goes
back the way the payment came, and we confirm in writing to whoever authorised
the purchase.</p>

<h2>Renewals</h2>
<p>A licence lasts one year and does not renew itself. Nothing is charged
automatically, so there is no subscription to cancel and no renewal to be caught
out by. When it expires the paid features stop, and the free flag switch keeps
working.</p>

<h2>Getting in touch</h2>
<p>Email <a href="mailto:support@nyuchi.com">support@nyuchi.com</a>. We are a
small team in Harare, so please allow a working day.</p>
```

---

## Shipping policy

The current one is **empty**, which is its own kind of unanswered question at
checkout. Replace it with the fact that there is no shipping.

```html
<p>Nothing is shipped. The Toddle Enhancement Extension is a browser extension,
and what you buy is a licence key.</p>

<p>Both products are marked as not requiring shipping, so checkout will not ask
you for a delivery address.</p>

<p>Your key is sent by email to the address on the order, normally within one
working day. Zimbabwe is UTC+2, so an order placed late in the European or
American evening is answered the following morning here. If nothing has arrived
after a working day, check your spam folder and then email
<a href="mailto:support@nyuchi.com">support@nyuchi.com</a> — we would rather
resend it than have you wait.</p>
```

---

## Privacy policy

The store's privacy policy has a job the site's policy does not: it covers the
shop, not the software. It should say what Shopify collects when someone buys,
and then point at the fuller policy for the extension itself rather than
restating it and risking the two disagreeing.

```html
<p><em>Last updated: 6 October 2026</em></p>

<p>This policy covers <strong>tukmart.nyuchi.com</strong>, the shop operated by
Nyuchi Africa (Private) Limited, 4 Browning Drive, Strathaven, 3 Straven Court,
Harare, Zimbabwe.</p>

<h2>The short version</h2>
<p>To sell you a licence we need your email address and a payment. That is
essentially all we hold. Your key is checked on your own machine. Once a day,
while a key is entered, the extension asks our server for the public list of
cancelled keys; that request carries nothing about you (no key, no email, no
cookies), though like any request it reaches us from your IP address. Apart
from that, the only thing it ever sends is feedback you choose to send from its
menu.</p>

<h2>What we collect when you buy</h2>
<ul>
  <li><strong>Your email address</strong>, so we can send you the licence key and
  reach you about the order. This is the only thing we genuinely need.</li>
  <li><strong>Order details</strong> — what you bought, when, and for how
  much.</li>
  <li><strong>Payment confirmation.</strong> We never see your card or mobile
  money credentials; the payment provider handles those and tells us only
  whether the payment succeeded.</li>
  <li><strong>For an organisation licence, the name of the school</strong>, so
  the keys can be issued to somebody.</li>
</ul>

<h2>What we do with it</h2>
<p>We use it to issue your licence, to support you, and to keep the records a
business is required to keep. We do not sell it, we do not share it with
advertisers, and we do not profile you.</p>

<h2>Who else touches it</h2>
<ul>
  <li><strong>Shopify</strong> hosts this shop and processes orders on our
  behalf.</li>
  <li><strong>Our payment provider</strong> processes the payment itself.</li>
</ul>
<p>Both are processors acting on our instructions. Your data may be stored
outside Zimbabwe because those services are operated internationally.</p>

<h2>Cookies</h2>
<p>This shop uses the cookies Shopify needs to run a cart and a checkout. We have
added no advertising or tracking pixels to it.</p>

<h2>The extension</h2>
<p>The Toddle Enhancement Extension is covered by its own policy, which is
specific about what it reads, what it stores and what it transmits:
<a href="https://learning.nyuchi.com/legal/privacy">learning.nyuchi.com/legal/privacy</a>.
In short: it reads Toddle inside your own browser, for the teacher signed in,
and sends what it reads nowhere else. There is no account, no analytics and no
telemetry. No student data, no teacher data and no school data leaves your
browser. Its two connections to anyone but Toddle carry none of it: the
feedback form, which sends only what you type and only when you press Send, and
one daily request, while a licence key is entered, for the public list of
cancelled licence keys.</p>

<h2>How long we keep it</h2>
<p>Order records are kept as long as required for tax and accounting. If you ask
us to delete everything we hold about you that we are not obliged to keep, we
will.</p>

<h2>Your rights</h2>
<p>You may ask us for a copy of what we hold, ask us to correct it, or ask us to
delete it. Email <a href="mailto:support@nyuchi.com">support@nyuchi.com</a> and we
will respond within a working week.</p>

<h2>Children</h2>
<p>This shop is sold to teachers and schools, not to children, and we do not
knowingly collect any information about a child. The extension is used by a
teacher on a class, but it transmits nothing about those students to us or to
anyone else.</p>

<h2>Contact</h2>
<p>Nyuchi Africa (Private) Limited, 4 Browning Drive, Strathaven, 3 Straven Court,
Harare, Zimbabwe. <a href="mailto:support@nyuchi.com">support@nyuchi.com</a>.</p>
```

---

## Terms of service

Shopify's generated terms are twenty sections of generic e-commerce language
naming the wrong entity. Most of it is harmless; the parts that matter for a
licence are the ones it does not cover at all — what a licence actually permits,
and what happens when Toddle changes.

```html
<p><em>Last updated: 6 October 2026</em></p>

<p>This shop is operated by <strong>Nyuchi Africa (Private) Limited</strong>
("Nyuchi", "we", "us"), of 4 Browning Drive, Strathaven, 3 Straven Court, Harare,
Zimbabwe. Buying from this shop means accepting these terms.</p>

<h2>What you are buying</h2>
<p>A licence to use the paid features of the Toddle Enhancement Extension for one
year: the expanded gradebook columns and the CSV export, the student sidebar,
primary teacher names, and the student details on the Attendance dashboard.
Concealing student flags is free and is not part of what you pay for. The paid
features may grow during your year; they will not shrink without a refund.</p>
<p>You are buying a licence, not the software, and not a copy you may resell.</p>

<h2>Individual and organisation licences</h2>
<ul>
  <li>An <strong>individual licence</strong> is for one teacher.</li>
  <li>An <strong>organisation licence</strong> is one key for one school. It
  covers everyone signed in to Toddle with an address at the school's email
  domain (exactly that domain, not its subdomains). A school with more than
  one domain can have them all on the same key.</li>
</ul>
<p>Please do not share an individual key with your department. If several
teachers at one school want it, the organisation licence costs less than a
handful of individual ones.</p>

<h2>What the extension depends on</h2>
<p>The extension works by reading Toddle in your browser. Toddle is
not ours, and its interface is not published or guaranteed to us. <strong>Toddle
can change it at any time and break this extension.</strong> We will fix it as
quickly as we can when that happens, and if we cannot fix it within a reasonable
time you are entitled to a refund under our refund policy.</p>
<p>We are not affiliated with, endorsed by, or connected to Toddle.</p>

<h2>What it does not do</h2>
<p>The extension reads Toddle; it does not write to it. Write operations are
blocked outright rather than merely avoided, so it cannot alter your gradebook
or any other record in Toddle. It is a convenience for reading and exporting data you already have
access to, and it is not a system of record. Your school's own record-keeping
obligations remain yours.</p>

<h2>Term and expiry</h2>
<p>A licence runs for one year from purchase and does not renew itself. Nothing is
charged automatically. When it expires, the paid features stop and the free flag
switch continues to work.</p>

<h2>Refunds</h2>
<p>See our refund policy. In short: a full refund within 30 days of purchase,
for any reason related to the product, and a refund at any point in the year if
Toddle breaks it and we cannot fix it.</p>

<h2>Liability</h2>
<p>We provide the extension as it is. To the extent the law allows, our total
liability to you is limited to what you paid for your licence. Nothing here
limits liability that cannot lawfully be limited.</p>

<h2>Governing law</h2>
<p>These terms are governed by the law of Zimbabwe.</p>

<h2>Contact</h2>
<p><a href="mailto:support@nyuchi.com">support@nyuchi.com</a></p>
```

---

## After pasting

- [ ] Read each one as a teacher would, then as a school bursar would
- [ ] Get the privacy and terms checked by someone qualified
- [ ] Check the footer links resolve on the live storefront
- [ ] If the refund window ever changes from 30 days, it is stated in **two**
      places here — the refund policy and the terms
