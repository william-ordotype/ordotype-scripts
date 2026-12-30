#!/usr/bin/env node
/**
 * Paiement automatique après inscription, offre perdue en route : la fiche ne fixe
 * ni prix ni retour et la page de l'offre n'a laissé aucune clé. Au lieu de partir
 * au prix par défaut sans coupon, le paiement signale la perte et renvoie, une seule
 * fois, à la page d'offre d'où vient l'inscription. Les parcours qui ont leurs clés,
 * même un prix vide, ne changent pas.
 * Sans page d’offre, la perte n’est signalée qu’une fois la session au prix par défaut
 * créée : un membre déjà abonné renvoyé ici par sa connexion (refus 409 du serveur)
 * part vers « Mon compte » sans alerte.
 * Offre payée sur Ordotype (`paiement` dans l'adresse) : l'offre passe à /souscription.
 * Commencée sur un autre appareil : le serveur la retrouve et ramène à sa page.
 *
 * Usage : node test/inscription-en-cours-offre-perdue.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
// Les renvois par `location.replace` sont notés au lieu d'être tentés.
const SCRIPT = fs.readFileSync(path.join(ROOT, 'inscription-en-cours/auto-checkout.js'), 'utf8')
  .replace(/window\.location\.replace\(/g, 'window.__partir(');
const ORIGIN = 'https://www.ordotype.fr';
const VALIDATION = ORIGIN + '/inscription-en-cours/validation';
const PAGE_OFFRE = ORIGIN + '/inscription-offre-speciale/3';
const MEMBRE = { stripeCustomerId: 'cus_nouveau', id: 'mem_nouveau', auth: { email: 'confrere@exemple.fr' } };
const SESSION_OK = () => ({ ok: true, status: 200, json: () => Promise.resolve({ sessionId: 'cs_test', url: 'https://checkout.stripe.com/cs_test' }) });

const CLES_OFFRE = {
  'signup-price-id': 'price_praticien',
  'signup-coupon-id': 'COUPON_PAGE',
  'signup-cancel-url': PAGE_OFFRE,
  'signup-success-url': ORIGIN + '/membership/mes-informations',
  'signup-payment-methods': 'sepa_debit',
};

const REFUS = (corps) => () => ({ ok: false, status: 409, json: () => Promise.resolve(corps), text: () => Promise.resolve(JSON.stringify(corps)) });
const LOGIN = ORIGIN + '/membership/login-ms';
const COMPTE = ORIGIN + '/membership/compte';

function page({ referrer = PAGE_OFFRE, cles = {}, cms = {}, reporter = true, query = '', reponse = SESSION_OK, reprise = () => ({ page: null }), jeton = 'jeton-du-membre', membre = MEMBRE, depot = null } = {}) {
  const navigations = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => { if (/navigation/i.test(e.message)) navigations.push(e.message); });
  const dom = new JSDOM('<!doctype html><html><body><a id="checkoutStripe" href="#" class="button hidden">Payer</a></body></html>',
    { url: VALIDATION + query, referrer: referrer || undefined, runScripts: 'outside-only', virtualConsole });
  const w = dom.window;
  if (membre) w.localStorage.setItem('_ms-mem', JSON.stringify(membre));
  if (depot) w.sessionStorage.setItem('ordo-paiement-offre', JSON.stringify(depot));
  w.$memberstackDom = { getMemberCookie: () => Promise.resolve(jeton) };
  const departs = [];
  w.__partir = (u) => { departs.push(String(u)); navigations.push(String(u)); };
  for (const [k, v] of Object.entries(cles)) w.localStorage.setItem(k, v);
  w.CMS_CHECKOUT_CONFIG = Object.assign(
    { priceId: '', couponId: '', successUrl: '', cancelUrl: '', paymentMethods: ['sepa_debit', 'card'], option: '' }, cms);

  const rapports = [];
  if (reporter) {
    w.OrdoErrorReporter = {
      report: (ctx, err) => rapports.push(err),
      reportSideEffect: (ctx, err) => rapports.push(err),
      track: (payload) => { w.dataLayer = w.dataLayer || []; w.dataLayer.push(payload); },
    };
  } else {
    w.addEventListener('error', (e) => rapports.push(e.error || new Error(e.message)));
  }
  const calls = [];
  const reprises = [];
  w.fetch = (url, options) => {
    if (/\/reprise-paiement$/.test(url)) {
      reprises.push(options.headers.Authorization);
      return Promise.resolve().then(reprise).then((corps) => ({ ok: true, status: 200, json: () => Promise.resolve(corps) }));
    }
    calls.push({ url, body: JSON.parse(options.body) });
    return Promise.resolve(reponse());
  };
  // La destination se lit sur les URL construites par le script : jsdom ne laisse
  // ni lire ni intercepter la navigation elle-même.
  const urls = [];
  const RealURL = w.URL;
  w.URL = class extends RealURL { toString() { const s = super.toString(); urls.push(s); return s; } };
  w.navigator.sendBeacon = () => true;
  const events = () => (w.dataLayer || []);
  const pertes = () => rapports.filter((e) => e && e.name === 'OfferLostBeforeCheckout');
  return { w, calls, events, rapports, pertes, navigations, urls, departs, reprises };
}

const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const cas = [];
const test = (nom, fn) => cas.push({ nom, fn });

test('clés absentes, venue d’une page d’offre : aucun paiement, perte signalée, retour à la page marquée (avec et sans OrdoErrorReporter)', async () => {
  for (const reporter of [true, false]) {
    const { w, calls, events, pertes, navigations, urls } = page({ reporter });
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(calls.length, 0, `aucune session au prix par défaut, reporter=${reporter}`);
    assert.strictEqual(pertes().length, 1, `perte signalée, reporter=${reporter}`);
    assert.ok(/retour à \/inscription-offre-speciale\/3/.test(pertes()[0].message), pertes()[0].message);
    if (reporter) assert.ok(events().some((e) => e.event === 'checkout_failed' && e.failure_reason === 'offer_lost'));
    assert.ok(urls.includes(PAGE_OFFRE + '?reprise-paiement=1'), urls.join(' | '));
    assert.strictEqual(navigations.length, 1, 'une seule navigation, vers la page de l’offre');
  }
});

test('la page de l’offre renvoie encore sans clés : pas de boucle, paiement comme avant, perte signalée', async () => {
  const { w, calls, pertes } = page({ referrer: PAGE_OFFRE + '?reprise-paiement=1' });
  w.eval(SCRIPT);
  await tick();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].body.priceId, '');
  assert.strictEqual(pertes().length, 1);
  assert.ok(/pas de page d’offre/.test(pertes()[0].message), pertes()[0].message);
});

test('clés absentes sans page d’offre en provenance (autre page, autre site, aucune) : paiement comme avant, perte signalée', async () => {
  for (const referrer of [ORIGIN + '/nos-offres', 'https://mail.google.com/', null]) {
    const { w, calls, pertes } = page({ referrer });
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(calls.length, 1, String(referrer));
    assert.strictEqual(pertes().length, 1, String(referrer));
  }
});

test('connexion d’un membre déjà abonné (login-ms, clés absentes), refus 409 : aucune perte, direction Mon compte, mesuré', async () => {
  for (const [raison, mesure] of [['already-subscribed', 'already_subscribed'], ['payment-pending', 'payment_pending']]) {
    const { w, calls, events, pertes, urls, navigations } = page({ referrer: LOGIN, reponse: REFUS({ error: raison, eligible: false, reason: raison }) });
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(calls.length, 1, raison);
    assert.strictEqual(pertes().length, 0, `rien de perdu, ${raison}`);
    assert.ok(urls.includes(COMPTE), `${raison} : ${urls.join(' | ')}`);
    assert.strictEqual(navigations.length, 1, `une seule navigation, ${raison}`);
    assert.ok(events().some((e) => e.event === 'checkout_current_offer' && e.reason === mesure), `${raison} : ${JSON.stringify(events())}`);
    assert.ok(!events().some((e) => e.event === 'checkout_failed'), `un 409 voulu n’est pas un échec, ${raison}`);
    assert.strictEqual(w.document.getElementById('checkoutStripe').style.display, 'none', `bouton mort masqué, ${raison}`);
  }
});

test('témoin : même provenance login-ms, session créée au prix par défaut : perte signalée, après la session', async () => {
  const { w, calls, pertes, urls } = page({ referrer: LOGIN });
  w.eval(SCRIPT);
  await tick();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(pertes().length, 1);
  assert.ok(/pas de page d’offre à rejoindre \(\/membership\/login-ms\), session créée au prix par défaut/.test(pertes()[0].message), pertes()[0].message);
  assert.ok(!urls.includes(COMPTE));
});

test('autre 409 (raison inconnue) ou autre erreur serveur, sans page d’offre : erreur ordinaire, bouton de repli, pas de perte', async () => {
  for (const reponse of [REFUS({ error: 'autre-chose' }), () => ({ ok: false, status: 500, json: () => Promise.resolve({}), text: () => Promise.resolve('boom') })]) {
    const { w, events, pertes, urls } = page({ referrer: LOGIN, reponse });
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(pertes().length, 0, 'aucune session créée : rien de perdu');
    assert.ok(!urls.includes(COMPTE), 'pas de renvoi vers Mon compte');
    assert.ok(events().some((e) => e.event === 'checkout_failed' && /^api_(409|500)$/.test(e.failure_reason)), JSON.stringify(events()));
    assert.strictEqual(w.document.getElementById('checkoutStripe').style.display, 'flex', 'bouton de repli rendu');
  }
});

test('clés présentes, même un prix vide (fiche sans stripepriceid) : requête inchangée, rien de signalé', async () => {
  for (const prix of ['price_praticien', '']) {
    const { w, calls, pertes } = page({ cles: Object.assign({}, CLES_OFFRE, { 'signup-price-id': prix }) });
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(calls.length, 1, `prix=${prix}`);
    assert.deepStrictEqual(calls[0].body, {
      stripeCustomerId: 'cus_nouveau',
      priceId: prix,
      couponId: 'COUPON_PAGE',
      successUrl: ORIGIN + '/membership/mes-informations',
      cancelUrl: PAGE_OFFRE,
      payment_method_types: ['sepa_debit'],
    }, `prix=${prix}`);
    assert.strictEqual(pertes().length, 0, `prix=${prix}`);
  }
});

test('clés écrites mais retour vide : la page a passé le relais, rien de signalé', async () => {
  const { w, calls, pertes } = page({ cles: Object.assign({}, CLES_OFFRE, { 'signup-cancel-url': '' }) });
  w.eval(SCRIPT);
  await tick();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].body.couponId, 'COUPON_PAGE');
  assert.strictEqual(pertes().length, 0);
});

test('fiche qui fixe son prix ou son retour (variantes /inscription-en-cours/*) : requête inchangée, rien de signalé', async () => {
  for (const cms of [{ priceId: 'price_fiche' }, { cancelUrl: ORIGIN + '/inscription-non-terminee/praticien-sepa' }]) {
    const { w, calls, pertes } = page({ cms });
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(calls.length, 1, JSON.stringify(cms));
    assert.strictEqual(pertes().length, 0, JSON.stringify(cms));
  }
});


const URL_OFFRE = '?offre=3&prix=price_praticien&coupon=OZHO87wz&moyens=sepa_debit';

test('clés perdues, offre dans l’adresse : paiement avec le prix, le coupon et les moyens de l’adresse, retour vers la page de l’offre, mesuré', async () => {
  for (const referrer of [PAGE_OFFRE, null]) {
    const { w, calls, events, pertes } = page({ query: URL_OFFRE, referrer });
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(calls.length, 1, String(referrer));
    assert.deepStrictEqual(calls[0].body, {
      stripeCustomerId: 'cus_nouveau',
      priceId: 'price_praticien',
      couponId: 'OZHO87wz',
      successUrl: ORIGIN + '/membership/mes-informations',
      cancelUrl: PAGE_OFFRE,
      payment_method_types: ['sepa_debit'],
    }, String(referrer));
    assert.strictEqual(pertes().length, 0, 'rien de perdu : pas d’alerte');
    assert.ok(events().some((e) => e.event === 'offer_from_url' && e.offer === '3'), 'reprise mesurée');
  }
});

test('clés présentes : elles priment, l’adresse est ignorée (parrainage, winback, pages actuelles inchangés)', async () => {
  const { w, calls, events } = page({ query: '?offre=autre&prix=price_autre&coupon=AUTRE&moyens=card', cles: CLES_OFFRE });
  w.eval(SCRIPT);
  await tick();
  assert.strictEqual(calls[0].body.priceId, 'price_praticien');
  assert.strictEqual(calls[0].body.couponId, 'COUPON_PAGE');
  assert.strictEqual(calls[0].body.cancelUrl, PAGE_OFFRE);
  assert.ok(!events().some((e) => e.event === 'offer_from_url'));
});

test('clés perdues, offre sans coupon dans l’adresse (remise serveur) : retour à SA page, même sans provenance, jamais le plein tarif', async () => {
  for (const referrer of [null, ORIGIN + '/nos-offres']) {
    const { w, calls, pertes, urls } = page({ query: '?offre=3-mois-50-parrainage&prix=price_praticien&coupon=&moyens=sepa_debit', referrer });
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(calls.length, 0, String(referrer));
    assert.strictEqual(pertes().length, 1, String(referrer));
    assert.ok(urls.includes(ORIGIN + '/inscription-offre-speciale/3-mois-50-parrainage?reprise-paiement=1'), urls.join(' | '));
  }
});

test('slug illisible dans l’adresse : ignoré, comportement sans adresse', async () => {
  const { w, calls, urls } = page({ query: '?offre=../../x&prix=p&coupon=c', referrer: null });
  w.eval(SCRIPT);
  await tick();
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].body.priceId, '');
  assert.ok(!urls.some((u) => u.includes('reprise-paiement')));
});

// --- Offre payée sur Ordotype ---

const SLUG = 'offre-le-club-test';
const CHEMIN = '/inscription-offre-speciale/' + SLUG;
const URL_INTEGREE = `?offre=${SLUG}&prix=price_club&coupon=COUPON_CLUB&moyens=sepa_debit&paiement=integre`;
const deposee = (w) => JSON.parse(w.sessionStorage.getItem('ordo-paiement-offre'));

test('nouvel inscrit d’une offre payée sur Ordotype : l’offre passe à /souscription, aucune session créée ici', async () => {
  for (const cles of [{}, CLES_OFFRE]) {
    for (const mode of ['integre', 'carte']) {
      const { w, calls, departs, rapports } = page({ query: URL_INTEGREE.replace('integre', mode), cles });
      w.eval(SCRIPT);
      await tick();
      assert.deepStrictEqual(departs, ['/souscription']);
      assert.strictEqual(calls.length, 0);
      assert.strictEqual(rapports.length, 0);
      assert.deepStrictEqual(deposee(w), {
        v: 1, mode, nom: '', option: 'offre-speciale', priceId: 'price_club', couponId: 'COUPON_CLUB',
        successUrl: ORIGIN + '/membership/mes-informations', cancelUrl: ORIGIN + CHEMIN,
        paymentMethods: ['sepa_debit'], page: CHEMIN + '?paiement=stripe', retour: CHEMIN,
      });
    }
  }
});

test('offre déjà déposée par sa page : gardée telle quelle ; dépôt d’une autre offre : remplacé', async () => {
  const depot = { v: 1, mode: 'integre', nom: 'Le Club', priceId: 'price_club', page: CHEMIN + '?paiement=stripe' };
  let t = page({ query: URL_INTEGREE, depot });
  t.w.eval(SCRIPT);
  await tick();
  assert.deepStrictEqual(t.departs, ['/souscription']);
  assert.deepStrictEqual(deposee(t.w), depot);
  t = page({ query: URL_INTEGREE, depot: Object.assign({}, depot, { page: '/inscription-offre-speciale/autre' }) });
  t.w.eval(SCRIPT);
  await tick();
  assert.strictEqual(deposee(t.w).page, CHEMIN + '?paiement=stripe');
});

test('paramètre absent ou inconnu, prix fixé par la fiche, stockage refusé : page de Stripe comme avant', async () => {
  for (const [nom, options] of [
    ['absent', { query: URL_INTEGREE.replace('&paiement=integre', '') }],
    ['stripe', { query: URL_INTEGREE.replace('integre', 'stripe') }],
    ['prix de la fiche', { query: URL_INTEGREE, cms: { priceId: 'price_fiche' } }],
    ['stockage refusé', { query: URL_INTEGREE }],
  ]) {
    const { w, calls, departs } = page(options);
    if (nom === 'stockage refusé') w.Storage.prototype.setItem = () => { throw new Error('refusé'); };
    w.eval(SCRIPT);
    await tick();
    assert.deepStrictEqual(departs, [], nom);
    assert.strictEqual(calls.length, 1, nom);
  }
});

test('autre appareil : le serveur retrouve l’offre, retour à sa page, mesuré, sans alerte ni session', async () => {
  const { w, calls, departs, events, rapports, reprises } = page({ referrer: LOGIN, reprise: () => ({ page: CHEMIN }) });
  w.eval(SCRIPT);
  await tick();
  assert.deepStrictEqual(reprises, ['Bearer jeton-du-membre']);
  assert.deepStrictEqual(departs, [ORIGIN + CHEMIN + '?reprise-paiement=1']);
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(rapports.length, 0);
  assert.ok(events().some((e) => e.event === 'offer_from_server' && e.offer === SLUG));
});

test('reprise vide, en panne, douteuse ou sans jeton : parcours d’avant, perte signalée', async () => {
  for (const options of [
    { reprise: () => { throw new Error('réseau'); } }, { reprise: () => ({ page: 'https://exemple.org/x' }) },
    { reprise: () => ({ page: '/membership/compte' }) }, { reprise: () => null }, { jeton: null },
  ]) {
    const { w, calls, departs, pertes } = page(Object.assign({ referrer: LOGIN }, options));
    w.eval(SCRIPT);
    await tick();
    assert.deepStrictEqual(departs, []);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(pertes().length, 1);
  }
});

test('serveur muet : l’attente s’arrête à 3 s, puis parcours d’avant', async () => {
  const { w, calls, departs } = page({ referrer: LOGIN, reprise: () => new Promise(() => {}) });
  w.eval(SCRIPT.replace('REPRISE_MAX_MS = 3000', 'REPRISE_MAX_MS = 60'));
  await tick(20);
  assert.strictEqual(calls.length, 0);
  await tick(80);
  assert.strictEqual(calls.length, 1);
  assert.deepStrictEqual(departs, []);
});

test('la reprise n’est demandée que lorsque l’offre est perdue', async () => {
  for (const options of [{ cles: CLES_OFFRE }, { query: URL_OFFRE }, { cms: { priceId: 'price_fiche' } }, { referrer: PAGE_OFFRE }]) {
    const { w, reprises } = page(options);
    w.eval(SCRIPT);
    await tick();
    assert.strictEqual(reprises.length, 0, JSON.stringify(options));
  }
});

(async () => {
  let echecs = 0;
  for (const { nom, fn } of cas) {
    try {
      await fn();
      console.log(`ok   ${nom}`);
    } catch (e) {
      echecs += 1;
      console.log(`FAIL ${nom}\n     ${e.message}`);
    }
  }
  console.log(`\n${cas.length - echecs}/${cas.length} cas passent`);
  process.exit(echecs ? 1 : 0);
})();
