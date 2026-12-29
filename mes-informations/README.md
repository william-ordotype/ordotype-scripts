# Mes Informations Scripts

Consolidated scripts for the 6 `/membership/mes-informations*` Webflow pages. All pages share one `loader.js` entry point and use a per-page `window.MES_INFOS_CONFIG` object to toggle features.

## Pages

| Page | Key features |
|------|-------------|
| `mes-informations` | Full form: RPPS, statut selectors, sync 5 fields |
| `mes-informations-praticien` | Forces statut=Medecin, justPaidTs au retour d'un paiement |
| `mes-informations-praticien-sepa` | Same as praticien + Stripe checkout redirect |
| `mes-informations-internes` | Forces statut=Interne |
| `mes-informations-internes-assos` | Partnership city from sessionStorage/cookie, no RPPS |
| `mes-informations-module` | Statut selectors, sync 3 fields |

## Files

| File | Description |
|------|-------------|
| `loader.js` | Entry point — loads shared utils, Crisp, then all scripts (`phone-input.js` last, and it fetches intl-tel-input itself), from the same version as itself (pin `…/ordotype-scripts@<sha>/mes-informations/loader.js` to pin them all; any other URL falls back to `@main`) |
| `core.js` | Reads `MES_INFOS_CONFIG`, exposes `window.OrdoMesInfos`, sets `locat` |
| `styles.js` | Injects `.iti` CSS width fixes |
| `rpps.js` | RPPS checkbox — text configurable via `rppsText`, null to disable |
| `memberstack-sync.js` | Syncs localStorage fields to Memberstack + optional forced statut. Only fields whose value differs from the member are sent, nothing at all when everything is already saved (each `updateMember` is one `member.updated`). Publishes `OrdoMesInfos.syncDone` (the fields it wrote). Test: `node test/mes-infos-sans-reecriture.js` |
| `statut-selectors.js` | Shows/hides semestre, mode-exercice, specialite based on statut |
| `keep-unlisted-values.js` | A saved semestre missing from the list is added as an option for this member and shown, so saving the form keeps it (also loaded by the CMS pages). Test: `node test/mes-infos-valeurs-hors-liste.js` |
| `required-if-visible.js` | Sets `required` on visible `[ms-code="required-if-visible"]` inputs |
| `phone-input.js` | intl-tel-input initialization on `[ms-code-phone-number]` inputs; spaced while typing, E.164 on submit (see the root README) |
| `payment-return.js` | After a payment (`ordo_checkout=cs_…` or `fromCheckout=true`), a visitor who is not logged in gets « Inscription bien enregistrée » and a login button instead of an empty card (Memberstack removes the profile form); `locat` brings them back after login. Test: `node test/mes-infos-payment-return.js` |
| `checkout.js` | Stripe checkout form handler — sends `payment_method_types` to Netlify (praticien-sepa only) |
| `partnership-city.js` | Partnership city from sessionStorage/cookie (internes-assos only); none found and none saved: reported, the field is left as it is. Waits for `memberstack-sync.js` (15 s ceiling), which also writes `airtablerecordid` from `userId`, then sends only what changes: one write per load unless both scripts have a real change. Tests: `node test/partnership-city.js`, `node test/mes-infos-sans-reecriture.js` |

## Webflow setup

### Header (keep inline)

```html
<!-- Finsweet: CMS Select or Attributes v2 depending on page -->
<script async src="https://cdn.jsdelivr.net/npm/@finsweet/attributes-cmsselect@1/cmsselect.js"></script>

<!-- Geotargetly callback (pages with the hidden user_country field) -->
<script>
function geotargetly_loaded(){
  var el = document.getElementById('user_country');
  if (!el) return;
  var nom = '';
  try { nom = ordoPaysFr(geotargetly_country_code()); } catch (e) {}
  el.value = nom || geotargetly_country_name();
}
</script>

<!-- Page config (see below for per-page values) -->
<script>
window.MES_INFOS_CONFIG = { /* ... */ };
</script>
```

### Footer (keep inline)

```html
<!-- Loader (single script replaces all previous inline scripts) -->
<script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/mes-informations/loader.js"></script>

<!-- Visitor country (replaces the inline Geotargetly snippet) -->
<script async src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@<sha>/shared/visitor-country.js"></script>
```

`shared/visitor-country.js` fills the hidden `user_country` field:

- time zone `Europe/Paris`: the field gets `France` on load and again at
  submit (document capture listener, before Memberstack reads the form,
  since Memberstack pre-fills the field with the stored country). Geo
  Targetly is not called, so these views no longer count against its quota.
- any other time zone, or no readable time zone: the Geo Location script is
  loaded as before (site-wide ID `-P234oQIZlygUwMR-CIg`, `privacy`); the
  header callback above writes the country.
- no `user_country` field on the page: nothing happens.

Pages using it: the six static Mes informations pages (`mes-informations`,
`-praticien`, `-praticien-sepa`, `-internes`, `-module`,
`specialite-medicale-manquante`) and the CMS template `/mes-informations/<slug>`.
Test: `node test/visitor-country.js`

## Config reference

```js
window.MES_INFOS_CONFIG = {
  rppsText: 'RPPS absent ou obtention en attente', // string = checkbox text (this one when omitted), null = disable RPPS
  forceStatut: null,              // 'Medecin' | 'Interne' | 'Paramédical' | null
  syncFields: [],                 // [{ key: 'localStorage-key', msField: 'memberstack-field' }]
  fillOnlyFields: [],             // same shape; only fills an empty field on an account < 24 h old
  setJustPaidTs: false,           // justPaidTs (24 h), seulement au retour d'un paiement (ordo_checkout=cs_… ou fromCheckout=true)
  showStatutSelectors: false,     // show semestre/mode-exercice/specialite visibility logic
  showRequiredIfVisible: true,    // conditional required attr on visible inputs
  enableCheckout: false,          // load checkout.js (Stripe redirect)
  checkoutPaymentMethods: ['sepa_debit'], // payment methods for Stripe checkout
  enablePartnershipCity: false    // load partnership-city.js (sessionStorage/cookie sync)
};
```

`forceStatut` only replaces the statuts listed for it in `REPLACEABLE_STATUTS` (`memberstack-sync.js`):

| Forced statut | Replaces | Keeps |
|---|---|---|
| `Interne` | empty | every other statut, `Medecin` and `Résident` included |
| `Paramédical` | empty, `IDE` | every other statut, `Medecin` included |
| `Medecin` (not in the table) | any other statut | — |

A statut that is kept is not sent; the other fields of the page are still synced. Statuts are compared without
accents or case: `Medecin` and `Médecin` are the same statut, so forcing one never rewrites the other (stored
values are moving to the accented form, 11/2026). Test: `node test/force-statut.js`.

## Per-page configs

### mes-informations (default)
```js
window.MES_INFOS_CONFIG = {
  rppsText: 'RPPS absent ou obtention en attente',
  syncFields: [
    { key: 'signup-comment', msField: 'comment' },
    { key: 'signup-type-de-compte', msField: 'type-de-compte' },
    { key: 'userId', msField: 'airtablerecordid' },
    { key: 'signup-partnership-city', msField: 'partnership-city' },
    { key: 'signup-duree-offre', msField: 'duree-de-loffre' },
    { key: 'signup-mode-dexercice', msField: 'mode-dexercice' }
  ],
  fillOnlyFields: [
    { key: 'signup-statut', msField: 'statut' },
    { key: 'signup-specialite', msField: 'specialite' }
  ],
  showStatutSelectors: true,
  showRequiredIfVisible: true
};
```

Fill-only fields describe the member rather than the offer. They are written only when the member has no value yet and the account was created less than 24 h ago. The matching form field is then updated, once its option exists (the specialité options are added after page load), and a `change` event is dispatched so the statut visibility rules apply. A value already picked on screen is kept.

- Entries of `fillOnlyFields` always follow this rule.
- In `syncFields`, only `mode-dexercice` does (`FILL_ONLY_FIELDS` in `memberstack-sync.js`); the other entries keep their existing behaviour.
- Declare new fill-only fields in `fillOnlyFields`, not in `syncFields`: a cached copy of an older script ignores `fillOnlyFields`, whereas it would write a `syncFields` entry without these checks.

### mes-informations-praticien
```js
window.MES_INFOS_CONFIG = {
  rppsText: 'RPPS absent ou obtention en attente',
  forceStatut: 'Medecin',
  syncFields: [{ key: 'userId', msField: 'airtablerecordid' }],
  setJustPaidTs: true,
  showRequiredIfVisible: true
};
```

### mes-informations-praticien-sepa
```js
window.MES_INFOS_CONFIG = {
  rppsText: 'RPPS absent ou obtention en attente',
  forceStatut: 'Medecin',
  syncFields: [{ key: 'userId', msField: 'airtablerecordid' }],
  setJustPaidTs: true,
  showRequiredIfVisible: true,
  enableCheckout: true
};
```

### mes-informations-internes
```js
window.MES_INFOS_CONFIG = {
  rppsText: 'RPPS absent ou obtention en attente',
  forceStatut: 'Interne',
  syncFields: [
    { key: 'signup-comment', msField: 'comment' },
    { key: 'signup-type-de-compte', msField: 'type-de-compte' },
    { key: 'signup-partnership-city', msField: 'partnership-city' },
    { key: 'userId', msField: 'airtablerecordid' }
  ]
};
```

### mes-informations-internes-assos
```js
window.MES_INFOS_CONFIG = {
  rppsText: null,
  syncFields: [{ key: 'userId', msField: 'airtablerecordid' }],
  enablePartnershipCity: true
};
```

### mes-informations-module
```js
window.MES_INFOS_CONFIG = {
  rppsText: 'RPPS absent ou obtention en attente',
  syncFields: [
    { key: 'signup-comment', msField: 'comment' },
    { key: 'signup-type-de-compte', msField: 'type-de-compte' },
    { key: 'userId', msField: 'airtablerecordid' }
  ],
  showStatutSelectors: true,
  showRequiredIfVisible: true
};
```

## Load order

```
loader.js
  -> shared/memberstack-utils.js
  -> shared/error-reporter.js
  -> shared/profile-submit-trim.js (spécialité, prénom, nom rognés à l'envoi)
  -> shared/crisp-loader.js
  -> styles.js
  -> core.js          (reads MES_INFOS_CONFIG, exposes OrdoMesInfos)
  -> rpps.js          (reads config.rppsText)
  -> memberstack-sync.js (reads config.syncFields + config.forceStatut)
  -> statut-selectors.js (reads config.showStatutSelectors)
  -> keep-unlisted-values.js
  -> required-if-visible.js (reads config.showRequiredIfVisible)
  -> ga4-events.js
  -> payment-return.js (payment return, visitor not logged in)
  -> phone-input.js
  -> checkout.js      (only if config.enableCheckout)
  -> partnership-city.js (only if config.enablePartnershipCity)
```

## Cache busting

After pushing changes, purge jsDelivr cache:

```
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/mes-informations/loader.js
https://purge.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/mes-informations/core.js
...
```

Then hard refresh the Webflow page (Cmd+Shift+R).
