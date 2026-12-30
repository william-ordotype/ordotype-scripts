#!/usr/bin/env node
/**
 * Paiement sur Ordotype : seules les offres allumées par leur fiche, ou les pages à
 * l'essai avec le paramètre dans l'adresse, envoient vers /souscription. Partout
 * ailleurs, et toujours avec `?paiement=stripe`, rien ne change.
 *
 * Usage : node test/paiement-aiguillage.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const lire = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const OFFRE_LOADER = lire('inscription-offre-speciale/loader.js');
const AIGUILLAGE = lire('inscription-offre-speciale/paiement-integre.js').replace(/window\.location\.href = /g, 'window.__depart = ');
const PAIEMENT_LOADER = lire('paiement/loader.js').replace(/window\.location\.replace\(/g, 'window.__partir(');
const SLUG = 'offre-le-club-homedoc';
const CLE = 'ordo-paiement-offre';

const GABARIT = `<!doctype html><html><head></head><body>
  <h2 class="inscr-p_title"> Le Club
    Test </h2>
  <a id="signup-rempla-from-decouverte" class="button" href="#"><div>En profiter</div></a>
  <a id="signup-rempla-stripe-customer" class="button hidden" href="#"><div>En profiter</div></a>
  <form data-ms-form="signup" data-ordo-signup-redirect="/inscription-en-cours/validation?offre=x&amp;prix=price_test&amp;coupon=c"><input name="email"></form>
</body></html>`;

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

/** Page d'offre ou de paiement ; les scripts demandés sont notés, `echoue` les fait tomber. */
function page({ slug = SLUG, query = '', client = 'cus_test', html = GABARIT, url, echoue = () => false, reglages = {} } = {}) {
  const erreurs = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => { if (!/navigation/i.test(e.message)) erreurs.push(e.message); });
  const dom = new JSDOM(html, {
    url: url || `https://www.ordotype.fr/inscription-offre-speciale/${slug}${query}`, runScripts: 'outside-only', virtualConsole
  });
  const w = dom.window;
  const t = { w, erreurs, scripts: [], liens: [], departs: [], rapports: [] };
  Object.defineProperty(w, '__depart', { set(u) { t.departs.push(String(u)); } });
  w.__partir = (u) => t.departs.push(String(u));
  w.COUNTDOWN_CONFIG = { slug };
  Object.assign(w, reglages);
  w.CMS_CHECKOUT_CONFIG = { priceId: 'price_test', couponId: 'coupon_test', paymentMethods: ['sepa_debit'] };
  w.STRIPE_CHECKOUT_CONFIG = {
    priceId: 'price_test', couponId: 'coupon_test', paymentMethods: ['sepa_debit'], option: 'offre-speciale',
    successUrl: 'https://www.ordotype.fr/membership/mes-informations',
    cancelUrl: `https://www.ordotype.fr/inscription-offre-speciale/${slug}`
  };
  w.OrdoMemberstack = { stripeCustomerId: client, waitFor: () => Promise.resolve({ stripeCustomerId: client }) };
  w.OrdoErrorReporter = { report: (n) => t.rapports.push(n), reportNetwork: (n) => t.rapports.push(n) };
  const ajouter = w.document.head.appendChild.bind(w.document.head);
  w.document.head.appendChild = (n) => {
    if (n.tagName === 'LINK') { t.liens.push(n.rel + ' ' + n.href); return n; }
    if (n.tagName !== 'SCRIPT' || !n.src) return ajouter(n);
    t.scripts.push(n.src.replace(/^.*ordotype-scripts@[^/]+\//, ''));
    setTimeout(() => {
      if (echoue(n.src)) { if (n.onerror) n.onerror(new w.Event('error')); return; }
      if (/paiement\/paiement\.js$/.test(n.src)) w.OrdoPaiement = true;
      if (n.onload) n.onload(new w.Event('load'));
    }, 0);
    return n;
  };
  return t;
}

const cas = [];
const test = (nom, fn) => cas.push({ nom, fn });
const CHECKOUT = 'shared/stripe-checkout.js';
const INTEGRE = 'inscription-offre-speciale/paiement-integre.js';
const COMPTEUR = 'inscription-offre-speciale/countdown.js';

async function scriptsDeLOffre(options) {
  const t = page(options);
  t.w.eval(OFFRE_LOADER);
  await tick(80);
  return options && options.tout ? t : t.scripts;
}
const suite = (t) => t.w.document.querySelector('form').getAttribute('data-ordo-signup-redirect');
const SUITE = '/inscription-en-cours/validation?offre=x&prix=price_test&coupon=c';

test('page à l\'essai avec le paramètre : le checkout est remplacé, le compteur reste', async () => {
  for (const query of ['?paiement=integre', '?paiement=carte', '?utm_source=x&paiement=integre']) {
    const scripts = await scriptsDeLOffre({ query });
    assert.ok(scripts.includes(INTEGRE), query);
    assert.ok(!scripts.includes(CHECKOUT), query);
    assert.ok(scripts.includes(COMPTEUR), query);
  }
});

test('sans le paramètre, valeur inconnue ou autre offre : parcours habituel', async () => {
  for (const options of [
    {}, { query: '?paiement=' }, { query: '?paiement=integrer' }, { query: '?xpaiement=integre' },
    { slug: 'autre-offre', query: '?paiement=integre' }
  ]) {
    const scripts = await scriptsDeLOffre(options);
    assert.ok(!scripts.includes(INTEGRE), JSON.stringify(options));
    assert.ok(scripts.includes(CHECKOUT), JSON.stringify(options));
  }
});

test('interrupteur de la fiche : allumé pour toute offre, seule la valeur `true` compte', async () => {
  for (const options of [{}, { slug: 'autre-offre' }, { slug: 'autre-offre', query: '?utm_source=x' }]) {
    const scripts = await scriptsDeLOffre(Object.assign({ reglages: { PAIEMENT_INTEGRE: true } }, options));
    assert.ok(scripts.includes(INTEGRE) && !scripts.includes(CHECKOUT), JSON.stringify(options));
  }
  for (const valeur of [false, undefined, null, '', 'true', 'false']) {
    const scripts = await scriptsDeLOffre({ reglages: { PAIEMENT_INTEGRE: valeur } });
    assert.ok(!scripts.includes(INTEGRE) && scripts.includes(CHECKOUT), String(valeur));
  }
});

test('`?paiement=stripe` l\'emporte sur l\'interrupteur ; winback et parrainage jamais concernés', async () => {
  for (const options of [
    { query: '?paiement=stripe' }, { query: '?utm_source=x&paiement=stripe' },
    { reglages: { WINBACK_GATE: true } }, { slug: '3-mois-50-parrainage' }
  ]) {
    const scripts = await scriptsDeLOffre(Object.assign({}, options, { reglages: Object.assign({ PAIEMENT_INTEGRE: true }, options.reglages) }));
    assert.ok(!scripts.includes(INTEGRE), JSON.stringify(options));
  }
});

test('inscription : le paramètre suit le nouvel inscrit, seulement quand l\'offre est allumée', async () => {
  for (const [options, attendu] of [
    [{ reglages: { PAIEMENT_INTEGRE: true } }, SUITE + '&paiement=integre'],
    [{ query: '?paiement=carte' }, SUITE + '&paiement=carte'],
    [{}, SUITE], [{ reglages: { PAIEMENT_INTEGRE: true }, query: '?paiement=stripe' }, SUITE]
  ]) {
    const t = await scriptsDeLOffre(Object.assign({ tout: true }, options));
    assert.strictEqual(suite(t), attendu);
  }
});

test('inscription : le champ IBAN se prépare quand le visiteur remplit le formulaire, une seule fois', async () => {
  const t = page({ query: '?paiement=integre', client: null });
  const vu = stripeSimule(t);
  t.w.eval(AIGUILLAGE);
  await tick(40);
  assert.deepStrictEqual(t.scripts, [CHECKOUT]);
  assert.deepStrictEqual(vu.poses, []);
  const email = t.w.document.querySelector('form input');
  for (let i = 0; i < 3; i++) email.dispatchEvent(new t.w.FocusEvent('focusin', { bubbles: true }));
  await tick(60);
  assert.strictEqual(vu.poses.length, 1);
  assert.strictEqual(vu.retires, 1);
  assert.deepStrictEqual(t.erreurs.concat(t.rapports), []);
});

test('le bouton de l\'offre dépose l\'offre et ouvre /souscription', async () => {
  const t = page({ query: '?paiement=integre' });
  t.w.eval(AIGUILLAGE);
  await tick();
  const doc = t.w.document;
  assert.strictEqual(doc.getElementById('signup-rempla-from-decouverte').style.display, 'none');
  const btn = doc.getElementById('signup-rempla-stripe-customer');
  assert.ok(!btn.classList.contains('hidden'));
  t.w.sessionStorage.removeItem(CLE);
  btn.dispatchEvent(new t.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual(t.departs, ['/souscription']);
  assert.strictEqual(btn.textContent, 'Patientez…');
  assert.strictEqual(t.w.sessionStorage.getItem(CLE), JSON.stringify({
    v: 1, mode: 'integre', nom: 'Le Club Test', option: 'offre-speciale', priceId: 'price_test', couponId: 'coupon_test',
    successUrl: 'https://www.ordotype.fr/membership/mes-informations',
    cancelUrl: `https://www.ordotype.fr/inscription-offre-speciale/${SLUG}`,
    paymentMethods: ['sepa_debit'], page: `/inscription-offre-speciale/${SLUG}?paiement=stripe`,
    retour: `/inscription-offre-speciale/${SLUG}?paiement=integre`
  }));
  assert.deepStrictEqual(t.liens, []);
  assert.deepStrictEqual(t.scripts, ['https://js.stripe.com/clover/stripe.js']);
  assert.deepStrictEqual(t.erreurs, []);
});

/** Stripe simulé : note la clé, le champ posé et son retrait. */
function stripeSimule(t, { pret = true, casse = false } = {}) {
  const vu = { poses: [], retires: 0, bloc: null };
  t.w.Stripe = (cle) => ({ elements: () => ({ create: (type, options) => {
    if (casse) throw new Error('refus');
    let auPret;
    return {
      on: (evt, fn) => { if (evt === 'ready') auPret = fn; },
      mount: (bloc) => { vu.bloc = bloc; vu.poses.push([cle, type, options.supportedCountries.join()].join(' ')); if (pret) setTimeout(auPret, 10); },
      destroy: () => { vu.retires += 1; }
    };
  } }) });
  return vu;
}

test('champ IBAN préparé sur l\'offre : après la page, hors de vue, avec la clé de /souscription, puis retiré', async () => {
  const cle = /CLE_PUBLIABLE = '(pk_live_\w+)'/.exec(lire('paiement/paiement.js'))[1];
  const t = page({ query: '?paiement=integre' });
  const vu = stripeSimule(t);
  Object.defineProperty(t.w.document, 'readyState', { value: 'interactive', configurable: true });
  t.w.eval(AIGUILLAGE);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepStrictEqual(t.scripts, [], 'la page de l\'offre passe d\'abord');
  t.w.dispatchEvent(new t.w.Event('load'));
  await tick(4);
  assert.deepStrictEqual(vu.poses, [cle + ' iban SEPA']);
  assert.ok(vu.bloc.hidden);
  await tick(40);
  assert.strictEqual(vu.retires, 1);
  assert.ok(!vu.bloc.isConnected);
  assert.deepStrictEqual(t.erreurs.concat(t.rapports), []);
});

test('champ IBAN impossible à préparer : le bouton de l\'offre marche quand même', async () => {
  for (const options of [{ echoue: (src) => /stripe/.test(src) }, {}]) {
    const t = page(Object.assign({ query: '?paiement=integre' }, options));
    stripeSimule(t, { casse: true });
    t.w.eval(AIGUILLAGE);
    await tick(40);
    t.w.document.getElementById('signup-rempla-stripe-customer').dispatchEvent(new t.w.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert.deepStrictEqual(t.departs, ['/souscription']);
    assert.deepStrictEqual(t.erreurs.concat(t.rapports), []);
  }
});

test('`?paiement=carte` : le mode carte suit', async () => {
  const t = page({ query: '?paiement=carte' });
  t.w.eval(AIGUILLAGE);
  await tick();
  assert.strictEqual(JSON.parse(t.w.sessionStorage.getItem(CLE)).mode, 'carte');
  assert.deepStrictEqual(t.liens, ['prefetch https://js.stripe.com/clover/stripe.js']);
  assert.deepStrictEqual(t.scripts, []);
});

test('membre sans client Stripe, sans bouton ou sans prix : parcours habituel chargé', async () => {
  const sansPrix = page({ query: '?paiement=integre' });
  sansPrix.w.STRIPE_CHECKOUT_CONFIG.priceId = '';
  for (const t of [
    page({ query: '?paiement=integre', client: null }),
    page({ query: '?paiement=integre', html: '<!doctype html><html><head></head><body></body></html>' }),
    sansPrix
  ]) {
    t.w.eval(AIGUILLAGE);
    await tick();
    assert.deepStrictEqual(t.scripts, [CHECKOUT]);
    assert.deepStrictEqual(t.departs, []);
  }
});

const PAIEMENT = { url: 'https://www.ordotype.fr/souscription', html: '<!doctype html><html><head></head><body></body></html>' };

test('/souscription : scripts chargés dans l\'ordre, aucun départ', async () => {
  const t = page(PAIEMENT);
  t.w.eval(PAIEMENT_LOADER);
  await tick(40);
  assert.deepStrictEqual(t.scripts, ['shared/memberstack-utils.js', 'shared/error-reporter.js', 'paiement/paiement.js']);
  assert.deepStrictEqual(t.departs, []);
});

test('/souscription : écran introuvable, retour à la page de l\'offre, sinon aux offres', async () => {
  const echoue = (src) => /paiement\/paiement\.js$/.test(src);
  for (const [stocke, attendu] of [
    [JSON.stringify({ page: '/inscription-offre-speciale/x' }), '/inscription-offre-speciale/x'],
    [JSON.stringify({ page: '//exemple.org' }), '/nos-offres'], ['pas du JSON', '/nos-offres'], [null, '/nos-offres']
  ]) {
    const t = page(Object.assign({ echoue }, PAIEMENT));
    if (stocke !== null) t.w.sessionStorage.setItem(CLE, stocke);
    t.w.eval(PAIEMENT_LOADER);
    await tick(40);
    assert.deepStrictEqual(t.departs, [attendu]);
    assert.deepStrictEqual(t.rapports, ['OrdoPaiement']);
  }
});

test('/souscription : un script annexe en panne ne ferme pas l\'écran', async () => {
  const t = page(Object.assign({ echoue: (src) => /error-reporter/.test(src) }, PAIEMENT));
  t.w.eval(PAIEMENT_LOADER);
  await tick(40);
  assert.deepStrictEqual(t.departs, []);
});

(async () => {
  let echecs = 0;
  for (const { nom, fn } of cas) {
    try {
      await fn();
      console.log('ok   ' + nom);
    } catch (e) {
      echecs += 1;
      console.log('ÉCHEC ' + nom + '\n     ' + (e.message || e).split('\n').slice(0, 8).join('\n     '));
    }
  }
  console.log(`${cas.length - echecs}/${cas.length}`);
  process.exit(echecs ? 1 : 0);
})();
