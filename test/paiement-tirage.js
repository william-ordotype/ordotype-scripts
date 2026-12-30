#!/usr/bin/env node
/**
 * Tirage du paiement sur Ordotype (paiement/tirage.js, recopié dans les pages) : même groupe
 * que Mon compte pour un membre donné, stable quand le pourcentage monte, et partout ailleurs
 * le parcours habituel. Puis les deux pages qui s'en servent : /nos-offres et
 * /inscription-en-cours.
 *
 * Usage : node test/paiement-tirage.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const depart = (code) => code.replace(/window\.location\.href = /g, 'window.__depart = ').replace(/window\.location\.replace\(/g, 'window.__partir(');
const TIRAGE = lire('paiement/tirage.js');
const PRICING = depart(lire('pricing/stripe-checkout.js'));
const EN_COURS = depart(lire('inscription-en-cours/auto-checkout.js'));
const ORIGINE = 'https://www.ordotype.fr';
const CLE = 'ordo-paiement-offre';
const OFFRE = { priceId: 'price_prat', couponId: 'C1', cancelUrl: ORIGINE + '/inscription-non-terminee/praticien-sepa', paymentMethods: ['sepa_debit'] };

// Le calcul de Mon compte, lu dans son fichier.
const seauDuCompte = new Function(lire('account/loader.js').match(/function bucketOf\(id\) \{[\s\S]*?\n {2}\}/)[0] + '; return bucketOf;')();
const membreDuSeau = (test) => { for (let i = 0; ; i++) if (test(seauDuCompte('mem_' + i))) return 'mem_' + i; };
const TIRE = membreDuSeau((s) => s < 20);
const TEMOIN = membreDuSeau((s) => s >= 20);

const tick = (ms = 25) => new Promise((r) => setTimeout(r, ms));
const reponse = (status, body) => ({ ok: status < 300, status, json: () => Promise.resolve(body) });

function page({ html = '', chemin = '/nos-offres', membre = TIRE, pourcent = 20, tirage = true, stockage = true } = {}) {
  const t = { rapports: [], demandes: [], partis: [] };
  const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { url: ORIGINE + chemin, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  const w = t.w = dom.window;
  if (membre) w.localStorage.setItem('_ms-mem', JSON.stringify({ id: membre, stripeCustomerId: 'cus_test', auth: { email: 'membre@example.org' } }));
  w.OrdoMemberstack = { stripeCustomerId: 'cus_test', memberId: membre, email: 'membre@example.org' };
  w.$memberstackDom = { getMemberCookie: () => Promise.resolve('jeton') };
  w.OrdoErrorReporter = { report: (c, e) => t.rapports.push(String(e)), reportSideEffect: (c, e) => t.rapports.push(String(e)), track: (p) => w.dataLayer.push(p) };
  w.dataLayer = [];
  w.navigator.sendBeacon = () => true;
  w.fetch = () => new Promise((ok, non) => t.demandes.push({ ok: (s, b) => ok(reponse(s, b)), non }));
  w.__partir = (url) => t.partis.push(url);
  if (!stockage) w.Storage.prototype.setItem = () => { throw new Error('stockage refusé'); };
  if (pourcent !== null) w.PAIEMENT_POURCENT = pourcent;
  if (tirage) w.eval(TIRAGE);
  t.tirer = (offre = OFFRE) => w.OrdoPaiementTirage(offre);
  t.depot = () => JSON.parse(w.sessionStorage.getItem(CLE));
  t.mesures = () => w.dataLayer.filter((e) => e.etape === 'tirage').map((e) => [e.event, e.raison, e.option]);
  return t;
}

const cas = [];
const test = (nom, fn) => cas.push({ nom, fn });

test('même groupe que Mon compte, membre par membre ; monter le pourcentage garde les membres déjà tirés', () => {
  const t = page();
  const tires = {};
  for (const pourcent of [0, 20, 50, 100]) {
    t.w.PAIEMENT_POURCENT = pourcent;
    tires[pourcent] = [];
    for (let i = 0; i < 2000; i++) {
      const id = 'mem_cm' + (i * 7919).toString(36);
      t.w.localStorage.setItem('_ms-mem', JSON.stringify({ id }));
      const integre = t.tirer().groupe === 'integre';
      assert.strictEqual(integre, seauDuCompte(id) < pourcent);
      if (integre) tires[pourcent].push(id);
    }
  }
  assert.deepStrictEqual([tires[0].length, tires[100].length], [0, 2000]);
  assert.ok(tires[20].length > 320 && tires[20].length < 480, 'environ 20 % : ' + tires[20].length);
  assert.ok(tires[20].every((id) => tires[50].includes(id)));
});

test('hors tirage : pas de pourcentage, pas de membre, autre offre, carte, autre devise, stockage illisible', () => {
  assert.strictEqual(page({ pourcent: null }).tirer(), null);
  assert.strictEqual(page({ pourcent: '20' }).tirer(), null);
  assert.strictEqual(page({ membre: null }).tirer(), null);
  const t = page();
  for (const autre of [
    { cancelUrl: ORIGINE + '/inscription-offre-speciale/offre-le-club-homedoc' }, { cancelUrl: undefined },
    { cancelUrl: ORIGINE + '/inscription-non-terminee/praticien' }, { priceId: '' },
    { paymentMethods: ['card', 'sepa_debit'] }, { paymentMethods: ['card'] }, { devise: 'chf' }
  ]) assert.strictEqual(t.tirer(Object.assign({}, OFFRE, autre)), null, JSON.stringify(autre));
  assert.strictEqual(t.w.OrdoPaiementTirage(), null);
  assert.strictEqual(t.tirer(Object.assign({ devise: 'eur' }, OFFRE)).groupe, 'integre');
  t.w.localStorage.setItem('_ms-mem', '{');
  assert.strictEqual(t.tirer(), null);
});

test('forcé par l\'adresse : intégré même à 0 %, page de Stripe même à 100 %', () => {
  let r = page({ chemin: '/nos-offres?paiement=integre', pourcent: 0, membre: TEMOIN }).tirer();
  assert.deepStrictEqual([r.groupe, r.raison], ['integre', 'force']);
  r = page({ chemin: '/nos-offres?paiement=stripe', pourcent: 100 }).tirer();
  assert.deepStrictEqual([r.groupe, r.raison, r.deposer()], ['temoin', 'force', false]);
});

test('dépôt : ce que lit /souscription, sans donnée du membre', () => {
  const t = page();
  assert.strictEqual(t.tirer(Object.assign({}, OFFRE, { cancelUrl: '${window.location.origin}/inscription-non-terminee/rempla-sepa' })).deposer(), true);
  assert.deepStrictEqual(t.depot(), {
    v: 1, mode: 'integre', nom: 'Ordotype Remplaçant', option: 'rempla', priceId: 'price_prat', couponId: 'C1',
    successUrl: ORIGINE + '/membership/mes-informations-praticien', cancelUrl: ORIGINE + '/inscription-non-terminee/rempla-sepa',
    paymentMethods: ['sepa_debit'], page: '/inscription-en-cours/rempla-sepa?paiement=stripe', retour: '/inscription-non-terminee/rempla-sepa'
  });
  assert.strictEqual(page({ stockage: false, membre: null }).tirer(), null);
});

// --- /nos-offres ---

const BOUTON = (id, extra = '') => `<a id="${id}" href="#"${extra}><div>Essayer gratuitement</div></a>`;
const OFFRES = BOUTON('signup-prat-from-decouverte') + BOUTON('signup-rempla-from-decouverte')
  + BOUTON('signup-prat-stripe-customer', ' data-price="price_prat" data-coupon="C1"')
  + BOUTON('signup-rempla-stripe-customer', ' data-price="price_rempla" data-coupon="C2"');
const SESSIONS = { sessionId1: 'cs_1', url1: 'https://checkout.stripe.com/1', sessionId2: 'cs_2', url2: 'https://checkout.stripe.com/2' };
async function nosOffres(options) {
  const t = page(Object.assign({ html: OFFRES }, options));
  t.w.eval(PRICING);
  await tick();
  t.bouton = (id) => t.w.document.getElementById(id);
  t.cliquer = (id) => t.bouton(id).dispatchEvent(new t.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  return t;
}

test('/nos-offres, membre tiré : départ immédiat vers /souscription, avec l\'offre du bouton', async () => {
  const t = await nosOffres();
  t.cliquer('signup-rempla-stripe-customer');
  assert.strictEqual(t.w.__depart, '/souscription');
  assert.deepStrictEqual([t.depot().priceId, t.depot().couponId, t.depot().option], ['price_rempla', 'C2', 'rempla']);
  assert.strictEqual(t.bouton('signup-rempla-stripe-customer').textContent, 'Patientez…');
  assert.deepStrictEqual(t.mesures(), [['paiement_etape', 'integre', 'rempla']]);
  // Quitter la page coupe la demande de sessions : aucune fausse alerte.
  t.demandes.forEach((d) => d.non(new Error('Load failed')));
  await tick();
  assert.deepStrictEqual(t.rapports, []);
});

test('/nos-offres, témoin, sans tirage, à 0 % ou stockage refusé : page de Stripe comme avant', async () => {
  for (const [options, mesures] of [
    [{ membre: TEMOIN }, [['paiement_etape', 'temoin', 'praticien']]],
    [{ pourcent: 0 }, [['paiement_etape', 'temoin', 'praticien']]],
    [{ stockage: false }, [['paiement_etape', 'integre', 'praticien']]],
    [{ tirage: false }, []], [{ pourcent: null }, []], [{ chemin: '/nos-offres?paiement=stripe', pourcent: 100 }, []]
  ]) {
    const t = await nosOffres(options);
    t.demandes[0].ok(200, SESSIONS);
    await tick();
    t.cliquer('signup-prat-stripe-customer');
    assert.strictEqual(t.w.__depart, 'https://checkout.stripe.com/1', JSON.stringify(options));
    assert.strictEqual(t.w.dataLayer.filter((e) => e.event === 'stripe_signup_click').length, 1);
    assert.deepStrictEqual(t.mesures(), mesures, JSON.stringify(options));
    if (options.stockage !== false) assert.strictEqual(t.depot(), null);
  }
});

test('/nos-offres, membre tiré déjà abonné : le bouton mène toujours à son compte', async () => {
  const t = await nosOffres();
  t.demandes[0].ok(409, { error: 'already-subscribed' });
  await tick();
  const btn = t.bouton('signup-prat-stripe-customer');
  assert.deepStrictEqual([btn.textContent, btn.getAttribute('href')], ['Mon offre actuelle', '/membership/compte']);
  t.cliquer('signup-prat-stripe-customer');
  assert.deepStrictEqual([t.w.__depart, t.depot()], [undefined, null]);
});

// --- /inscription-en-cours ---

async function enCours({ config, preflight, ...options } = {}) {
  const t = page(Object.assign({ html: '<a id="checkoutStripe" href="#">Continuer</a>', chemin: '/inscription-en-cours/praticien-sepa' }, options));
  t.w.CMS_CHECKOUT_CONFIG = Object.assign({
    priceId: 'price_prat', couponId: 'C1', successUrl: '${window.location.origin}/membership/mes-informations-praticien',
    cancelUrl: '${window.location.origin}/inscription-non-terminee/praticien-sepa', paymentMethods: ['sepa_debit'], option: 'praticien'
  }, config);
  if (preflight) t.w.__checkoutSessionPromise = preflight;
  t.w.eval(EN_COURS);
  await tick();
  return t;
}

test('/inscription-en-cours, membre tiré : /souscription, sans session de Stripe', async () => {
  const t = await enCours();
  assert.deepStrictEqual([t.partis, t.demandes.length], [['/souscription'], 0]);
  assert.deepStrictEqual([t.depot().priceId, t.depot().option], ['price_prat', 'praticien']);
  assert.deepStrictEqual(t.mesures(), [['paiement_etape', 'integre', 'praticien']]);
  assert.deepStrictEqual(t.rapports, []);
});

test('/inscription-en-cours, session déjà demandée puis refusée : aucun rejet non traité', async () => {
  let perdu = null;
  const ecoute = (e) => { perdu = e; };
  process.on('unhandledRejection', ecoute);
  const t = await enCours({ preflight: Promise.reject(new Error('coupée')) });
  process.off('unhandledRejection', ecoute);
  assert.deepStrictEqual([t.partis, perdu], [['/souscription'], null]);
});

test('/inscription-en-cours, témoin, repli, sans tirage, autre fiche ou stockage refusé : page de Stripe', async () => {
  for (const options of [
    { membre: TEMOIN }, { pourcent: 0 }, { tirage: false }, { stockage: false },
    { chemin: '/inscription-en-cours/praticien-sepa?paiement=stripe', pourcent: 100 },
    { config: { paymentMethods: ['card', 'sepa_debit'] } }, { config: { cancelUrl: ORIGINE + '/inscription-non-terminee/praticien' } }
  ]) {
    const t = await enCours(options);
    assert.deepStrictEqual([t.partis, t.demandes.length], [[], 1], JSON.stringify(options));
    t.demandes[0].ok(200, { sessionId: 'cs_1', url: 'https://checkout.stripe.com/1' });
    await tick();
    assert.strictEqual(t.w.__depart, 'https://checkout.stripe.com/1', JSON.stringify(options));
  }
});

(async () => {
  let ok = 0;
  for (const { nom, fn } of cas) {
    try { await fn(); ok++; console.log('ok   ' + nom); } catch (e) { console.log('ÉCHEC ' + nom + '\n     ' + String(e.message).split('\n').join('\n     ')); }
  }
  console.log(`${ok}/${cas.length}`);
  process.exit(ok === cas.length ? 0 : 1);
})();
