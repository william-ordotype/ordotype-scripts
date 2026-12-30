# Ordotype Scripts

Modular scripts for Ordotype pages. Each folder contains scripts for a specific page.

## Structure

```
ordotype-scripts/
├── account/          # Account page scripts
│   ├── loader.js
│   ├── styles.js
│   ├── core.js
│   ├── status-selectors.js
│   ├── siren-finder.js
│   ├── rpps-finder.js
│   ├── delete-account.js
│   ├── billing-portal.js
│   └── phone-input.js
├── homepage/         # Homepage scripts
│   ├── loader.js
│   ├── core.js
│   ├── countdown.js
│   ├── member-redirects.js
│   └── cgu-modal.js
├── pathology/        # Pathology page scripts
│   ├── loader.js
│   ├── core.js
│   ├── countdown.js
│   ├── member-redirects.js
│   ├── clipboard.js
│   ├── date-french.js
│   ├── sources-list.js
│   ├── tabs-manager.js
│   ├── scroll-anchor.js
│   ├── iframe-handler.js
│   ├── tooltips.js
│   └── styles.css
├── pricing/          # Pricing page scripts (/nos-offres)
│   ├── loader.js
│   ├── core.js
│   ├── ab-test.js
│   ├── geo-redirect.js
│   ├── belgium-redirect.js
│   ├── hash-tabs.js
│   ├── stripe-checkout.js
│   └── tabs-bg.js
├── pricing-v2/       # Pricing V2 page scripts (/nos-offres-v2)
│   ├── loader.js
│   ├── core.js
│   ├── geo-redirect.js
│   ├── belgium-redirect.js
│   ├── stripe-checkout.js
│   └── tabs-bg.js
├── ordonnances/      # Ordonnances (prescriptions) page scripts
│   ├── loader.js
│   ├── opacity-reveal.js
│   ├── urgent-handler.js
│   ├── duplicates-cleaner.js
│   ├── print-handler.js
│   ├── copy-handler.js
│   └── styles.css
├── conseils-patients/  # Patient recommendations page scripts
│   ├── loader.js
│   ├── opacity-reveal.js
│   ├── html-cleaner.js
│   ├── tracking.js
│   ├── print-handler.js
│   ├── copy-handler.js
│   └── styles.css
├── signup-rempla/      # Signup Rempla 6 months page scripts
│   ├── loader.js
│   ├── ab-test.js
│   ├── geo-redirect.js
│   ├── styles.js
│   └── core.js
├── signup-rempla-v2/   # Signup Rempla 6 months V2 (B variant)
│   ├── loader.js
│   ├── geo-redirect.js
│   ├── styles.js
│   └── core.js
├── syndicats-dinternes/  # Syndicats d'internes partnership pages
│   ├── core.js
│   ├── modal.js
│   └── partnership-city.js
├── moyen-de-paiement/  # Payment method setup page (SEPA)
│   ├── loader.js
│   └── ab-test.js
├── moyen-de-paiement-cb/  # Payment method setup page (Card + SEPA) - B variant
│   └── loader.js
├── moyen-de-paiement-ajoute/  # Payment method success page
│   └── success.js
├── inscription-en-cours/  # Auto-checkout for in-progress signups
│   ├── auto-checkout.js
│   └── redirect-guard.js
├── inscription/             # Inscription signup pages
│   ├── loader.js
│   ├── background-handler.js
│   └── date-french.js
├── inscription-offre-speciale/  # Special offer signup pages
│   ├── loader.js
│   ├── not-connected-handler.js
│   ├── paiement-integre.js  # The offer button opens /souscription (offers switched on)
│   └── countdown.js
├── paiement/              # Payment page on ordotype.fr (Stripe Checkout Sessions, ui_mode custom)
│   ├── loader.js
│   ├── paiement.js
│   ├── garde.js             # Inlined in the page head: opens Stripe's page if paiement.js never starts
│   └── tirage.js            # Inlined in the pages leading to payment: share of members paying on ordotype.fr
├── probleme-de-paiement/  # Payment problem page (past-due accounts, SEPA only)
│   ├── access-guard.js
│   └── loader.js
├── probleme-de-paiement-cb/  # Payment problem page (Card + SEPA variant)
│   └── loader.js
├── annulation-abonnement/  # Subscription cancellation page (uses shared/redeem-cancel-forms.js)
├── offre-annulation/     # Cancellation retention offer page (50% discount)
│   ├── loader.js
│   ├── cancel-reason-modal.js  # Exit-reason popup gating the offer grid
│   ├── pause-form.js
│   ├── session-stats.js
│   └── countdown.js
├── desabonnement-module/  # Module unsubscription page (uses shared/redeem-cancel-forms.js)
├── fin-internat/        # End of internship page (subscription upgrade)
│   ├── loader.js
│   ├── ab-test.js
│   ├── geo-redirect.js
│   ├── styles.js
│   └── core.js
├── fin-internat-v2/     # End of internship V2 (B variant, Card + SEPA)
│   ├── loader.js
│   ├── geo-redirect.js
│   ├── styles.js
│   └── core.js
├── module/             # Module pages (/module/<slug>)
│   └── devise-locale.js
├── connexion-2fa/      # 2FA login page scripts
│   └── crisp.js
└── shared/             # Shared scripts used across pages
    ├── memberstack-utils.js  # Memberstack data parser (exposes window.OrdoMemberstack)
    ├── error-reporter.js     # Frontend error reporter (exposes window.OrdoErrorReporter)
    ├── crisp-loader.js       # Crisp chat integration with Memberstack data
    ├── cookie-consent.js
    ├── stripe-checkout.js
    ├── stripe-setup-session.js
    ├── redeem-cancel-forms.js
    ├── opacity-reveal.js
    ├── global-styles.css
    ├── global-utils.js
    └── external-backups/   # Backups of dndevs/ordotype-front-utils scripts
        ├── accordion.js
        ├── cookiesManager.js
        ├── hideElementOnClick.js
        ├── showElementAfterDelay.js
        ├── showElementOnClick.js
        ├── tabs.js
        ├── toast.js
        ├── toggleElementsOnClick.js
        └── toggleSwitch.js
```

---

## Account Page

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads all scripts in correct order |
| `styles.js` | Hides empty Memberstack `data-ms-content` divs via CSS `:empty` |
| `core.js` | Parses Memberstack data, exposes `window.OrdoAccount` |
| `status-selectors.js` | Shows/hides form fields based on user status |
| `siren-finder.js` | SIREN/SIRET self-service for e-invoicing: replaces the free-text `#SIRET` input with a SIRENE finder (search by name + department, number check, suggestion to confirm). Reads via `webhooks.ordotype.fr/siren-search`, in POST with a JSON body sent as `text/plain` (no CORS preflight), so the member's first and last name never sit in a URL, hence never in Sentry's breadcrumbs or spans, writes only via `siren-select` (member cookie as Bearer). Hidden for `statut = Interne`, and (since 2026-11-19) for a declared salaried practice (`mode-dexercice` « Salarie », « Salarié », « SSA », « Salarie client ») as long as no SIREN is recorded: the profile card goes with it, `Mixte` keeps it. Without a gesture, on load (postal code of the profile, else of the billing address): the suggestion, then the name search with its full ladder (up to 3 calls); an automatic search that comes back empty is remembered 7 days per name and zone (`ordo_siren_auto_none`), like an absent suggestion (`ordo_siren_suggestion_none`); a member's gesture always searches. A search that gets no HTTP answer (network, page left mid-flight) is never reported when automatic, and goes through `OrdoErrorReporter.reportNetwork` after a gesture. Console prefix `[SirenFinder]`. Hidden for internes with the server's rule (statut « Interne » case-insensitive, or an active plan of `OrdoMemberstack.ALLOWED_INTERN_PLAN_IDS`). **Progressive rollout in `loader.js` (`GATES`)**: per host, a percentage of members (bucket = stable FNV-1a hash of the Memberstack member id from the `_ms-mem` snapshot, so a member enrolled at 10 % stays enrolled at 30 % and 100 %); a host absent from the table is a hard skip. Today: 100 everywhere (`www.ordotype.fr` went 10 → 100 on 2026-09-07 after 13 days without an incident). **Runbook**: (1) pause the Make scenario « Backfill SIRET » (2080526) before the first prod write, it would copy a 9-digit SIREN as a SIRET; (2) merge, bump the pinned embed on the prod page, publish to `ordotype.webflow.io` only and verify there with the override (0 % = no member exposed); (3) publish to `www.ordotype.fr`; (4) ramp 10 → 30 → 100 by editing the number (merge, pin bump, publish). Kill switch = remove the host entry or repoint the embed to a pre-rollout commit, then publish (a pin bump ships every account script at that commit, so ramp from the current main). Override for testers, only on a listed host: `localStorage.setItem('ordo_rollout', 'siren-finder.js:on')` (`:off`, `removeItem` to go back to the bucket). `window.OrdoRollout['siren-finder.js']` exposes `{ enabled, bucket, percent, reason }`; every evaluated member (control included) pushes a `siren_rollout` dataLayer event and the widget stamps `rollout_percent` / `rollout_bucket` / `rollout_reason` on its own events, relayed to GA4 by GTM since 2026-08-26 (container version 208, tags `GA4 - SIREN - *`). |
| `rpps-finder.js` | RPPS check in the Annuaire santé from « Mon profil »: search by name (physicians by default, all health professions on request) or by number, then the member confirms their own record. Writes only through `webhooks.ordotype.fr/account-rpps` (member cookie as Bearer); the server re-reads the record and checks the profile name. Placed under the RPPS row of the profile card by `profile-overview.js`, which re-renders on `ordo:member-updated`. Gated in `loader.js` (`GATES`), override `localStorage.setItem('ordo_rollout', 'rpps-finder.js:on')`. Console prefix `[RppsFinder]`. Test: `node test/rpps-finder.js` |
| `email-preferences-card.js` | « E-mails » card under « Contact » in the new « Mon profil » block (`[data-ordo-v2="profil"]`), same `compte-v2_*` classes as the Designer cards, with a « Gérer mes préférences » button to `/preferences-email`. Makes **no request**: the preferences are read on that page, not on every Mon compte load. Nothing is added without the new block. Gated in `loader.js` (`GATES`, 100 everywhere since the page went live), override `localStorage.setItem('ordo_rollout', 'email-preferences-card.js:on')`. Console prefix `[EmailPreferencesCard]`. Test: `node test/email-preferences-card.js` |
| `delete-account.js` | Account deletion flow. Sends only the member session token (`Authorization: Bearer`) to `webhooks.ordotype.fr/.netlify/functions/account-delete`, which reads the account from that session; the form's action and hidden fields are not used. A refusal or no answer shows the error, gives the form back and is reported. Test: `node test/delete-account.js` |
| `billing-portal.js` | Stripe billing portal access (member cookie as Bearer when available). Prefetches the portal on load; a click after a failed prefetch asks again, once more after 1 s on 502, 503, 504 or no answer. `window.OrdoBillingPortal.open(btn, options)` shows « Patientez… » then « Réessayer » with a title on the button it is given, and resolves true (opening) or false; with `options.retryLabel === false` a failure gives the button its own label back (title kept). `subscriptions-overview.js` passes it for the « Toutes mes factures » link and shows the failure under the button in the Designer's `erreur` template (role=alert). Test: `node test/billing-portal.js` |
| `pause-state.js` | `window.OrdoPause`, used by the subscriptions list to resume or cancel a pause. Resume and definitive cancel are sent to `webhooks.ordotype.fr/.netlify/functions/member-forms` (actions `resume-pause` / `cancel-pause`) with the member session token (`Authorization: Bearer`) and no other data; the server reads the member from the session. Success only on HTTP 200. Test: `node test/pause-state-api.js` |
| `phone-input.js` | International phone formatting: spaced while typing (`+33 6 12 34 56 78`); on submit, a number the helpers find valid leaves in E.164 (`+33612345678`), only its separators dropped. Done by a capture `submit` listener on the document, which runs before Memberstack reads the form in its own listener on the form. Invalid numbers, extensions and never-formatted national entries leave as typed. Tests: `node test/phone-input-utils.js`, `node test/phone-input-e164.js` (real intl-tel-input 17.0.8 against libphonenumber-js/max) |
| `compte-head.html` | **Not loaded by the loader**: reference copy of the block pasted in the page head code (`/membership/compte`, page settings). The Designer shows the new « Mon profil » / « Connexion et Sécurité » (combo `is-on`) and hides the old blocks (combo `is-secours`); the Designer does not run head code, the site does: nothing while loading, the new layout once `profile-overview.js` set `ordo-profil-v2`, the old blocks when the script is cut by the loader (`OrdoRollout[file].enabled === false`), does not download, fails (`ordo-profil-fallback`) or rendered nothing in 8 s (a script arriving later renders nothing, measured `view:-:late`). Same contract for the billing tab (`subscriptions-overview.js`, `ordo-subs-fallback`, `ordo-keep`), with one difference: its list is requested only when the tab is about to be seen (opened, reached by its hash, or aimed at), so `ordo-subs-fallback` is also set 8 s after load on a visit that never opens the tab. The class has no rule and no measurement for that reason, and the list still renders when the tab opens: keep it without effect. Every fallback except the loader's deliberate cut is measured in GA4 (`profile_step` `view:-:fallback-<reason>`, `subs_outcome` `fallback-<reason>`); a missing `loader.js` also goes to Sentry (`CompteChargeurAbsent`, via `ErrorEvent`). Fallback rules never use `!important`, so a block Memberstack hides stays hidden. Edit here first, then paste into Webflow. Test: `node test/compte-head.js` |

### Usage in Webflow

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/loader.js"></script>
```

### Console Prefixes

- `[OrdoAccount]` - Core/loader
- `[Subscriptions]` - Subscription status
- `[StatusSelectors]` - Form field visibility
- `[DeleteAccount]` - Account deletion
- `[BillingPortal]` - Stripe portal
- `[PhoneInput]` - Phone formatting

---

## Homepage

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads all scripts in correct order |
| `core.js` | Stores URL for tracking |
| `countdown.js` | Countdown timers based on member's date-de-switch |
| `member-redirects.js` | Member state checks, banner display, and redirections |
| `cgu-modal.js` | CGU acceptance modal with 90-day expiration |

### Usage in Webflow

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/homepage/loader.js"></script>
```

In production the embed is COMMIT-PINNED, not `@main` (see the pinned-embeds
note in Cache Busting): deploying a change here means bumping the pin.

### Dependencies

- jQuery (required for countdown and member-redirects)

### External Scripts (keep separate)

> ⚠️ **Do NOT load anything from `dndevs/ordotype-front-utils`** — that org is
> inactive and outside our control (supply-chain risk). Every script it provided
> has a maintained vanilla-JS equivalent in `shared/external-backups/` in THIS
> repo; serve those instead, pinned to a commit. (Verified 2026-07-21: the live
> site no longer loads any of these on the homepage — the only remaining dndevs
> reference site-wide was `toast.js` on the Ordonnances template, now migrated.)

```html
<script crossorigin="anonymous" src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@ad8295a/shared/external-backups/accordion.js" type="module"></script>
<script crossorigin="anonymous" src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@ad8295a/shared/external-backups/toggleSwitch.js" type="module"></script>
<script crossorigin="anonymous" src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@ad8295a/shared/external-backups/cookiesManager.js" type="module"></script>
<script crossorigin="anonymous" src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@ad8295a/shared/external-backups/showElementAfterDelay.js" type="module"></script>
<script crossorigin="anonymous" src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@ad8295a/shared/external-backups/hideElementOnClick.js" type="module"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/cookie-consent.js"></script>
```

### Console Prefixes

- `[OrdoHomepage]` - Loader
- `[Countdown]` - Countdown timers
- `[MemberRedirects]` - Member state and redirections
- `[CGUModal]` - CGU acceptance modal

---

## Pathology Page

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads all scripts with retry logic (3 attempts, 1s delay) and fallback reveal |
| `core.js` | Stores URL, handles page unload behavior |
| `countdown.js` | Countdown timers based on member's date-de-switch |
| `member-redirects.js` | Member state checks, banner display, and redirections |
| `fin-internat-paywall.js` | Paywall card for members whose internship has ended (see [End of internship](#end-of-internship)) |
| `clipboard.js` | Copy prescription with ClipboardJS |
| `date-french.js` | Translates English dates to French |
| `sources-list.js` | "Sources et recommandations" with show more |
| `tabs-manager.js` | Tab visibility and auto-selection |
| `scroll-anchor.js` | Smooth scrolling to anchors |
| `iframe-handler.js` | Prescription/recommendation iframe loading |
| `tooltips.js` | IPP and HBPM tooltip popups |
| `styles.css` | Non-critical CSS (tooltips, tables, Quill editor, responsive) |

### Usage in Webflow

**Header (critical CSS - keep inline to prevent FOUC):**
```html
<style>
.template {
    display: none !important;
}

.tableau-recap.hidden-if-not-mobile.opacity-0,
.rc-html.opacity-0,
.redac-and-ref.patho,
.rc_hidden_warning_wrapper,
#update-clock,
.rappels-cliniques_row {
    opacity: 0;
    transition: opacity 50ms;
}
</style>

<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pathology/styles.css">
```

**Footer:**

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pathology/loader.js"></script>
```

In production the embed is COMMIT-PINNED, not `@main` (see the pinned-embeds
note in Cache Busting): deploying a change here means bumping the pin.

### Dependencies

The pathology page requires these external scripts (loaded separately):
- jQuery
- ClipboardJS
- Alpine.js (for toaster notifications)
- Webflow.js

### Loader Resilience

The pathology loader includes retry logic and fallback mechanisms:

- **Retry logic**: Failed scripts are retried 3 times with 1 second delay between attempts
- **Cache busting**: Retries use `?retry=N` query param to bypass cached failures
- **Fallback reveal**: If all retries fail, content is revealed anyway (prevents stuck pages)

Console messages for retry/fallback:
- `[OrdoPathology] Retry 1/3 for: <url>` - Script failed, retrying
- `[OrdoPathology] Fallback reveal triggered` - All retries failed, content revealed via fallback

### Console Prefixes

- `[OrdoPathology]` - Loader
- `[Countdown]` - Countdown timers
- `[MemberRedirects]` - Member state and redirections
- `[Clipboard]` - Copy functionality
- `[DateFrench]` - Date translation
- `[SourcesList]` - Sources section
- `[OpacityReveal]` - Element reveal (from shared)
- `[TabsManager]` - Tab management
- `[ScrollAnchor]` - Smooth scrolling
- `[IframeHandler]` - Iframe loading
- `[Tooltips]` - Tooltip popups

---

## Pricing Page

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Fetches all scripts at once, runs them in order with the payment first: shared/memberstack-utils.js, shared/error-reporter.js, stripe-checkout.js, then core.js, hash-tabs.js, tabs-bg.js, ga4-events.js (`script.async = false`, shared loader-queue block: a failed file is skipped and reported). Test: `node test/pricing-loader-paiement-en-tete.js` |
| `core.js` | Stores URL for tracking |
| `ab-test.js` | A/B test redirect (10% to /nos-offres-v2) |
| `geo-redirect.js` | Geographic redirection |
| `belgium-redirect.js` | Belgium users redirect to /nos-offres-belgique |
| `hash-tabs.js` | URL hash-based tab selection |
| `stripe-checkout.js` | Stripe checkout session handling (with currency mismatch redirect support, fallback buttons on error) |
| `tabs-bg.js` | Animated tab background |

### Usage in Webflow

**Header (for redirects - must run early):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing/ab-test.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing/geo-redirect.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing/belgium-redirect.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing/loader.js"></script>
```

### External Scripts (keep separate)

> ⚠️ `dndevs/ordotype-front-utils` is dead — serve the in-house vanilla
> equivalent instead (see the warning in the Homepage section):

```html
<script crossorigin="anonymous" src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@ad8295a/shared/external-backups/accordion.js" type="module"></script>
```

### Console Prefixes

- `[OrdoPricing]` - Loader
- `[ABTest]` - A/B test
- `[GeoRedirect]` - Geographic redirect
- `[BelgiumRedirect]` - Belgium redirect
- `[HashTabs]` - Hash-based tabs
- `[StripeCheckout]` - Stripe checkout
- `[TabsBg]` - Tab background animation

---

## Pricing V2 Page (`/nos-offres-v2`)

This is the B variant of the A/B test. Main differences from V1:
- No A/B test script (this IS the B variant)
- No hash-tabs (not needed on V2)
- Different geo-redirect ID
- Payment methods include both `card` and `sepa_debit`

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Same as V1: all at once, payment first (memberstack-utils, error-reporter, stripe-checkout, then core.js, tabs-bg.js) |
| `core.js` | Stores URL for tracking |
| `geo-redirect.js` | Geographic redirection (different ID than V1) |
| `belgium-redirect.js` | Belgium users redirect to /nos-offres-belgique |
| `stripe-checkout.js` | Stripe checkout with card + SEPA (fallback buttons on error) |
| `tabs-bg.js` | Animated tab background |

### Usage in Webflow

**Header (for redirects - must run early):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing-v2/geo-redirect.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing-v2/belgium-redirect.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing-v2/loader.js"></script>
<script src="https://cdn.jsdelivr.net/gh/dndevs/ordotype-front-utils@0.0.7/dist/accordion.js" type="module"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Console Prefixes

- `[OrdoPricingV2]` - Loader
- `[GeoRedirectV2]` - Geographic redirect
- `[BelgiumRedirect]` - Belgium redirect
- `[StripeCheckoutV2]` - Stripe checkout
- `[TabsBg]` - Tab background animation

---

## Checkout Analytics Events

Every script that creates a Stripe Checkout session pushes `stripe_signup_click`.
On its own that event cannot distinguish "nobody clicked" from "the session could
not be created", and the two families of scripts fail differently:

- `pricing`, `pricing-v2`, `shared`, `inscription-en-cours` and `comeback`
  create the session **up front** and only push the click once it exists, so a
  failure shows up as a missing click.
- the two `winback-gate.js` push the click **before** the fetch, so a failure
  shows up as a click that converted to nothing — it inflates the offer's
  apparent conversion.

`checkout_failed` covers both.

**`checkout_failed`** — pushed whenever session creation fails and the user is
left on the page (usually behind a fallback button).

| Parameter | Values |
|-----------------|-------------------------------------------------------------|
| `checkout_source` | `pricing`, `pricing-v2`, `inscription-en-cours`, `comeback`, `shared`, `winback` |
| `failure_reason`  | `network`, `api_<http status>`, `invalid_payload`, `no_customer_id`, `no_price_id`, `already_subscribed`, `payment_pending`, `currency_mismatch`, `other` |
| `option`          | the offer slug — always the same value the page's `stripe_signup_click` reports |

Emitted by `pricing/stripe-checkout.js`, `pricing-v2/stripe-checkout.js`,
`inscription-en-cours/auto-checkout.js`,
`inscription-non-terminee/comeback-checkout.js`, `shared/stripe-checkout.js`
and `inscription-offre-speciale/winback-gate.js`.

**Already subscribed (HTTP 409).** The checkout function answers 409
`{ error: "already-subscribed" }` when the member already has a live
subscription to the offer's family, and `{ error: "payment-pending" }` when a
payment on it is pending. `shared/stripe-checkout.js`, `pricing/` and
`pricing-v2/` then turn the Stripe button(s) into a link to
`/membership/compte` labelled « Mon offre actuelle » (or « Régulariser mon
paiement »), keep the Memberstack fallback button hidden and drop any held click:
falling back to the Memberstack button there would start a second subscription.
Any other error keeps the usual fallback; on `pricing/` and `pricing-v2/` that
includes a 409 with any other `error` (`failure_reason` `api_409`).
`failure_reason` is `already_subscribed` or `payment_pending`. Test:
`node test/stripe-checkout-already-subscribed.js`.

`pricing/` and `pricing-v2/` send the member cookie as Bearer when available,
and `v: 2` in the body. Test: `node test/pricing-stripe-checkout-jeton.js`.

**Billing currency differs from the page.** A Stripe customer cannot hold
subscriptions in two currencies. When the member's live subscription is billed
in another currency than the page price, the checkout function answers 200
`{ reason: "currency_mismatch", redirectUrl }` (same shape as `/nos-offres`).
`shared/stripe-checkout.js` and `inscription-en-cours/auto-checkout.js` then go
straight to that country offers page: no Memberstack fallback (it would hit the
same refusal), held click dropped, `failure_reason` `currency_mismatch`. An
address outside `https://www.ordotype.fr/` is never followed.
`inscription-non-terminee/comeback-checkout.js` already followed it; the winback
and parrainage gates and `mes-informations/checkout.js` follow `url`, which
carries the same address. Test: `node test/checkout-currency-mismatch.js`.

**Click before the session exists.** The Stripe button is shown as soon as the
Stripe customer is known, but its session only arrives with the function's
answer, one to a few seconds later. `shared/stripe-checkout.js`, `pricing/` and
`pricing-v2/` bind the click **before** the fetch: a click in that window shows
« Patientez… » at once (button structure kept) and is held. Session ready → the
member goes to Stripe without a second click. Failure → the Memberstack button of
the same offer is clicked for them. 409 → nothing is replayed and the button
becomes the account link, which is no longer intercepted. Further clicks while
one is held are ignored (one departure only). On a back navigation from Stripe
that restores the page from the browser cache (`pageshow` with `persisted`), the
button gets its label back and can be clicked again. Test:
`node test/stripe-checkout-clic-avant-session.js`.

**`checkout_click_held`** — one per held click, pushed once its fate is known.

| Parameter | Values |
|-----------------|-------------------------------------------------------------|
| `checkout_source` | `pricing`, `pricing-v2`, `shared` (or `config.checkoutSource`) |
| `option`          | same value as the page's `stripe_signup_click` |
| `outcome`         | `redirect` (went to Stripe), `fallback` (Memberstack button), `current_offer` (409, nothing replayed) |
| `wait_ms`         | time between the click and that outcome |

Each emitter also reports to Sentry through `OrdoErrorReporter` when it is
loaded on the page; the dataLayer event is what makes the failure *rate*
readable per page, next to the click. On a failure path the push runs **after**
the fallback UI is restored: `dataLayer.push` runs GTM's tag callbacks
synchronously, so it must never sit between the user and their fallback button.

`shared/stripe-setup-session.js` (payment-method setup, not checkout) is not
covered by this event.

### Three invariants for anything added to these files

**1. Never push to `dataLayer` directly — call `OrdoErrorReporter.track(payload)`.**
It wraps the push and routes any failure to `OrdoErrorReporter.reportSideEffect()`,
which reports to Discord *and* dispatches an `ErrorEvent` the page's global
handler picks up, normalizing non-`Error` throws on the way. A measurement that
fails silently is worse than one that fails loudly: it deletes the evidence that
anything went wrong. Scripts loaded directly by Webflow rather than through a
loader (`auto-checkout.js`, `comeback-checkout.js`) keep a short local fallback
for the case where `shared/error-reporter.js` is not on the page.

**2. `track()` does not protect the payload — the caller does.**
The object is built at the **call site**, outside the helper's `try`. Wherever a
throw would break something the user came for, wrap the construction too:

```js
safely(function () {
    track({ event: '2fa_otp_success', time_on_page_sec: sec() });
});
```

`connexion-2fa/ga4-events.js` is the clearest case — its emitters run inside the
promise returned to Memberstack by the `/otp/verify` proxy, so an exception
there rejects that promise and the member is never logged in even though the
backend verified the code.

**3. In a click handler that navigates, the navigation goes in a `finally`.**
Everything else — tracking, the abandon-cart webhook, the comeback stash — is
accessory and runs inside the `try`:

```js
try {
    notifyAbandonCart();
    stashCheckoutSessionForComeback();
    track({ event: 'stripe_signup_click', option, /* … */ });
} catch (err) {
    reportSideEffect(err);
} finally {
    window.location.href = checkoutUrl;
}
```

Order the accessories from most to least important (webhook, stash, then
measurement), and keep the push before the navigation so `sendBeacon` has time
to flush.

### Waiting for Memberstack

`shared/memberstack-utils.js` parses `_ms-mem` once at load, so
`window.OrdoMemberstack` is a snapshot the Memberstack SDK can still overwrite.
Use `OrdoMemberstack.waitFor(field, timeoutMs)` rather than re-reading
localStorage by hand — a hand-rolled read loses the normalization
(`userId` as a fallback for `id`, a flat `email` for `auth.email`) and would
send the abandon-cart webhook without an identity. `refresh()` re-reads on
demand and **merges**: it never blanks a field that already had a value, since
the SDK writes partial snapshots. Both short-circuit when localStorage is
unusable, so a private window fails in microseconds instead of polling.

⚠️ `/inscription-en-cours/*` does **not** load `shared/memberstack-utils.js` —
only `global-utils.js` and `auto-checkout.js`. That script therefore carries its
own copy of the wait, with the same normalization. Delegating alone would have
meant the wait never running on the one page that needs it.

### Tests

```bash
node test/smoke-tracking.js            # un événement atteint-il vraiment dataLayer ?
node test/no-naked-datalayer-push.js   # aucun push hors try/catch
node test/belgique-tracking.js         # jsdom sur la page captée
node test/error-reporter-network.js    # une requête morte avec sa page n'est pas signalée
node test/invoice-emails-retry.js      # rejeu d'une lecture sans réponse
node test/phone-input-utils.js         # le champ tél. survit à des aides absentes
node test/phone-input-e164.js          # à l'envoi, l'E.164 de libphonenumber-js/max (vraie bibliothèque)
node test/profile-submit-trim.js       # spécialité, prénom, nom rognés à l'envoi
node test/mes-infos-sans-reecriture.js # Mes informations : rien n'est réécrit à l'identique
node test/loader-resilience.js         # un chargeur survit à une dépendance tierce absente
node test/geo-redirect-reveal.js       # la page de tarifs ne reste jamais invisible
node test/preferences-email.js         # préférences e-mail : clé, requête simple, échappement
node test/preferences-email-head.js    # préférences e-mail : en-tête, lecture anticipée
node test/email-preferences-card.js    # carte « E-mails » de Mon compte, sans appel réseau
node test/countdown-accord.js          # compte à rebours : « 1 minute », sans zéro devant
```

✅ `tests.yml` lance **tout** `test/` à chaque push sur
`main` et à chaque pull request, en plus de `parse-floor.yml` qui ne vérifie
que la capacité à être analysé. Un test ajouté à `test/` tourne donc en CI et
peut faire rougir la build : ça n'est plus décoratif.

`smoke-tracking.js` runs each emitter twice, with and without
`window.OrdoErrorReporter`, and asserts an event actually lands. `node --check`
is not enough: it happily accepted a `track()` that called itself, so five
files pushed nothing at all while staying valid JavaScript.

---

## Inscription Non Terminée Page (`/inscription-non-terminee/[slug]`)

The "comeback" page Stripe returns to when the user **cancels** a checkout opened
from `/nos-offres` (`pricing/stripe-checkout.js`) or `/nos-offres-v2`
(`pricing-v2/stripe-checkout.js`). It shows the abandoned offer ("Votre
inscription n'est pas terminée") and a **Finaliser l'inscription** button to resume.

CMS-driven, one item per offer × payment method. Slugs **must match** the cancel
URLs the pricing scripts send. There are four, split by payment method because
each pricing page offers different methods:

| Slug             | Offer       | Payment      | Comes from        |
|------------------|-------------|--------------|-------------------|
| `praticien-sepa` | Praticien   | SEPA only    | `/nos-offres`     |
| `rempla-sepa`    | Remplaçant  | SEPA only    | `/nos-offres`     |
| `praticien-cb`   | Praticien   | SEPA + Card  | `/nos-offres-v2`  |
| `rempla-cb`      | Remplaçant  | SEPA + Card  | `/nos-offres-v2`  |

### How it links up with the pricing pages

- The pricing scripts send per-session cancel URLs to the dual-checkout function.
  `/nos-offres` (SEPA-only) → `-sepa` slugs; `/nos-offres-v2` (Card+SEPA) → `-cb`
  slugs. `cancelUrl1` = Praticien, `cancelUrl2` = Remplaçant.
  (Backend `create-checkout-session.js` falls back to a single `cancelUrl` for
  older callers.)
- Right before redirecting to Stripe, the pricing scripts stash the Checkout
  Session URL in `localStorage` under `ordo-pending-checkout-<slug>`
  (`{ url, sessionId, timestamp }`) — the key is the full comeback-page slug.
- On the comeback page, `comeback-checkout.js` reads that stash and binds the
  button to **re-open the exact session** the user abandoned (Stripe URLs are
  valid ~24h; treated as expired after 23h). If the stash is missing/expired, it
  **creates a fresh single-offer session** via `checkout.ordotype.fr` using
  `priceId`/`couponId` from the CMS config.

### Files

| File                   | Purpose                                                                              |
|------------------------|--------------------------------------------------------------------------------------|
| `comeback-checkout.js` | Reads stashed session (or creates a fresh one) and binds the "Finaliser l'inscription" button |

### Usage in Webflow

**Footer (of the `/inscription-non-terminee/[slug]` CMS template):**
```html
<script>
window.COMEBACK_CONFIG = {
    option: "{{wf slug}}",              // 'praticien' | 'rempla'
    priceId: "{{wf stripepriceid}}",    // for the fresh-session fallback
    couponId: "{{wf code-promo}}",
    paymentMethods: "{{wf payment-method-types}}".split(',')
};
</script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/inscription-non-terminee/comeback-checkout.js"></script>
```

### Required DOM Element

- `#checkoutStripe` - The "Finaliser l'inscription" button

### Console Prefixes

- `[ComebackCheckout]` - Comeback checkout

---

## Préférences e-mail Page (`/preferences-email`)

Three switches for marketing emails (newsletter and new recommendations,
onboarding tips, offers), plus the account emails shown locked. The markup is
built by the script: the page only holds an empty anchor.

Two ways in:

- from the « Gérer mes préférences » link of an email, which carries a key in
  the **fragment** (`/preferences-email#c=<key>`): no login needed. The key is
  moved to `sessionStorage` and the fragment is removed from the address bar;
- logged in (from Mon compte): the Memberstack token is enough. An unknown key
  falls back to the logged-in account, otherwise the page offers to log in.

Requests are POST with a JSON body sent as `text/plain` and no `Authorization`
header: a CORS « simple request », so the browser sends no preflight.

### Files

| File             | Purpose                                                  |
|------------------|----------------------------------------------------------|
| `preferences.js` | Reads the key or token, renders the switches, saves them |
| `head.html`      | Reference copy of the page head code (not loaded by a script) |

### Usage in Webflow

**Body:** an Embed with `<div id="ordotype-email-preferences"></div>`.

**Head (page settings):** paste `preferences-email/head.html` (reference copy, tested by
`test/preferences-email-head.js`; edit there first). It sets `noindex`, preconnects to the functions
server, moves the link key from the fragment to `sessionStorage`, and **starts the preferences read
right away** (link key, else the Memberstack session read like `getMemberCookie`: `localStorage`
`_ms-mid`, then the cookie). `preferences.js` takes that read over (`window.__ordoPrefsPrefetch`)
instead of making a second one, so the function's latency overlaps the site's own loading.

**Before `</body>`:**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@<commit>/shared/error-reporter.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@<commit>/preferences-email/preferences.js"></script>
```

### Console Prefixes

- `[EmailPreferences]`

### Test

```bash
node test/preferences-email.js
```

---

## Formulaire des auteurs (`/votre-page-auteur`)

Public page, no account: an author or reviewer checks the information of their author page and sends
it to the team. Nathalie sends a personal link prefilled from the CV: `/votre-page-auteur#d=<JSON in
base64url>` (`ref`, `type` `courte` or `complete`, and the form fields). `type: complete` shows the
module bio, photo, experiences and diplomas. The answer goes to the Netlify function
`auteur-formulaire` (ordotype-webhooks), which writes a row in the « Formulaires auteurs - réponses »
Sheet and puts the photo in the Drive. Texts, limits and checks are Guillaume's form of 12/10/2026.

The page is drawn in the **Designer** with the site classes (`form-input`, `field-label-2`,
`button is-gradient`, `compte-v2_*`); the script only adds the logic and finds the elements by the
`fa-…` ids listed at the top of `formulaire-auteur.js`. Repeated blocks (experiences, diplomas) and
the character counters are copies of the hidden Designer templates `[data-fa-gabarit=…]`. Blocks
hidden at first carry `data-fa-cache` (hidden by the head code, so the Designer still shows them).

The photo is resized to 1,600 px JPEG in the browser before sending. The request is a POST with a
JSON body sent as `text/plain`: a CORS « simple request », no preflight. The submit event is stopped
before Webflow's form handler sees it.

### Files

| File                   | Purpose                                                        |
|------------------------|----------------------------------------------------------------|
| `formulaire-auteur.js` | Prefill, lists, counters, repeated blocks, checks, photo, send |
| `head.html`            | Reference copy of the page head code (not loaded by a script)  |

### Usage in Webflow

**Head (page settings):** paste `auteurs/head.html` (edit there first). It sets `noindex`, hides
`[data-fa-cache]`, preconnects to the functions server, and moves the `#d=` link (name and bio of
the author) to `sessionStorage` before the analytics tools load. Also turn « Sitemap indexing » off.

**Before `</body>`:**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@<commit>/shared/error-reporter.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@<commit>/auteurs/formulaire-auteur.js"></script>
```

### Console Prefixes

- `[FormulaireAuteur]`

### Test

```bash
node test/formulaire-auteur.js
```

---

## Ordonnances Page (Prescriptions)

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads all scripts in correct order |
| `opacity-reveal.js` | Reveals hidden elements on load |
| `urgent-handler.js` | Handles urgent prescriptions, stomach-empty/le-matin |
| `duplicates-cleaner.js` | Removes duplicate items, DataLayer tracking |
| `print-handler.js` | Print prescription functionality |
| `copy-handler.js` | Copy as rich text (multiple methods). Strips `<a>` links and replaces with bold black text to avoid invisible URLs in medical software |
| `styles.css` | Non-critical CSS (tables, print styles, responsive) |

### Usage in Webflow

**Header (critical CSS - keep inline to prevent FOUC):**
```html
<style>
.ordo-for-members, .reco-rich-text, .qr-codes-wrapper {
    opacity: 0;
    transition: opacity 450ms;
}
</style>

<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/ordonnances/styles.css">
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/ordonnances/loader.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/tools@c0f2e0e29c03308b04d4a15911ed47b3d94b9fb2/toast.js" type="module"></script>
```

### Dependencies

- jQuery

### Console Prefixes

- `[OrdoOrdonnances]` - Loader
- `[OpacityReveal]` - Element reveal
- `[UrgentHandler]` - Urgent prescriptions
- `[DuplicatesCleaner]` - Duplicate removal
- `[PrintHandler]` - Print functionality
- `[CopyHandler]` - Copy functionality

---

## Conseils Patients Page (Patient Recommendations)

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads all scripts in correct order |
| `opacity-reveal.js` | Reveals hidden elements on load |
| `html-cleaner.js` | Cleans zero-width characters, removes empty paragraphs |
| `tracking.js` | DataLayer tracking for custom recommendations |
| `print-handler.js` | Print with banner (French + Arabic support) |
| `copy-handler.js` | Copy as rich text with QR code table conversion. The `text/plain` part keeps the layout (one paragraph per line, a blank line between paragraphs, `- ` before list items) from `innerText` on an off-screen copy, for fields that only accept text; the HTML part is unchanged. Test: `node test/conseils-copie-texte-brut.js` |
| `styles.css` | Non-critical CSS (tables, print styles, Arabic RTL, responsive) |

### Usage in Webflow

**Header (critical CSS - keep inline to prevent FOUC):**
```html
<style>
.rc-html-fcp, .qr-code-fcp-div-block-wrapper {
    opacity: 0;
    transition: opacity 450ms;
}
</style>

<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/conseils-patients/styles.css">
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/conseils-patients/loader.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/tools@c0f2e0e29c03308b04d4a15911ed47b3d94b9fb2/toast.js" type="module"></script>
```

### Dependencies

- jQuery

### Console Prefixes

- `[OrdoConseils]` - Loader
- `[OpacityReveal]` - Element reveal
- `[HTMLCleaner]` - HTML cleaning
- `[Tracking]` - DataLayer tracking
- `[PrintHandler]` - Print functionality
- `[CopyHandler]` - Copy functionality

---

## Module Pages (`/module/<slug>`)

A Stripe customer cannot hold subscriptions in two currencies. The module
buttons (`data-ms-price:add`) are priced in euros, so a member whose
subscription is billed in another currency cannot take a module from them.

`module/devise-locale.js` reads the currency of the member's live
subscriptions (`planConnections[].payment.currency`, from the `_ms-mem` cache
first, then `$memberstackDom.getCurrentMember()`). When it is not the euro:

- each known euro module price is swapped for the same tier in that currency
  (`LOCAL_PRICES`), and the « X €/mois » of the label is rewritten. Memberstack
  reads `data-ms-price:add` when the button is clicked, so its own checkout runs
  on the local price;
- the euro line right under a button (« Prix sans le module Médecine générale »)
  is hidden;
- with no price for that currency and tier, the button gives way to a short
  note with a contact link, and the gap is reported once through
  `OrdoErrorReporter` (`shared/error-reporter.js` is loaded from the same pin
  when the page does not have it).

Members billed in euros, logged-out visitors and signup forms are untouched.
Adding a currency: create the Memberstack price on the module plan, then add it
to `LOCAL_PRICES`.

### Usage in Webflow

In the module template's custom code (before `</body>`):

```html
<script>
  (function () {
    if (!document.querySelector('a[data-ms-price\\:add]')) return;
    var s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@<sha>/module/devise-locale.js';
    s.crossOrigin = 'anonymous';
    document.body.appendChild(s);
  })();
</script>
```

### Console Prefixes

- `[ModuleDevise]`

### Test

```bash
node test/module-devise-locale.js
```

---

## Shared Scripts

### memberstack-utils.js

Parses Memberstack data from `localStorage` (`_ms-mem` key) and exposes it as `window.OrdoMemberstack`. This is the foundation script — most other scripts depend on it.

**Loaded by all loaders as the first script in the chain.**

```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/memberstack-utils.js"></script>
```

**Exposes `window.OrdoMemberstack` with:**
- `member` — raw member object
- `stripeCustomerId` — Stripe customer ID
- `memberId` — Memberstack member ID
- `email` — member email
- `planConnections` — array of plan connections
- `customFields` — member custom fields
- `hasPlan(planId)` — returns `true` if member has the given plan
- `getPlan(planId)` — returns the plan connection object or `null`
- `isActive(planId)` — returns `true` if the plan is active
- `safeDate(fieldName)` — returns a `Date` from a custom field, or `null` (never `Invalid Date`)
- `daysSince(date)` / `daysUntil(date)` — returns a number or `null`
- `FRENCH_TERRITORIES` — French territory names, in English and in French
- `ALLOWED_INTERN_PLAN_IDS` — array of intern plan IDs
- `SPECIALIZATION_DURATIONS` — map of specialization durations
- `getRequiredSemester(specialization)` — returns required semester number
- `isFrenchTerritory(country)` — returns `true` if country is a French territory (English or French name, accents, case and spacing ignored)

### Console Prefix

- `[OrdoMemberstack]` - Memberstack utils

---

### profile-submit-trim.js

`specialite`, `prnom` and `nom` leave Memberstack forms (`form[data-ms-form]`) without edge spaces (`trim()`, nothing when the trimmed value is empty). Options are left untouched on load so a saved value with a trailing space still pre-fills its option; only the chosen option is trimmed, on submit. Case is not changed. Capture `submit` listener on the document, before Memberstack reads the form. Loaded by `account/loader.js`, `mes-informations/loader.js` and `mes-informations-cms/loader.js`. Test: `node test/profile-submit-trim.js`

---

### error-reporter.js

Sends frontend error reports to Discord via the Netlify webhook proxy. Exposes `window.OrdoErrorReporter`.

**Loaded by loaders that include checkout or setup scripts**, and self-loaded by `shared/redeem-cancel-forms.js` on the cancellation pages that include it directly (no loader). Every caller falls back to `window.dispatchEvent(new ErrorEvent(...))` when the reporter itself could not be fetched, so a blocked CDN does not silence the report.

```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/error-reporter.js"></script>
```

**Usage:**
```javascript
if (window.OrdoErrorReporter) {
  OrdoErrorReporter.report('StripeCheckout', error);
}
```

Reports are sent to `ordotype-stripe-double-checkout.netlify.app/.netlify/functions/notify-webhook` with type `frontend-error`, and forwarded to Discord as a red embed with page URL and member ID.

**Dual reporting:** Also reports to Sentry via `__SENTRY__` internal API as a fallback. This ensures errors are captured even when `*.netlify.app` is blocked by ad blockers (Sentry uses `sessions.ordotype.fr`, a first-party domain).

### Console Prefix

- `[OrdoErrorReporter]` - Error reporter

---

### crisp-loader.js

Loads Crisp chat widget and pushes Memberstack data (member ID, email, page URL) to Crisp session.

**Legacy fork.** The canonical, consent-gated loader lives in a separate repo and is what the site footer embeds on every page:

```html
<script defer crossorigin="anonymous" src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

This `shared/` copy injects Crisp eagerly, with no `fs-cc` consent check and no browser-capability guard (Safari < 16.4 / Chrome < 80 get a dead widget plus raw SyntaxError noise, Sentry ORDOTYPE-FRONTEND-1D5). It is still loaded by `mes-informations/loader.js` only; do not add it to new pages, and never load it on a page that already embeds the canonical loader (both reset `window.$crisp`). Same caveats for `connexion-2fa/crisp.js`.

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/crisp-loader.js"></script>
```

Prefers `window.OrdoMemberstack` when available, falls back to inline `localStorage` parsing for pages where it's loaded standalone.

---

### stripe-checkout.js

Shared Stripe checkout script used by signup pages. Configure via `window.STRIPE_CHECKOUT_CONFIG`:

```javascript
window.STRIPE_CHECKOUT_CONFIG = {
  // Button IDs (optional, these are the defaults)
  btnNoStripeId: 'signup-rempla-from-decouverte',
  btnStripeId: 'signup-rempla-stripe-customer',

  // Checkout config
  priceId: 'price_xxx',           // Stripe price ID
  couponId: 'xxx',                // Stripe coupon ID
  successUrl: '/membership/success',
  cancelUrl: window.location.href, // optional, defaults to current page
  paymentMethods: ['card', 'sepa_debit'],  // or just ['sepa_debit']
  option: 'rempla'                // for GTM tracking
};
```

Webhook calls (abandon-cart tracking) are proxied through `ordotype-stripe-double-checkout.netlify.app/.netlify/functions/notify-webhook` to keep Make.com URLs server-side only.

**Fallback on error:** If the checkout session fetch fails (network error, ad blocker), the Stripe button is hidden and the non-Stripe fallback button is shown so users can still proceed via Memberstack.

### Console Prefix

- `[StripeCheckout]` - Shared checkout script

---

### stripe-setup-session.js

Shared Stripe setup session script for adding payment methods. Configure via `window.STRIPE_SETUP_CONFIG`:

```javascript
window.STRIPE_SETUP_CONFIG = {
  // Button IDs (optional, these are the defaults)
  btnNoStripeId: 'setupBtnNoStripeId',
  btnStripeId: 'setupBtnStripeId',

  // Setup config
  successUrl: '/membership/moyen-de-paiement-ajoute',
  cancelUrl: window.location.href,  // optional, defaults to current page
  paymentMethods: ['sepa_debit'],   // or ['card'] or ['card', 'sepa_debit']
  option: 'setup'                   // for webhook tracking
};
```

Webhook calls (setup-tracking) are proxied through `ordotype-stripe-setup-session.netlify.app/.netlify/functions/notify-webhook` to keep Make.com URLs server-side only.

**Fallback on error:** If the setup session prefetch fails, the Stripe button is hidden and the non-Stripe fallback button is shown so users can still proceed via Memberstack.

### Console Prefix

- `[StripeSetup]` - Shared setup session script

---

### global-styles.css

Non-critical CSS styles used across the site.

```html
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/global-styles.css">
```

Includes:
- Form styles
- Button styles (reset-button, reset-button-navbar)
- Drawer/modal view positioning
- Autocomplete active state
- Alpine.js cloak
- Decode HTML flex container

---

### global-utils.js

Global utilities loaded on all pages.

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/global-utils.js"></script>
```

Includes:
- **Skeleton loader**: Removes skeleton-loader divs after delay (via `ms-code-skeleton` attribute)
- **Rich text decoder**: Decodes HTML entities in `.w-richtext p` and `.decode-html` elements

### Console Prefix

- `[GlobalUtils]` - Global utilities

---

### cookie-consent.js

Custom cookie consent manager that replaces Finsweet Cookie Consent. Works with existing Webflow banner HTML using `fs-cc` attributes.

```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/cookie-consent.js"></script>
```

**Features:**
- Drop-in replacement for Finsweet Cookie Consent
- Uses existing `fs-cc` attributes in Webflow HTML
- Saves consent to `fs-cc` cookie (same format as Finsweet)
- GTM Consent Mode v2 integration via `gtag('consent', 'update', ...)`
- Microsoft Clarity consent support
- Granular consent: marketing, analytics, personalization

**Required HTML attributes (already in Webflow):**
- `[fs-cc="banner"]` - Banner container
- `[fs-cc="preferences"]` - Preferences panel
- `[fs-cc="manager"]` - Manager button (cookie icon)
- `[fs-cc="allow"]` - Accept button
- `[fs-cc="deny"]` - Refuse button
- `[fs-cc="submit"]` - Confirm preferences button
- `[fs-cc="open-preferences"]` - Open preferences link
- `[fs-cc="close"]` - Close button
- `[fs-cc-checkbox="marketing"]` - Marketing checkbox
- `[fs-cc-checkbox="analytics"]` - Analytics checkbox
- `[fs-cc-checkbox="personalization"]` - Personalization checkbox

### Console Prefix

- `[CookieConsent]` - Cookie consent manager

---

### opacity-reveal.js

Shared script to reveal elements by setting opacity to 1 on page load.

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/opacity-reveal.js"></script>
```

**Required CSS (add to Webflow header):**
```html
<style>
#js-clock {
    opacity: 0;
    transition: opacity 450ms;
}
</style>
```

**Configuration (optional):**
```javascript
window.OPACITY_REVEAL_CONFIG = {
    selectors: ['#js-clock', '.other-element']  // default: ['#js-clock']
};
```

### Console Prefix

- `[OpacityReveal]` - Opacity reveal

---

### external-backups/

Backup copies of scripts from `dndevs/ordotype-front-utils` and Finsweet, rewritten in vanilla JS (no jQuery dependency). Load in the footer with `defer`.

| Script | Description | Attribute |
|--------|-------------|-----------|
| accordion.js | Accordion expand/collapse | `[x-ordo-utils="accordion"]` |
| cookiesManager.js | Cookie banner animations (deprecated - use cookie-consent.js) | `[x-ordo-utils="cookieManagerButton"]` |
| hideElementOnClick.js | Hide element on click | `[x-ordo-utils="hideElementOnClick"]` |
| showElementAfterDelay.js | Show element after delay | `[x-ordo-utils="showElementAfterDelay"]` |
| showElementOnClick.js | Show element on click | `[x-ordo-utils="showElementOnClick"]` |
| tabs.js | Animated tab background | `[x-ordo-utils="tabs"]` |
| toast.js | Toast notifications | `[x-ordo-utils*="show-toast"]` |
| toggleElementsOnClick.js | Toggle show/hide elements | `[x-ordo-utils="toggleElementsOnClick"]` |
| toggleSwitch.js | Toggle switch component | `[x-ordo-utils="toggleSwitch"]` |

**Usage (footer, ES modules):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/tabs.js" type="module"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/toast.js" type="module"></script>
```

---

## Signup Rempla Page (`/membership/signup-rempla-6months`)

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads core.js + shared/stripe-checkout.js, sets config (SEPA only) |
| `ab-test.js` | A/B test redirect (10% to signup-rempla-6months-new-v2) |
| `geo-redirect.js` | Geographic redirection |
| `styles.js` | Custom CSS for font-size inheritance |
| `core.js` | Stores URL, adds background class for non-members |

### Usage in Webflow

**Header (for redirects and styles - must run early):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla/ab-test.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla/geo-redirect.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla/styles.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Button Requirements

The page needs two buttons with specific IDs:
- `signup-rempla-from-decouverte` - Shown for non-Stripe users
- `signup-rempla-stripe-customer` - Shown for existing Stripe customers

### Console Prefixes

- `[OrdoSignupRempla]` - Loader
- `[ABTestRempla]` - A/B test
- `[StripeCheckout]` - Checkout

---

## Signup Rempla V2 Page (`/membership/signup-rempla-6months-new-v2`)

This is the B variant of the A/B test. Main differences from V1:
- No A/B test script (this IS the B variant)
- Payment methods include both `card` and `sepa_debit`

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads core.js + shared/stripe-checkout.js, sets config (Card + SEPA) |
| `geo-redirect.js` | Geographic redirection |
| `styles.js` | Custom CSS for font-size inheritance |
| `core.js` | Stores URL, adds background class for non-members |

### Usage in Webflow

**Header (for redirects and styles - must run early):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla-v2/geo-redirect.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla-v2/styles.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla-v2/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Button Requirements

The page needs two buttons with specific IDs:
- `signup-rempla-from-decouverte` - Shown for non-Stripe users
- `signup-rempla-stripe-customer` - Shown for existing Stripe customers

### Console Prefixes

- `[OrdoSignupRemplaV2]` - Loader
- `[StripeCheckout]` - Checkout

---

## Syndicats d'Internes Page (`/syndicats-dinternes/[item-slug]`)

Partnership pages for intern unions (syndicats). Each slug corresponds to a specific partnership with a city/organization.

### Files

| File | Purpose |
|------|---------|
| `core.js` | Stores current URL in localStorage for tracking |
| `modal.js` | Modal toggle (signup prompt), QR code display, login detection, URL param triggers |
| `partnership-city.js` | Reads city from CMS hidden input, stores in sessionStorage (cookie fallback), re-stores on signup |

### Usage in Webflow

**Header (keep inline — uses CMS template variables):**
```html
<style>
/* Dynamic CMS colors for integrations blocks — must stay inline */
.integrations-block.aimgl:not(:hover) {
    box-shadow: 11px 11px 0 0 {{wf couleur-offre-syndicat}} !important;
}
/* ... */
</style>
<!-- Geo-redirect third-party embed — keep inline -->
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/syndicats-dinternes/core.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/syndicats-dinternes/partnership-city.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/syndicats-dinternes/modal.js"></script>
<script src="https://cdn.jsdelivr.net/gh/dndevs/ordotype-front-utils@v0.0.16/dist/accordion.js" type="module"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js" crossorigin="anonymous"></script>
```

### Required DOM Elements

**Modal:**
- `#hideModal` — element shown by default (hidden when modal opens)
- `#displayModal` — main signup modal
- `#qrCodeModal` — QR code modal
- `#hideModalOnClick` — button that triggers the toggle

**Partnership City:**
- `<input id="js-partnership-city" type="hidden" value="{{city from CMS}}">` — hidden input with city value

### URL Parameters

- `?openModal=true` — auto-opens signup modal for non-logged-in users
- `?showQR=true` — shows QR code modal for all users (highest priority)

### Console Prefixes

- `[OrdoSyndicat]` - Core and modal
- `[OrdoPartnerCity]` - Partnership city storage

---

## Moyen de Paiement Page (`/membership/moyen-de-paiement`)

Payment method setup page for adding SEPA payment methods.

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads shared/stripe-setup-session.js with SEPA config, stores URL |
| `ab-test.js` | A/B test redirect (10% to /membership/ajouter-un-moyen-de-paiement-cb) |

### Usage in Webflow

**Header (for A/B test redirect - must run early):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/moyen-de-paiement/ab-test.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/moyen-de-paiement/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Button Requirements

The page needs two buttons with specific IDs:
- `setupBtnNoStripeId` - Shown for non-Stripe users
- `setupBtnStripeId` - Shown for existing Stripe customers

### Console Prefixes

- `[OrdoMoyenPaiement]` - Loader
- `[StripeSetup]` - Setup session handling (from shared script)

---

## Moyen de Paiement CB Page (`/membership/ajouter-un-moyen-de-paiement-cb`)

Payment method setup page offering Card + SEPA payment methods. This is the B variant of the A/B test.

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads shared/stripe-setup-session.js with Card + SEPA config, stores URL |

### Usage in Webflow

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/moyen-de-paiement-cb/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Button Requirements

The page needs two buttons with specific IDs:
- `setupBtnNoStripeId` - Shown for non-Stripe users
- `setupBtnStripeId` - Shown for existing Stripe customers

### Console Prefixes

- `[OrdoMoyenPaiementCB]` - Loader
- `[StripeSetup]` - Setup session handling (from shared script)

---

## Moyen de Paiement Ajoute Page (`/membership/moyen-de-paiement-ajoute`)

Success page after payment method is added. Counts down and redirects to the homepage.

### Files

| File | Purpose |
|------|---------|
| `success.js` | Handles success page: grace-period flag, countdown, redirect to `/` |

### Usage in Webflow

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/moyen-de-paiement-ajoute/success.js"></script>
```

### Required DOM Elements

```html
<span id="countdown">2</span> <span id="label">secondes</span>
```

### Features

- Sets `justPaidTs` in localStorage for 2-minute grace period
- Countdown redirect to the homepage, with no network request (test: `node test/moyen-de-paiement-ajoute-success.js`)

### Console Prefixes

- `[PaymentSuccess]` - Success page handling

---

## Inscription En Cours Page (`/inscription-en-cours/[item-slug]`)

Auto-checkout page for users who started signup but didn't complete payment. Creates a Stripe checkout session and redirects immediately.

### Files

| File | Purpose |
|------|---------|
| `auto-checkout.js` | Creates checkout session and auto-redirects to Stripe |
| `redirect-guard.js` | Redirects non-logged users to /nos-offres |

### Usage in Webflow

**Header (must run early to redirect non-logged users):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/inscription-en-cours/redirect-guard.js"></script>
```

**Footer:**
```html
<script>
window.CMS_CHECKOUT_CONFIG = {
    priceId: "{{wf priceid}}",
    couponId: "{{wf couponid}}",
    successUrl: "{{wf successurl}}",
    cancelUrl: "{{wf cancelurl}}",
    paymentMethods: "{{wf payment-method-types}}".split(','),
    option: "{{wf option}}"
};
</script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/inscription-en-cours/auto-checkout.js"></script>
```

### Features

- Reads config from `window.CMS_CHECKOUT_CONFIG` (set by Webflow CMS)
- Falls back to localStorage values if CMS values are empty
- **Supports `${window.location.origin}` placeholder** in URLs (resolved at runtime)
- Sends abandon-cart webhook before redirect
- Shows fallback button if checkout session creation fails
- **Offer lost on the way**: when the CMS item sets neither `priceId` nor `cancelUrl` and
  `signup-cancel-url` is absent from localStorage (not merely empty), the offer page's keys
  never arrived and the server would charge its default price without a coupon.
  - **Offer in the URL**: the offer page sets `data-ordo-signup-redirect` on its signup form
    (read by the auth-bundle, which sends the new member there instead of the plan's
    redirect) to `/inscription-en-cours/validation?offre=<slug>&prix=<price>&coupon=<coupon>&moyens=<methods>`.
    When the keys are lost and the URL carries a price and a coupon, the payment uses them,
    returns to `/inscription-offre-speciale/<slug>` on cancel, and tracks `offer_from_url`.
    The keys, when present, always win: the URL changes nothing for flows that work today.
  - **Back to the offer page**: otherwise (no offer in the URL, or an offer without a coupon,
    whose discount is granted by the server) the script reports `OfferLostBeforeCheckout`
    and sends the member once (`?reprise-paiement=1`, `checkout_failed` with `offer_lost`)
    to the offer page named by the URL's slug, or else by the referrer. The member, now
    logged in, clicks the offer's button again there; the page applies its own config. A
    second arrival without keys, or no offer page to go back to, proceeds as before and is
    still reported.
  - **Offer paid on ordotype.fr, started on another device**: with no offer page to go back to,
    the script asks `reprise-paiement` (member token, read only, 3 s at most) for the offer page of
    the member's last unpaid on-site session, and sends the member there (`offer_from_server`).
- **Offer paid on ordotype.fr**: with `paiement=integre` (or `carte`) in the URL, set by the offer
  page's `loader.js`, no session is created here. The offer is stored in
  `sessionStorage['ordo-paiement-offre']` (kept as is when the offer page already stored it) and the
  member goes to `/souscription`. If it cannot be stored, the usual flow applies.

### Server-discount offers (relay from the offer page)

Some offers grant their discount on the server, from a code checked there, never
from a coupon. A new member signs up on the offer page and lands here without going
back to it, so the offer page leaves a relay in localStorage:

| Key | Written by | Content |
|-----|------------|---------|
| `signup-server-offer` | the offer page's gate | `{ offer, promotionCode, page }`, `page` being the offer page's own URL with the code |
| `signup-cancel-url` | the offer page's gate (overwrites the template's value) | the same `page` URL |

`auto-checkout.js` uses the relay only when `relay.page` equals the resolved
`cancelUrl`. It knows nothing of the offer itself.

- **The item's CMS `cancelUrl` must be empty** (the `validation` item): a CMS value
  takes precedence over `signup-cancel-url`, so the relay would never match and the
  member would be charged the full price.
- With a relay: sends `offer`, `promotionCode` and `memberId` instead of `couponId`,
  never reuses the inline pre-flight session, and proceeds without a
  `stripeCustomerId` (the server resolves it from the member).
- A 403 carrying `eligible: false` is a refusal: the relay is removed, `offer_refused`
  is tracked, and the member goes back to the offer page with `refus=<reason>`, which
  the gate displays without asking the server again. Any other failure (network,
  5xx, a 403 without a verdict) also goes back to the offer page instead of showing
  the fallback button, which knows neither the offer nor the code.
- `stripe_signup_click` and the abandon-cart webhook carry `offer` (and the webhook
  `promotionCode`), so a server-offer checkout is distinguishable downstream.
- Offer pages remove a relay left by another offer (`clearOtherOfferKeys` in
  `inscription-offre-speciale/loader.js`) before their own script runs.

### Console Prefixes

- `[AutoCheckout]` - Auto-checkout script

---

## Inscription Page (`/inscription/[item-slug]`)

Signup pages with CMS-driven configuration and French date conversion.

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads all scripts from its own version (pin `…@<sha>/inscription/loader.js` to pin them all), stores CMS config in localStorage |
| `background-handler.js` | Adds background class for non-logged users |
| `date-french.js` | Converts English dates to French format |
| `upgrade-fields.js` | Logged-in member clicking the plan button: adds the plan, writes the offer's fields, then redirects or reloads like Memberstack |

### Usage in Webflow

```html
<script>
window.INSCRIPTION_CONFIG = {
    comment: "{{wf {&quot;path&quot;:&quot;commentaire&quot;,&quot;type&quot;:&quot;PlainText&quot;\} }}",
    typeDeCompte: "{{wf {&quot;path&quot;:&quot;type-de-compte&quot;,&quot;type&quot;:&quot;PlainText&quot;\} }}",
    partnershipCity: "{{wf {&quot;path&quot;:&quot;partnership-city&quot;,&quot;type&quot;:&quot;PlainText&quot;\} }}",
    dureeOffre: "{{wf {&quot;path&quot;:&quot;duree-de-l-offre-en-mois&quot;,&quot;type&quot;:&quot;Option&quot;\} }}",
    modeDexercice: "{{wf {&quot;path&quot;:&quot;mode-dexercice&quot;,&quot;type&quot;:&quot;Option&quot;\} }}",
    statut: "{{wf statut}}",
    specialite: "{{wf specialite > memberstack-custom-field-specialite}}"
};
</script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/inscription/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Features

- Stores CMS config in localStorage for signup flow
- The `signup-*` keys (comment, type de compte, partnership city, durée, mode d'exercice, statut, spécialité) follow the offer on screen: an offer without a value removes the key left by a previously viewed offer. A page without `INSCRIPTION_CONFIG` leaves them untouched (see `test/inscription-signup-keys.js`)
- `statut` and `specialite` are inserted with Webflow's "+ Add Field": an Option field, and the `memberstack-custom-field-specialite` field of the referenced specialité, which is the value the mes-informations select uses
- `mes-informations/memberstack-sync.js` only uses `signup-mode-dexercice`, `signup-statut` and `signup-specialite` to fill an empty field on an account created less than 24 h ago (see `test/mode-dexercice-signup-sync.js` and `test/signup-fill-only-fields.js`)
- Existing members taking the offer (plan button, which only sends the plan id): `upgrade-fields.js` takes the click, calls `addPlan`, then writes the fields of the page's signup form (`[data-ms-member]`) plus `INSCRIPTION_CONFIG.dureeOffre`. Offer fields (`type-de-compte`, `partnership-city`, `comment`, `duree-de-loffre`) replace the member's value when the offer has one; other fields only fill an empty value. The `signup-*` keys are then cleared. Logged-out visitors keep Memberstack's behaviour (see `test/inscription-upgrade-fields.js`)
- Adds `background-avif` class for non-logged users
- Converts CMS dates from English to French format ("Valable jusqu'au DD mois YYYY")

### Console Prefixes

- `[OrdoInscription]` - Loader
- `[UpgradeFields]` - Offer fields written on plan upgrade
- `[BackgroundHandler]` - Background class handler
- `[DateFrench]` - Date conversion

---

## Paiement Page (`/souscription`)

Payment page on ordotype.fr. Texts and layout belong to the Webflow component "Paiement"; Stripe draws the
payment fields, the billing address and the SEPA mandate; `paiement.js` fills in amounts and dates, all read
from the Stripe session (nothing hard-coded).

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads `shared/memberstack-utils.js`, `shared/error-reporter.js` and `paiement.js` in order. If `paiement.js` does not load, sends the member back to the offer page, usual flow (`?paiement=stripe`) |
| `paiement.js` | Reads the offer from `sessionStorage`, asks the checkout function for a session (`integre`, with the member token), fills the page, mounts Stripe's fields, confirms, then goes to the return page with `?ordo_checkout=<session id>` |

### Markup contract

- `data-paie="…"`: element shown, hidden or listened to by the script. Do not rename.
- `data-paie-modele`: text with tokens, editable in Webflow. Tokens: `{offre}` `{mois}` `{remise}` `{montant_jour}`
  `{echeances}` `{date}` `{periode}` `{duree}` `{montant}` `{date_apres}` `{montant_apres}` `{message}`.
  A visible token that cannot be filled sends the member to Stripe's page instead of showing it.
- `#paie-element-paiement`, `#paie-element-adresse`: where Stripe's fields go.
- `btn` and `aide-btn` are native Webflow buttons, so links (`href="#"`) with `role="button"`. The script handles the click and
  the space bar, and carries the inactive state with `aria-disabled` and the site's `is-disabled` class, not `disabled`.
- Only native Webflow elements and the site's own classes. `paie_stripe` is the one class made for this page.

The button text depends only on the amount due today: `btn-essai` at 0, `btn-payer` (with the amount) above.

### Loading

Stripe.js and the session are requested together, and Stripe's fields are mounted before the session is back
(`initCheckout` takes the secret as a promise). This needs Stripe's public key in the script (`CLE_PUBLIABLE`): when
the checkout function returns another one, its key wins and the fields are mounted again with it.

While waiting, every text with tokens and the fields' areas are drawn as skeletons with the `compte-v2_squelette` class
of the Account page (shape set in the Designer, darker here: `--base-200`), at the size of what replaces them, so
nothing moves. The script sets `data-paie-script` on the screen as soon as it runs: until then, the page can draw its
own bars in CSS (`[data-paie-etat="chargement"]:not([data-paie-script])`). It works whether our fields are shown or
hidden in the page it receives.

### Fallback

Stripe.js blocked, session refused or fields not loading: the same offer opens on Stripe's own payment page.
When this page's session had been received, its id goes along (`remplace`): the checkout function closes it before
opening the other one, so only one can be paid, and answers 409 if it is already paid.
A member who already has a subscription (409) goes back to the offer page, with `?paiement=stripe` so that the page
shows its usual state instead of opening `/souscription` again.

### No offer in this tab

Another device, a new tab: the page asks `reprise-paiement` (member token, read only, 3 s at most) for the offer page
of the member's last unpaid on-site session and goes there. Nothing found, or not logged in: `/nos-offres`.

### Events

`paiement_etape` with `etape`: `formulaire_affiche`, `iban_commence`, `iban_complet`, `carte_commencee`,
`carte_complete`, `bouton_clique`, `erreur` (`type_erreur`, `code_erreur`), `reussite`, `repli` (`raison`).
`stripe_signup_click` is pushed once, as on the other pages. Never the IBAN, the name or the session secret.

### Usage in Webflow

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/paiement/loader.js"></script>
```

### Tests

`test/paiement-ecran.js`, `test/paiement-ecran-visible.js` (same cases, our fields shown before the script),
`test/paiement-aiguillage.js`. `test/fixtures/paiement-composant.html` is a copy of the
Webflow component: refresh it when the component changes.

---

## Inscription Offre Speciale Page (`/inscription-offre-speciale/[item-slug]`)

Special offer signup pages with CMS-driven pricing, coupons, and countdown timers.

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads all scripts in correct order (shared/memberstack-utils.js, shared/error-reporter.js, not-connected-handler.js, shared/opacity-reveal.js, countdown.js, shared/stripe-checkout.js) with `script.async = false` (parallel fetch, ordered execution). When the cached `_ms-mem` has a `stripeCustomerId`, a capture-phase listener on `document` holds clicks on `#signup-rempla-from-decouverte` (which would otherwise open the Memberstack-native checkout with the Stripe dashboard payment methods) until shared/stripe-checkout.js takes over: the button stays visible, a held click shows `Patientez…` and sets `window.ORDO_PENDING_CHECKOUT_CLICK`, which stripe-checkout.js consumes to continue to the correct checkout. The hold is released (label restored, reported with a distinct Error name per cause (`OffreSpecialeCheckoutLoadFailed`, `OffreSpecialeCheckoutNotExecuted`, `OffreSpecialeCheckoutTimeout`, `OffreSpecialeHeldClickTimeout`, `OffreSpecialeConfigError`) through OrdoErrorReporter, or through a `window` ErrorEvent when it has not loaded yet, so each cause gets its own Sentry issue) if stripe-checkout.js fails to load or execute, 4 s after a held click, or 10 s after load. On release a held click is carried through to the Memberstack checkout, so one click always ends in a checkout; the 4 s deadline keeps that programmatic click inside the browser's transient user-activation window. Residual window: from first paint until loader.js executes. |
| `not-connected-handler.js` | Handles connected/not-connected view toggle |
| `countdown.js` | Countdown timer with localStorage persistence |
| `parrainage-gate.js` | Referral offer page (slug `3-mois-50-parrainage`): loaded instead of `countdown.js` and `shared/stripe-checkout.js`. Without an `?invitation=` code it shows an "invited colleagues only" screen; with one it keeps the code through signup, hides the native Memberstack button and sends `offer: parrainage-3m` + `promotionCode` to `create-checkout-session`, which validates the code server-side. The page carries no coupon. |
| `paiement-integre.js` | Payment on ordotype.fr. Loaded instead of `shared/stripe-checkout.js` when the offer's CMS item sets `window.PAIEMENT_INTEGRE = true` (off by default), or, on the slugs of `PAIEMENT_INTEGRE_SLUGS`, with `?paiement=integre` (SEPA) or `?paiement=carte` (SEPA and card) in the address. `?paiement=stripe` always forces the usual flow; winback and referral offers never use it. The offer button stores the offer in `sessionStorage['ordo-paiement-offre']` and opens `/souscription`. For a visitor, `loader.js` adds the parameter to the signup form's `data-ordo-signup-redirect`, so that the new member goes to `/souscription` too. Switched off, or without a Stripe customer, the page keeps its usual flow |

The loader also removes `signup-duree-offre`, `signup-mode-dexercice`, `signup-statut` and `signup-specialite`. These keys are set by `/inscription/<offer>` pages and copied to Memberstack by `/membership/mes-informations`, where the checkout of this offer returns: without the removal, a visitor who viewed an `/inscription` offer before taking this one would receive its values (see `test/offre-speciale-signup-keys.js`).

### Usage in Webflow

**Header (critical CSS - keep inline to prevent FOUC):**
```html
<style>
#js-clock {
    opacity: 0;
    transition: opacity 450ms;
}
</style>
```

**Footer:**

```html
<script>
// Countdown config
window.COUNTDOWN_CONFIG = {
    slug: "{{wf slug}}",
    expiresAutomatically: {{wf offre-qui-expire-automatiquement}}
};

// Checkout config from CMS fields
window.CMS_CHECKOUT_CONFIG = {
    priceId: "{{wf stripepriceid}}",
    couponId: "{{wf code-promo}}",
    successUrl: window.location.origin + "/membership/mes-informations",
    cancelUrl: window.location.origin + "/inscription-offre-speciale/{{wf slug}}",
    paymentMethods: "{{wf payment-method-types}}".split(','),
    option: 'offre-speciale'
};

// Store in localStorage for new user redirect flow
localStorage.setItem('locat', location.href);
localStorage.setItem('signup-type-de-compte', "{{wf type-de-compte}}");
localStorage.setItem('signup-comment', "{{wf commentaire}}");
localStorage.setItem('signup-partnership-city', "{{wf partnership-city}}");
localStorage.setItem('signup-price-id', "{{wf stripepriceid}}");
localStorage.setItem('signup-coupon-id', "{{wf code-promo}}");
localStorage.setItem('signup-cancel-url', window.location.origin + "/inscription-offre-speciale/{{wf slug}}");
localStorage.setItem('signup-success-url', window.location.origin + "/membership/mes-informations");
localStorage.setItem('signup-payment-methods', "{{wf payment-method-types}}");
</script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/inscription-offre-speciale/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Required DOM Elements

**Not Connected Handler:**
- `#not-connected-animation` - Button to trigger view switch
- `#page-wrapper-connected` - Container for connected users
- `#page-wrapper-not-connected` - Container for non-connected users

**Opacity Reveal:**
- `#js-clock` - Countdown clock container (revealed on page load)

**Countdown Timer:**
- `[ms-code-time-day]` - Days display (initial value as attribute)
- `[ms-code-time-hour]` - Hours display (initial value as attribute)
- `[ms-code-time-minute]` - Minutes display (initial value as attribute)
- `[ms-code-time-second]` - Seconds display (initial value as attribute)
- `[ms-code-countdown="hide-on-end"]` - Elements to remove when timer ends (optional)
- `[ms-code-countdown="display-on-end"]` - Elements to show when timer ends (optional)

### Button Requirements

The page needs two buttons with specific IDs:
- `signup-rempla-from-decouverte` - Shown for non-Stripe users (Memberstack-native checkout; clicks held by loader.js for cached Stripe customers, see Files)
- `signup-rempla-stripe-customer` - Shown for existing Stripe customers (ships with the `hidden` class; revealed by shared/stripe-checkout.js)

### Console Prefixes

- `[OrdoOffreSpeciale]` - Loader
- `[NotConnectedHandler]` - View toggle
- `[OpacityReveal]` - Clock reveal (from shared)
- `[Countdown]` - Countdown timer
- `[StripeCheckout]` - Checkout (from shared)
- `[WinbackGate]` - Gate des offres réservées aux désabonnés (voir ci-dessous)

### Offre réservée aux désabonnés (winback)

Un item de cette collection peut être réservé aux personnes désabonnées depuis
moins de 31 jours, via le champ CMS **« Réservé aux désabonnés ? »**. Le lien
envoyé dans les mails winback Brevo est une **URL nue**, sans paramètre :

```
https://www.ordotype.fr/inscription-offre-speciale/<slug>
```

**La connexion Memberstack vient avant l'offre.** Une première version passait
l'identifiant membre dans l'URL pour éviter la connexion, mais un lien d'e-mail
qui mène à une page de paiement sans que le médecin ait vu qu'il était sur son
compte ressemble à du phishing. Pour cette audience, la lisibilité vaut mieux que
les points de conversion gagnés en sautant la connexion.

Un identifiant dans l'URL n'aurait de toute façon rien prouvé : **le droit à
l'offre se juge sur la fiche Stripe du client**, jamais sur un paramètre que
n'importe qui peut écrire. La session, elle, est authentifiée.

**Le coupon ne doit pas être dans la page.** Le champ CMS `Code_promo_ID` reste
**vide** sur un item winback : c'est `create-checkout-session` qui applique
l'offre après avoir revérifié l'éligibilité. Sans ça, le coupon serait lisible
dans le HTML et le bouton Memberstack natif l'appliquerait sans aucun contrôle.
Conséquence utile : si le champ ou le script tombe, la page vend au prix normal,
jamais l'inverse.

**Config supplémentaire dans le custom code du gabarit :**

```html
window.WINBACK_GATE = {{wf reserve-aux-desabonnes}};
```

`loader.js` remplace alors `countdown.js` et `shared/stripe-checkout.js` par
`winback-gate.js` dans la liste de base, par filtrage et non par une liste
parallèle : `not-connected-handler.js` et `shared/opacity-reveal.js` restent
chargés, et tout script ajouté à la page plus tard s'applique aux deux modes.

Le gate :

1. masque les **deux** autres CTA du bloc. `#signup-rempla-from-decouverte`
   (checkout Memberstack natif) et `#not-connected-animation` ouvrent des
   parcours que le serveur ne contrôle pas. Le second est celui que Memberstack
   montre aux visiteurs **déconnectés**, donc à la cible même du winback : le
   laisser visible mettrait un « En profiter » mort en première position ;
2. rend `#signup-rempla-stripe-customer` visible mais inerte pendant la
   vérification, donc rien ne peut partir avant le verdict ;
3. appelle `winback-eligibility` avec l'identité de la session, en préférant le
   `cus_…` du cache quand il est là, ce qui évite au serveur un appel à l'API
   Memberstack pour traduire `mem_` en `cus_` ;
4. non éligible : remplace `.main-wrapper` par l'écran « offre expirée », en
   gardant la barre de navigation et le footer qui l'encadrent. Un abonné en
   cours (motif serveur `active_subscription`) voit à la place « Votre abonnement
   est en cours » : l'offre est réservée aux médecins qui ont résilié, et lui
   parler d'un délai passé ou d'une reprise serait faux. Aucun écran ne nomme la
   remise : elle vit dans le titre CMS de la page et dans le coupon du serveur
   (le script disait « 6 mois offerts » quand la page vendait « 6 mois à -50 % »). **Rien à ajouter
   dans Webflow** : l'écran est construit par le script, comme la modale de
   `offre-annulation/cancel-reason-modal.js`. La durée annoncée vient du serveur
   (`windowDays`), pour qu'un changement de `WINBACK_WINDOW_DAYS` ne laisse pas
   la page raconter 31 jours quand le serveur en accorde 45 ;
5. pas de session, le cas normal après une résiliation : écran « connectez-vous
   pour récupérer votre offre », avec un CTA vers
   `/membership/login-redirect-rempla?redirect=<page courante>`. **Pas** l'écran
   expiré : tant qu'on ne sait pas qui est là, l'éjecter serait faux une fois sur
   deux. Un écran et un clic plutôt qu'une redirection d'autorité, parce qu'on
   arrive d'un lien d'e-mail et qu'un rebond immédiat vers une page de connexion
   inquiète autant qu'il informe.

   Le retour est assuré par une chaîne existante : la page de connexion écrit la
   cible dans `localStorage.locat`, Memberstack renvoie sur
   `/membership/successful-login` après la connexion **et après la 2FA**, et
   cette page relit `locat` pour ramener ici, avec son propre anti-boucle de 5 s ;
6. éligible : câble le bouton sur `create-checkout-session` avec
   `offer: 'winback-6m'`, puis écrit la vraie date limite dans la clé localStorage
   que lit `countdown.js` et ne charge le compteur **que si l'écriture a réussi**.

Le `successUrl` du paiement est forcé sur `/membership/prise-en-main`, la page de
bienvenue, au lieu du `/membership/mes-informations` que le gabarit impose à
toutes les offres : pour un médecin qui revient, un formulaire de profil est un
accueil étrange. Il est connecté à ce moment-là, donc pas de détour nécessaire.

Ce dernier point n'est pas une précaution théorique : les attributs
`ms-code-time-*` du gabarit sont vides, donc sans la clé `countdown.js` calcule
une date limite égale à maintenant, se croit expiré et supprime les
`[ms-code-countdown="hide-on-end"]`, c'est-à-dire le bloc qui contient le bouton.
En navigation privée Safari, un éligible se retrouverait devant « Offre expirée »
sans bouton.

Chemins dégradés, tous testés : endpoint en panne, endpoint qui ne répond pas
(borne à 8 s), CDN qui ne sert pas le compteur. Dans tous les cas le bouton reste
actif et vendable. Une panne ne doit pas éjecter un désabonné légitime, et le
verrou qui compte est de toute façon côté serveur.

#### Tester la page

Le cas qui compte demande un abonnement résilié il y a moins de 31 jours :
impossible à fabriquer sur son propre compte, et on ne se connecte pas à celui
d'un client. Deux paramètres d'URL, qui répondent à deux besoins différents.

| Paramètre | Ce qu'il fait | Ce qu'il n'est pas |
|-----------|---------------|--------------------|
| `?winback_preview=login\|expired\|active\|offer` | Affiche l'écran demandé sans appeler le serveur (`active` = refus d'un abonné en cours) | Il n'accorde rien : sur `offer`, le bouton part quand même vers `create-checkout-session`, qui refuse un non-éligible. Aucun événement GA4 n'est émis |
| `?winback_test=cus_…` | Fait juger l'éligibilité sur ce client Stripe | Il ne prouve rien : le serveur ne l'honore que si le client est listé dans `WINBACK_TEST_CUSTOMERS`, vide en temps normal. La règle Stripe tourne pour de vrai sur ce dossier, un client de test qui ne la satisfait pas est refusé comme les autres |

L'aperçu sert à relire textes et mise en page à deux. Le mode test sert à
éprouver la chaîne complète, GA4 compris : ses événements **sont** émis, avec
`winback_test: true` pour pouvoir les exclure des rapports.

Fabriquer un client éligible prend trois appels Stripe, sans carte et sans un
centime : voir la section « Tester le chemin éligible » du README de
`netlify-stripe-checkout-sessions`.

#### Mesure (GA4 via GTM-MPMWHVV)

| Événement | Quand | Paramètres |
|-----------|-------|------------|
| `winback_login_required` | Écran « connectez-vous » affiché | — |
| `winback_login_click` | Clic sur « Se connecter » | — |
| `winback_offer_shown` | Bouton activé | `days_left`, `reason` (`eligible`, `check_unavailable`, `check_failed`) |
| `winback_refused` | Écran « offre expirée » affiché | `reason` (motif renvoyé par le serveur, ou `refused_at_checkout`) |
| `stripe_signup_click` | Clic sur le CTA | `option: winback-6m` — événement existant, déjà câblé dans GTM |

Tous portent aussi `member_id`, `page_location` et `winback_test`. Les quatre
premiers sont ce qui rend mesurable le passage **écran de connexion → offre**,
c'est-à-dire l'arbitrage « connexion d'abord » lui-même. Sans eux, seul le clic
final est visible et l'on ne sait pas ce qu'on a perdu avant.

Prérequis GTM : les déclencheurs, balises et DLV correspondants sont créés par
`webflow-scripts/gtm/add_winback_tracking.py` (dry-run par défaut).

---

## Probleme de Paiement Page (`/membership/probleme-de-paiement`)

Payment problem page for users with past-due subscriptions. Allows them to add a new payment method.

### Files

| File | Purpose |
|------|---------|
| `access-guard.js` | Redirects non-members and users without payment issues |
| `loader.js` | Loads shared/stripe-setup-session.js with SEPA config |

### Usage in Webflow

**Header (must run early for access control):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/probleme-de-paiement/access-guard.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/probleme-de-paiement/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Access Control Logic

The `access-guard.js` script:
1. Redirects non-logged users to homepage
2. Checks if any plan has `REQUIRES_PAYMENT` status
3. Checks if user has SEPA temporary plan (`pln_sepa-temporary-lj4w0oky`)
4. If no payment issue OR has SEPA temporary plan: redirects to homepage, **without adding any plan**

The past-due plan (`pln_brique-past-due-os1c808ai`) means "the member chose to continue with limited access": the homepage and pathology pages then stop sending them here on a failed payment. It is added only by the page's "Continuer avec un accès limité" button (`data-ms-plan:add`), never by the guard. The homepage ↔ payment page round trip is cut by the `paymentPageSeenTs` marker (set by `loader.js`, read by `isPaymentPageSeenRecently` in `shared/memberstack-utils.js`). Test: `node test/access-guard-sans-brique.js`

### Button Requirements

The page needs two buttons with specific IDs:
- `setupBtnNoStripeId` - Shown for non-Stripe users
- `setupBtnStripeId` - Shown for existing Stripe customers

### Console Prefixes

- `[AccessGuard]` - Access control
- `[OrdoProblemePaiement]` - Loader
- `[StripeSetup]` - Setup session handling (from shared script)

---

## Probleme de Paiement CB Page (`/membership/probleme-de-paiement-cb`)

Payment problem page variant offering Card + SEPA payment methods. This is the CB (Card) variant.

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads shared/stripe-setup-session.js with Card + SEPA config |

### Usage in Webflow

**Header (uses same access-guard as SEPA variant):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/probleme-de-paiement/access-guard.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/probleme-de-paiement-cb/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Button Requirements

The page needs two buttons with specific IDs:
- `setupBtnNoStripeId` - Shown for non-Stripe users
- `setupBtnStripeId` - Shown for existing Stripe customers

### Console Prefixes

- `[AccessGuard]` - Access control (from probleme-de-paiement)
- `[OrdoProblemePaiementCB]` - Loader
- `[StripeSetup]` - Setup session handling (from shared script)

---

## Cancellation Pages (Shared Script)

These pages all use the shared `redeem-cancel-forms.js` script:
- `/membership/annulation-abonnement` - Main subscription cancellation
- `/membership/offre-annulation` - Retention offer with countdown
- `/membership/desabonnement-module-ordotype` - Module unsubscription (Soins palliatifs)
- `/membership/desabonnement-module-rhumato` - Module unsubscription (Rhumatologie)

### Shared Script

| File | Purpose |
|------|---------|
| `shared/redeem-cancel-forms.js` | Handles redeem and cancel form submissions with Stripe Customer ID injection. Reports every failure branch (init without Memberstack, form not found, network, timeout, non-200) and injects `shared/error-reporter.js` itself when the page has no loader. A form carrying `data-ordo-action="<action>"` is sent instead to `webhooks.ordotype.fr/.netlify/functions/member-forms` with the member session token (`Authorization: Bearer`) and its own non-identity fields; the server reads the member from the session. Forms without the attribute are posted to their own action as before. Test: `node test/redeem-cancel-forms.js` |
| `offre-annulation/cancel-reason-modal.js` | Exit-reason popup, `/membership/offre-annulation` only. Builds its own markup and CSS, so there is nothing to add in Webflow. |
| `offre-annulation/pause-form.js` | Pause form (`#pause-form`), `/membership/offre-annulation` only. Same rule as the shared script: a form carrying `data-ordo-action="<action>"` is sent to the member-forms endpoint with the member session token and its own non-identity fields (the prefilled customer, member and subscription ids stay in the page); a form without the attribute is posted to its own action as before. A second submit while one is pending is ignored. A logged out visitor sends nothing and gets a sign-in message whose link brings them back to the page (`PauseFormNoSession`); a 409 from the endpoint shows that the pause is not available for the subscription, with a link to the account's subscriptions tab, and keeps the form hidden (`PauseFormNotEligible`). Test: `node test/pause-form.js` |

### Usage in Webflow

**For annulation-abonnement and desabonnement-module (no countdown):**

These pages have no loader, so `redeem-cancel-forms.js` fetches `shared/error-reporter.js` on its own (same pinned ref as its own `src`, `@main` if it cannot be resolved). Nothing to add to the embed.

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js" crossorigin="anonymous"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/redeem-cancel-forms.js"></script>
```

**For offre-annulation (with countdown):**

Header (critical CSS - keep inline to prevent FOUC):
```html
<style>
#js-clock {
    opacity: 0;
    transition: opacity 450ms;
}
</style>
```

Footer:
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/offre-annulation/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js" crossorigin="anonymous"></script>
```

### Required DOM Elements

**Redeem Form (optional - for retention offers):**
```html
<form id="redeem-form" action="YOUR_MAKE_WEBHOOK_URL" method="POST">
    <input type="hidden" id="stripeCustomerId" name="stripeCustomerId" value="">
    <input class="button is-gradient" type="submit" value="Profiter de l'offre">
</form>

<div id="waiting-message-redeem" style="display: none;">Patientez...</div>
<div id="success-message-redeem" style="display: none;">Merci ! Votre offre a été appliquée.</div>
<div id="error-message-redeem" style="display: none;">Une erreur est survenue. Veuillez réessayer ou contacter le support à <a href="mailto:contact@ordotype.fr">contact@ordotype.fr</a>.</div>
```

**Cancel Form (optional):**
```html
<form id="cancel-form" action="YOUR_MAKE_WEBHOOK_URL" method="POST">
    <input type="hidden" id="stripeCustomerIdCancel" name="stripeCustomerId" value="">
    <input class="button red" type="submit" value="Résilier">
</form>

<div id="waiting-message-cancel" style="display: none;">Patientez...</div>
<div id="success-message-cancel" style="display: none;">Votre abonnement a été résilié. Vous allez être redirigé...</div>
<div id="error-message-cancel" style="display: none;">Une erreur est survenue. Veuillez réessayer ou contacter le support à <a href="mailto:contact@ordotype.fr">contact@ordotype.fr</a>.</div>
```

### Exit-reason popup (offre-annulation only)

`cancel-reason-modal.js` asks why the member is leaving **before** the
cancellation goes through, then writes the answer to the `Motifs formulaire` tab
of the "Motifs désinscriptions" GSheet through the `cancel-reason` Netlify
function (repo `ordotype-webhooks`).

- Nothing to add in Webflow: the popup builds its own markup and its own CSS.
- Colours come from the **design system** variables of the Webflow stylesheet
  (`--primary-500`, `--base-900`, `--neutral-400/500`, `--gris300`, `--error-*`),
  not from the page embed, which has blues of its own. Every `var()` carries a
  hard-coded fallback so the popup still renders correctly if it is ever served
  on a page where the tokens are not loaded.
- Six reasons, several can be ticked; `Autre` reveals a free-text field.
- The copy exists to remove one specific misunderstanding: the member has just
  clicked "annuler mon abonnement" and believes they are done. So the title is
  "Dernière étape avant la résiliation", the first words are "Votre abonnement
  n'est pas encore résilié", the question is labelled `obligatoire`, and the way
  out reads "Finalement, je ne résilie pas".
- The answer is delivered **once**, through `navigator.sendBeacon`, with `fetch`
  only as a fallback when the beacon is refused. Do not put them back in a
  primary/`catch` pair: with `keepalive`, a page that navigates away mid-request
  (which is what a cancellation does) still delivers it while rejecting the
  promise, so the fallback duplicated the row (seen in production 2026-08-27).
- The submit button carries `aria-disabled` rather than `disabled` — a disabled
  button emits no click, so a member who insists would get no explanation.
  Clicking it while nothing is ticked shows an inline alert instead.
- It listens on `#cancel-form` in capture and stops the propagation, so it runs
  **before** `redeem-cancel-forms.js`; once the reason is given it calls
  `requestSubmit()` again behind a flag and the cancellation resumes untouched.
  It is loaded ahead of `redeem-cancel-forms.js` on purpose: listeners on the
  same element fire in registration order.
- Closing without answering (×, `Échap`, backdrop, "Revenir en arrière") is
  giving up on cancelling, not skipping the question: nothing is recorded and
  the popup comes back at the next click.
- Once a reason is given it is remembered per member (`sessionStorage`), so a
  retry after a failed webhook does not ask twice nor write a second row.
- The reason is also copied into `#cancel-form`, `#redeem-form` and
  `#pause-form` as `cancelReasonCodes` / `cancelReasonLabels` /
  `cancelReasonOther`. Make ignores fields it does not know, so nothing breaks
  until someone re-determines the webhook structure to map them.
- Writing the reason never blocks a cancellation: the request is fire-and-forget
  and a failure only reaches Sentry.
- `TRIGGER` at the top of the file switches between `'cancel'` (default: the
  popup opens on the « annuler mon abonnement » click and is dismissible) and
  `'load'` (the popup opens on arrival and gates the offer grid, with no way
  out but leaving the page — that variant catches the reason of the members who
  end up accepting the 50 % or the pause too).

Reason codes (`REASONS`) must stay aligned with the table in the Netlify
function: the browser only sends codes, the French labels written to the sheet
are rebuilt server-side.

**Opacity Reveal (offre-annulation only):**
- `#js-clock` - Countdown clock container (revealed on page load)

**Countdown (offre-annulation only):**
```html
<div ms-code-time-hour="0">00</div>
<div ms-code-time-minute="15">00</div>
<div ms-code-time-second="0">00</div>
<div ms-code-time-millisecond="0">00</div>

<!-- Optional: elements to hide/show when countdown ends -->
<div ms-code-countdown="hide-on-end">This will be removed when timer ends</div>
<div ms-code-countdown="show-on-end" style="display: none;">This will show when timer ends</div>
```

With a unit label (`/membership/gerer-son-offre-de-stockage`: `<span>` inside `.spacing-left`, in the
same `.time` box as the number), `shared/countdown.js` drops the leading zero and makes the label agree
(« 1 minute 53 secondes », 0 and 1 singular). Without a label the number keeps two digits, as above.
Test: `node test/countdown-accord.js`

### Console Prefixes

- `[OrdoOffreAnnulation]` - Loader (offre-annulation only)
- `[CancelReason]` - Exit-reason popup (offre-annulation only)
- `[OpacityReveal]` - Clock reveal (from shared)
- `[Countdown]` - Countdown timer (offre-annulation only)
- `[RedeemCancelForms]` - Form handling (from shared)

---

## Fin Internat Page (`/membership/fin-internat`)

Subscription upgrade page for interns finishing their internship. Offers a discounted subscription to continue access.

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads core.js + shared/stripe-checkout.js from its own version, sets config (SEPA only) |
| `ab-test.js` | A/B test redirect (10% to /membership/fin-internat-v2) |
| `geo-redirect.js` | Geographic redirection |
| `styles.js` | Custom CSS for heading font weight |
| `core.js` | Stores URL, marks the page as seen, marks a click on an offer button |

### Usage in Webflow

**Header (for redirects and styles - must run early):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/geo-redirect.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/ab-test.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/styles.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Button Requirements

The page needs two buttons with specific IDs:
- `signup-rempla-from-decouverte` - Shown for non-Stripe users
- `signup-rempla-stripe-customer` - Shown for existing Stripe customers

### Configuration

The loader sets up `window.STRIPE_CHECKOUT_CONFIG`:
- `priceId`: `price_1REohrKEPftl7d7iemVKnl9Y`
- `couponId`: `IJqN4FxB`
- `paymentMethods`: `['sepa_debit']`
- `option`: `fin-internat`

### Console Prefixes

- `[OrdoFinInternat]` - Loader
- `[ABTestFinInternat]` - A/B test
- `[FinInternatCore]` - Core
- `[StripeCheckout]` - Checkout (from shared script)

### End of internship

`OrdoMemberstack.getEndOfInternship()` (`shared/memberstack-utils.js`) is the single rule, whatever the declared statut: semestre `Internat terminé`, a live plan in `END_OF_INTERNSHIP_PLAN_IDS` and no live plan in `KEEPS_ACCESS_PLAN_IDS`.

| Flag | Condition | Used by |
|------|-----------|---------|
| `lockContent` | account older than 15 days, no offer button clicked on the page in the last hour | `pathology/fin-internat-paywall.js` |
| `redirect` | `lockContent`, no plan in `PAID_MODULE_PLAN_IDS`, page not seen in the last 24 h | `homepage/member-redirects.js`, `pathology/member-redirects.js` |
| `banner` | account younger than 15 days | same |

localStorage keys:
- `finInternatSeenTs`: set by the redirects just before leaving for the page, and by `core.js` on the page.
- `finInternatActionTs`: set by `core.js` on a click on an offer button (`btnNoStripeId` / `btnStripeId` of `STRIPE_CHECKOUT_CONFIG`, or a Memberstack plan button). The paywall does not read `justPaidTs`.

The paywall only applies when `premium-pages` content sits outside the paywall card (module pages are gated by their own group). It leaves the card to `sau-paywall.js` while its restriction applies, and puts the same wrapper node back if Memberstack or `sau-paywall.js` removes it (`iframe-handler.js` keeps the node it found at init). Test: `node test/fin-internat.js`.

**Deploying a change:** the homepage, pathology and fin-internat loaders each propagate their own pin. Move the four pins (`homepage/loader.js`, `pathology/loader.js`, `fin-internat/loader.js`, `fin-internat-v2/loader.js`) to the same commit and republish once: otherwise the pages and the redirects disagree on the keys above.

---

## Fin Internat V2 Page (`/membership/fin-internat-v2`)

This is the B variant of the A/B test. Main differences from V1:
- No A/B test script (this IS the B variant)
- Payment methods include both `card` and `sepa_debit`
- Different geo-redirect ID

### Files

| File | Purpose |
|------|---------|
| `loader.js` | Loads core.js + shared/stripe-checkout.js from its own version, sets config (Card + SEPA) |
| `geo-redirect.js` | Geographic redirection (different ID than V1) |
| `styles.js` | Custom CSS for heading font weight |
| `core.js` | Same as V1 |

### Usage in Webflow

**Header (for redirects and styles - must run early):**
```html
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat-v2/geo-redirect.js"></script>
<script src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat-v2/styles.js"></script>
```

**Footer:**
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat-v2/loader.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

### Button Requirements

The page needs two buttons with specific IDs:
- `signup-rempla-from-decouverte` - Shown for non-Stripe users
- `signup-rempla-stripe-customer` - Shown for existing Stripe customers

### Configuration

The loader sets up `window.STRIPE_CHECKOUT_CONFIG`:
- `priceId`: `price_1REohrKEPftl7d7iemVKnl9Y`
- `couponId`: `IJqN4FxB`
- `paymentMethods`: `['sepa_debit', 'card']`
- `option`: `fin-internat-v2`

### Console Prefixes

- `[OrdoFinInternatV2]` - Loader
- `[FinInternatV2Core]` - Core
- `[StripeCheckout]` - Checkout (from shared script)

---

## Connexion 2FA Page (`/membership/connexion-2fa`)

Crisp chat integration with Memberstack data and custom button handler.

### Files

| File | Purpose |
|------|---------|
| `crisp.js` | Loads Crisp, extracts Memberstack data, handles chat button |

### Usage in Webflow

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/connexion-2fa/crisp.js"></script>
```

### Features

- Reads Memberstack data from `localStorage` (`_ms-mem` key)
- Pushes member ID and email to Crisp session
- Custom button handler for `#openCrispChatBot` element
- Sends webhook to Make when chat is opened via button

### Console Prefixes

- `[Crisp]` - Crisp integration

---

## Keep Crisp Separate

```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js"></script>
```

---

## Loaders: order and failures

`homepage/loader.js`, `account/loader.js`, `mes-informations/loader.js` and `mes-informations-cms/loader.js` share one queue block, kept identical (checked by `test/loader-resilience.js`).

- Repository scripts are inserted at once with `async = false`: fetched in parallel, run in insertion order. A script that fails to load is skipped and reported once the queue has run, so `error-reporter.js` is there to send it. A script that never answers still holds the ones after it.
- Crisp loads on its own and never holds the queue.
- `shared/profile-submit-trim.js` follows `error-reporter.js` in the account, mes-informations and mes-informations-cms queues: it only adds a capture `submit` listener.
- `phone-input.js` is the last entry of the ordered queue, so it is fetched in parallel with the others and runs last. It owns intl-tel-input: the library, its stylesheet and its formatting helpers are fetched only once a phone field is on screen, so a page whose field stays hidden asks cdnjs for nothing. The stylesheet is requested first and the field waits for it (2 s ceiling) because the library measures the flag to compute the field padding. A library that fails, or is still missing after 15 s, is reported and the field stays a plain input; if it lands later the field is still built (`test/phone-input-utils.js`).
- A form submitted while the field is still unbuilt (hidden the whole time) is reported once per page and never blocked: the raw value posts, but it does not go unnoticed.
- 🔴 Deploying that split: `loader.js` and `phone-input.js` must change together. A visitor holding a fresh `loader.js` (no library) and a 7-day-old cached `phone-input.js` (waits for a library nobody loads) would get no phone field at all. Pinned pages are safe, since `phone-input.js` inherits the loader's pin; `@main` pages are not, so pin them in the same deploy, or purge both URLs before the loaders go out.

## Cache Busting

jsDelivr caches files. To force an update after pushing changes:

**Option A:** Use a version tag
```html
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@v1.0.0/account/loader.js"></script>
```

**Option B:** Purge cache manually

**Important:** jsDelivr has two cache layers:
1. **Edge cache** — cleared by the purge API (instant)
2. **Branch resolution cache** (`@main` → commit hash) — cached up to 12 hours, NOT clearable via purge

After purging, if changes still don't appear, use a commit-specific URL to bypass the branch cache: `@<commit-hash>` instead of `@main`.

**Pinned embeds are NOT deployed by purging.** Some Webflow embeds pin a
commit instead of `@main` (verified live 2026-08-24: the homepage loads
`homepage/loader.js@4e368f3` and pathology pages load
`pathology/loader.js@ad8295a`, and each loader propagates its own pin to
every sub-script it loads). Commit-pinned jsDelivr URLs are immutable:
shipping a change to those pages means bumping the pinned hash in the
Webflow custom code (then republishing the site), not purging. In
particular, `homepage/cgu-modal.js` and `pathology/scroll-anchor.js` are
ONLY ever served through those pinned loaders: they deploy exclusively
via a pin bump and are deliberately absent from the purge list below.

`mes-informations/phone-input.js` is the awkward case: it is served `@main`
by `mes-informations-cms/loader.js` (so it IS in the purge list), but the
homepage reaches the same file through the pinned `homepage/loader.js`, which
propagates its pin. Shipping a change to that file therefore takes BOTH a
purge and a homepage pin bump, and the homepage is where most of its traffic
is. Purging alone leaves the homepage on the old copy indefinitely.

The site-wide Crisp loader is served from a separate repo
(`william-ordotype/crisp`, embedded `@main` on every page): a change there is
only live after its own purge, so its URL is part of this list.

```
https://purge.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/memberstack-utils.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/error-reporter.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/profile-submit-trim.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/crisp-loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/connexion-2fa/crisp.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/styles.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/subscriptions.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/billing-portal.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/status-selectors.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/siren-finder.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/pause-state.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/tab-hash.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/session-stats-prefetch.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/phone-input.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/mes-informations/phone-input.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/mes-informations-cms/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/mes-informations/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/account/delete-account.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/homepage/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/homepage/countdown.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/homepage/member-redirects.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pathology/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing-v2/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing/stripe-checkout.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pricing-v2/stripe-checkout.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/ordonnances/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/conseils-patients/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/signup-rempla-v2/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/inscription-en-cours/auto-checkout.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/inscription-offre-speciale/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/inscription-offre-speciale/paiement-integre.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/paiement/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/paiement/paiement.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pathology/styles.css
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pathology/countdown.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/pathology/member-redirects.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/global-styles.css
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/global-utils.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/cookie-consent.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/ordonnances/styles.css
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/conseils-patients/styles.css
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/moyen-de-paiement/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/moyen-de-paiement/ab-test.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/stripe-setup-session.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/moyen-de-paiement-cb/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/probleme-de-paiement/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/probleme-de-paiement/access-guard.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/probleme-de-paiement-cb/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/offre-annulation/countdown.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/redeem-cancel-forms.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/moyen-de-paiement-ajoute/success.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/ab-test.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/geo-redirect.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/styles.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat/core.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat-v2/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat-v2/geo-redirect.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat-v2/styles.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/fin-internat-v2/core.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/syndicats-dinternes/core.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/syndicats-dinternes/modal.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/syndicats-dinternes/partnership-city.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/accordion.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/cookiesManager.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/hideElementOnClick.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/showElementAfterDelay.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/tabs.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/toast.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/toggleElementsOnClick.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/shared/external-backups/toggleSwitch.js
```
