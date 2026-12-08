# Architecture

Aquafix sells one thing — a plumbing job at a price agreed before work starts —
and the repo exists to make that offer visible in the three places a customer
meets it: a printed card, a landing page per point, and whatever a search
engine shows. All three render the same facts.

```mermaid
flowchart LR
    subgraph shared["assets/ — the brand, once"]
      B["brand.toml<br/>the kit's colour tokens × 2 scopes<br/>+ the two families"]
      C["card.toml<br/>phone · email · site"]
      M["mark.svg<br/>currentColor"]
      F["fonts/<br/>.ttf print · .woff2 web"]
    end
    subgraph card["brand_materials/ — typst"]
      T["lib.typ → __main__.typ<br/>card · sheet"]
    end
    subgraph site["the Next app — app/ + src/"]
      P["app/brand.css<br/>(evinvest-palette)"]
      E["build env<br/>phone · mark · OG palette"]
      K["entities/content<br/>every fact once<br/>+ Text × {fr, en}"]
      L["entities/place<br/>6 points · live overlay · gate"]
      K --> W["widgets/ → pages"]
      L --> W
      K --> D["features/seo → schema.org · head · sitemap"]
      L --> D
      R["proxy.ts<br/>subdomain · cookie · Accept-Language"] --> W
      Q["/quote → features/quote-form<br/>the commit point"]
    end
    B --> T
    C --> T
    M --> T
    F --> T
    B --> P
    C --> E
    M --> E
    F --> W
```

## Directional invariants

These are the trade-offs that decide the ones this file does not list.

**The visitor is standing in water.** Every performance and interaction call
resolves in favour of the emergency case: pages server-rendered so they are on
screen before any script arrives, a form that submits without hydration,
native HTML wherever it does the job. A feature that is faster to build but
only works after the bundle loads is not cheaper — it is a lost customer. In
Next terms: `"use client"` only on leaves that cannot be anything else (the
analytics boundary, kitstart's `LeadCapture`), and under that island the
quote form is a plain `<form method="post" action="/quote">` answered with a
303. It sits in the
hero, on the first screen, beside the headline — not after the prices: the
owner's v2 design puts the one action where the emergency visitor lands, and
every band below argues for it (`#quote` is the form itself).

**One fact, one place.** A price row renders a table cell *and* emits its
schema.org `Offer` from a single integer in `PRICE_LIST`. A description is one
field read by the `<head>`, the OG card and the sitemap. This is the property
that makes the placeholder licence safe to hold in the tree: replacing it
cannot half-land. The phone goes one step further — it is `assets/card.toml`'s,
inlined at build, so the card, the vCard and every CTA read the same field.

A second language does not weaken this. The language-free half of a record —
the price, the job slug, the service's price row — is written once in
`entities/content/model/catalogue.ts`, and each language gives it words through
a `Record` over the ids. A French price cannot drift from its English twin:
there is one number. `FR` and `EN` are two objects of one `Text` type checked
with `satisfies`, so a field added to one and not the other does not compile.
Prose that quotes a fact takes it as an argument (`(f: Facts) => string`)
instead of spelling it out.

**The copy is argued, not written.** Every section traces to graded conversion
evidence in `docs/refs/sites/README.md`. Improving a headline without going
back to that argument silently detaches the page from its reasoning. `EN` is
the graded copy moved to France (euros with TVA, kilometres, SIRET and
décennale in place of US licences); `FR` translates it and does not re-grade it.

**Copper is the action.** `primary` fills the call to action; `primary-ink` is
the same hue as text, a step darker on light, because the fill (3.70:1 on
white) is not legible as small type. `on-primary` says what reads on the fill.

**A point earns its index.** Six points under one brand, each on its own
subdomain, is close to what Google's spam policy calls doorway pages. So a
point is `noindex` and out of the sitemap until it says something its
neighbours cannot: a storefront photo, a landmark, its service area and real
hours (`publicationGaps`). The page still answers — its phone is real.

**Structured data says only what is true.** No `aggregateRating` from anything
the repo holds; a rating appears only when the live source mirrored Google's
within the API's 30-day window. The ratings in the copy are placeholders the
owner chose to keep on the page, not in the schema.

## Codemap

| where | owns |
|---|---|
| `assets/` | `brand.toml`, `card.toml`, `mark.svg`, `fonts/`, `photos/`. The only place a brand value or a contact fact is written. |
| `brand_materials/` | Everything printed: the card and the A4 door sheet. Reads `assets/` with `--root ..`. |
| `app/` | Routes only, most of them a factory call from `@evinvest/sites-tools/next`. `[locale]/` is the root layout (so `<html lang>` is right on the first byte); `[locale]/[location]/` the point's pages; `quote`, `og`, `health`, `.well-known/sa-site` (what the live sources answer, for the conductor), `sitemap`, `robots` the non-page routes; `avis/` the review kit's reviewer page (sites-tools' `kitPage`, its own root layout, none of the brand's styles; rendered per request, a view the conductor leases). `brand.css` is generated by `npm run palette` and held to its source by a test. |
| `proxy.ts` | Which point and which language a request gets, before any route renders: kitstart's `createProxy`, with the A/B assignment on top (`features/experiments`). |
| `src/shared` | Config (`site` — the composition root every brand fact is read from —, the `i18n` registry, the server env), money and rating formatting, the lock-up and the band head. |
| `@evinvest/sites-tools` | The brand-free machinery, from EV-Service-Arb/sites_tools: the site composition root (`defineSite`), the place model and its publication gate, routing helpers, the lead schema and its funnel, the copy contract, the site ↔ panel contract (re-exported from `@evinvest/sites-contract`), schema.org and `<head>` builders; on `./server` the env, the live place source, the lead store (SQLite, chosen by the scheme of `LEADS_DB_URL`; `LEADS_DB_PATH` still names the file) and the SMTP notifier; on `./next` the route factories (quote, sitemap, robots, OG, health), the place loader and `withLanding` for `next.config.ts`; on `./react` the structural widgets (language switch, call bar, status screen, place directory, coverage with the map facade, the quote form's shell, the FAQ, the analytics island). |
| `src/entities/content` | Every string, once per language, and the language-free catalogue. `Text` extends kitstart's `CoreText`; a structural widget declares the slice it prints (`CopyOf<Pick<Text, …>>`) instead of taking the whole `Copy`. |
| `src/entities/place` | The six points bound to the site: baked data from `shared/config/places.ts`, the live overlay, the publication gate, URLs — kitstart's place model (`Place` with a storefront or service-area `presence`, `PlaceView`, the gate as a policy) with the site filled in; on `server.ts` the live source and the page loader. |
| `src/entities/lead` | The lead's type (kitstart's). What a lead asks is `LEAD` in `shared/config/lead.ts`. |
| `src/features` | The quote form (kitstart's `LeadCapture` in this brand's card and words; at a point whose booking is `native` and whose calendar has slots, the booking card in its place — job, slot, contact, booked on the panel's word — with `/quote/slots` for its script; on `server.ts` the notifier that mails a lead to the business in French and the lead webhook to the panel, both naming the job in the copy's words), SEO (which of Aquafix's words kitstart's `placeGraph` and `placeMetadata` quote), the A/B tests' proxy, events and lead capture (`experiments`). |
| `src/widgets` | One band per slice, ≤120 lines a file, over a `Copy` and a `PlaceView`. The structural ones are kitstart's widgets in the brand's band, with the Figma frame's geometry passed through their `classNames` parts. |
| `src/views` | The compositions: a point's home, its sub-pages, its status screens; the brand page. `views/location` has an entry per page (`home`, `subpage`, `status`) and the loader on `server`, but no barrel: a route reaching another page's view also ships its client islands. |

## Routing

```text
clermont-ferrand.aquafix.top/          → 302 /fr or /en (cookie, then Accept-Language), Vary
clermont-ferrand.aquafix.top/fr/prices → rewritten to /fr/_clermont-ferrand/prices (host link mode)
aquafix.top/fr                         → the brand page, listing the points
aquafix.top/fr/clermont-ferrand/prices → the same point page, through the apex (fallback)
…?lang=en                              → cookie for a year, 303 to the clean URL
clermont-ferrand.aquafix.top/fr/nope   → 404: clermont-ferrand's screen, from app/global-not-found
aquafix.top/fr/nowhere                 → 404: the brand's screen, the same way
aquafix.top/wp-login.php               → 404 in the visitor's language (cookie, then Accept-Language)
```

A dead path is answered by the proxy, not by a `notFound()`: Next 16 sends
that as an empty document the browser fills in, and the 404 must work without
JavaScript like every other page. The proxy knows every point and page, so it
rewrites a dead path to one no route matches (`/fr/404/404`) and names the
language and point in a header that only `app/global-not-found.tsx` reads —
it is a route of its own, so the cached pages never see it. An unprefixed path
that is not a page or one of kitstart's `NON_PAGE_ROUTES` goes the same way,
with or without an extension (the site lists no `publicFiles`): let through,
it would land in `[locale]` and Next would cache its `notFound()` as a page —
one in-memory ISR entry per scanner probe, crowding out the real pages. The
404 renders per request (`no-store`), so junk never takes a cache entry.

Both languages carry a prefix and French is the default: there are no legacy
URLs to keep, and a header-less crawler lands on French and reaches English
through `hreflang`. The negotiation is a **302**, never a 301: the choice is per
visitor. Only page paths are negotiated — `/quote`, the sitemap and assets pass
straight through. The canonical host of a point is always its subdomain, so the
apex fallback never competes with it. Locally, `<slug>.localhost:3000` gets the
subdomain behaviour and `localhost:3000/fr/<slug>` the fallback.

**Pages are cached, so nothing reads the request.** Every page is incremental
static regeneration: rendered on its first request, served from cache after,
re-rendered in the background when the live data's TTL
(`PLACE_REVALIDATE_SECONDS`, 600 s) has passed. The proxy tells a page how to
write its links through the path it rewrites to, not a header — the subdomain
lands on `[location]` = `_clermont-ferrand`, the apex fallback on `clermont-ferrand` — so the two link
modes are two cache entries and no page calls `headers()`. The not-found and
error boundaries follow the same rule (route params, not request data) and are
loaded on demand, since Next ships a segment's boundaries with every page.

## Boundaries

**`assets/` → everything.** Values only, no layout. Typst reads the TOML
natively; the site reads it at build (kitstart's `withLanding`, inlined
through `next.config.ts`) and through the kit's `evinvest-palette`. Neither
knows about the other.

**Content → widgets.** A widget receives a `Copy` (language, `Text`, facts) and
a `PlaceView` and nothing else. It may not contain a literal string of copy, and it
may not write its own band rhythm or gutter: `--band-py`, `--page-px`,
`--measure` and `--control-*` are tokens on the brand scope in
`app/globals.css`. The constraint keeps a global retuning to one file.

**Polarity is a scope, not a prop.** `data-brand="aquafix"` and `light` sit on
`<html>`; a `<Section polarity="dark">` puts `dark` on the band and custom
properties inherit, so `text-ink` and `border-border` are right on either side.
A light island inside a dark band (the quote card) says `light` on itself.

**`insert` is the commit point.** A lead is durable before the customer is told
their price is coming. Notification and the analytics event run after the
response (`after()`); their failure logs and changes nothing. A store failure is
a 500 with the phone on it, never a 303 to the thank-you page. The table is the
Rust server's, brought forward in place by numbered steps under `PRAGMA user_version`, each in its own `BEGIN IMMEDIATE`; a file no versioned store opened yet is recognised by its columns first.

**Live data is an overlay, not a dependency.** The place source merges
sites_panel's answer (`SITES_PANEL_INTERNAL_URL`) over the baked point, with the TTL on the fetch
itself. The source withdrawing a point — a 410, or a 404 in its own JSON — is
`notFound()`; a bare 404 (an ingress with no route yet), a 5xx or an
unreachable source serves the baked point (a cold render that threw would get Next's bare-text 500, with no
phone). A re-render during an outage still sees the last live answer while its
fetch-cache entry lives; after a restart or an eviction — the cache is in
memory — it renders the baked point, and that page is cached for 600 s. The sitemap is stricter: with a
source configured, any failure throws, because a truncated sitemap tells a
crawler the points are gone.

**Secrets are not in the image.** `SMTP_URL` and `SMS_TOKEN` come from the
container environment at runtime, and so does the lead webhook:
`LEAD_WEBHOOK_URL` turns it on, and with it `LEAD_WEBHOOK_KEY_ID` and
`LEAD_WEBHOOK_SECRET` are required at boot. Each lead then goes to the
Service-Arb panel as one `lead.created` event, built and signed by
sites-tools from `@evinvest/sites-contract` (the brand gives only `needLabel`,
the job in French), queued in the leads file before the visitor is thanked
and retried from there. Through the same outbox, at every start,
`instrumentation.ts` declares the build's experiments to the panel
(`experiments.declared`). The URL stays out of `deploy/config.nix`
on purpose: without it the webhook is off, so an image deployed before its
Secret has the key boots as it did. PostHog's project token is not a secret —
every page hands it to the browser — so `POSTHOG_KEY` and `POSTHOG_HOST` are in
`deploy/config.nix`. In production
`LEADS_DB_PATH` and `TRUSTED_PROXY` (whose address the rate limit counts:
`cloudflare`, the tunnel) have no default: without either, every request,
`/health` included, is a 500
(`instrumentation.ts`) — the Rust server once booted on dev defaults and wrote
leads outside the mounted volume.

## Cross-cutting

**`@evinvest/uikit` is the kit.** Its class tables name only roles —
`bg-card`, `text-ink`, `border-border`, `bg-primary` — and `assets/brand.toml`
fills those names with this brand's values in two scopes through the kit's own
generator, which fails on a hole in either. Nothing here overrides a kit class
to get a colour, and no component writes a hex value.

Where a native element does the job it still wins: `<details>` for the FAQ and
the mobile drawer, a native `<select>` in the quote form, a `<label>` wrapping
its input, `popover` for the work cards. The kit's `Select` and `Field` are
hydration-shaped, and this form has to submit before any script arrives. The
invariant outranks the reuse.

**Analytics records; it never decides what renders.** Cookieless by
construction: `@evinvest/analytics`' beacon sink holds its id in memory,
writes nothing, and needs no consent banner. `sendBeacon`, because the events
that matter — a tap on `tel:` or `wa.me` — hand the visitor to another app.
Every property name is on an allow-list (`brand_id`, `location_id`, `source`,
`device`, `channel`, `form_id`); a customer's phone reaching PostHog could only
be undone by deleting the project's history. `contact_intent_click` is an
intent, not a lead, and is named apart from `lead_form_submit`. A/B tests on a
point's home (`docs/EXPERIMENTS.md`) keep both rules: the variant rides in the
path the proxy rewrites to (`/fr/_clermont-ferrand/ab/ba`), so pages stay cached and read
no cookie, and their events (`experiment_*`) go through a sink with their own
allow-list, which adds `experiment`, `variant` and `forced` to the brand and
the point. Crawlers always get the control. The variants and their rendering
are code; the weights, the kill switch and the holdout come from the panel
(sites_panel's `/brands/aquafix/experiments`) without a deploy, laid over the code's
config once per request in the proxy, and every reader of a variant goes by
that applied config. The results are read in PostHog, never computed here.

The history of the Rust version, and the measurement that threw
`ev_lib::analytics`' `reqwest` transport out of the wasm (236 KB of 1.03 MB),
is in git before the port.

**Testing is layered by cost.** vitest holds the invariants that are cheap and
exact: the copy has no hole in either language, every `Offer` is its price
row's integer, no rating leaks into the schema, the negotiation's 302 / cookie
/ whitelist, the publication gate, the lead store's commit point, the
antispam barriers, the palette's generated file. Playwright holds what only a
browser can: one screenshot per section at the two designed breakpoints (1440
and 390), each reached by its own URL fragment rather than a scroll, since a
scroll is a moving target; the quote form posting with JavaScript disabled,
proven by the row in SQLite, because a bot gets the same 303; and
`contact_intent_click` leaving as a beacon when the visitor taps `tel:`. The
baselines are Linux's, taken by CI.

**One hard gate: the weight of the point page.** The gzip of the chunks Next
lists as a point page's first load, against `tests/bundle_budget.txt`. The
visitor is on mobile data in an emergency; the form works without any of it,
so the number is what becoming interactive costs, not whether the page works.
Raising it is a commit that says why. Every other check is a test or advisory.

**The image is the build.** `nix build` runs `next build` in a sandbox with
every npm package pinned by the lockfile's integrity hash, and ships
`.next/standalone` — the server and only the files it was traced to need —
on a slim Node. `deploy/config.nix` is the prod environment, passed
explicitly for the same reason the Rust server's `--config` was.
