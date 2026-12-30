#!/usr/bin/env node
/**
 * Garde de la page /souscription : quand l'écran de paiement ne démarre pas, le membre
 * part sur la page de Stripe et l'équipe est prévenue ; quand il démarre, elle ne fait
 * rien. Aucun appel réel : réseau, balise et départs sont simulés.
 *
 * Usage : node test/paiement-garde.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const SOURCE = fs.readFileSync(path.resolve(__dirname, '..', 'paiement/garde.js'), 'utf8');
const GARDE = SOURCE
  .replace('DELAI_MS = 12000', 'DELAI_MS = 60')
  .replace(/location\.replace\(/g, 'window.__partir(')
  .replace(/location\.href = /g, 'window.__depart = ')
  .replace(/location\.reload\(\)/g, 'window.__partir("recharge")');
const CDN = 'https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@478a916/paiement/';
const OFFRE = {
  v: 1, priceId: 'price_test', couponId: 'coupon_test', successUrl: 'https://www.ordotype.fr/membership/mes-informations',
  cancelUrl: 'https://www.ordotype.fr/inscription-offre-speciale/offre-test', paymentMethods: ['sepa_debit'],
  page: '/inscription-offre-speciale/offre-test?paiement=stripe'
};
const SESSION_OK = { statut: 200, corps: { url: 'https://checkout.stripe.com/c/pay/cs_test_1', sessionId: 'cs_test_1' } };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

function page({ offre = OFFRE, client = 'cus_test', reponse = SESSION_OK, ecran = true, stockage = true } = {}) {
  const erreurs = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => { if (!/navigation/i.test(e.message)) erreurs.push(e.message); });
  const w = new JSDOM(`<!doctype html><body>${ecran ? `<div data-paie="ecran">
    <p data-paie="attente">Chargement</p><p data-paie="attente-repli" hidden>Vers Stripe</p></div>` : ''}</body>`, {
    url: 'https://www.ordotype.fr/souscription', runScripts: 'outside-only', virtualConsole
  }).window;
  const t = { w, erreurs, balises: [], departs: [], demandes: [] };
  if (offre) w.sessionStorage.setItem('ordo-paiement-offre', JSON.stringify(offre));
  if (client) w.localStorage.setItem('_ms-mem', JSON.stringify({ id: 'mem_test', stripeCustomerId: client }));
  if (!stockage) Object.defineProperty(w, 'sessionStorage', { get() { throw new Error('bloqué'); } });
  Object.defineProperty(w, '__depart', { set(u) { t.departs.push(String(u)); } });
  w.__partir = (u) => t.departs.push(String(u));
  w.navigator.sendBeacon = (url, corps) => { t.balises.push({ url, ...JSON.parse(corps) }); return true; };
  w.XMLHttpRequest = function() {
    this.setRequestHeader = () => {};
    this.open = (m, url) => { this.url = url; };
    this.send = (corps) => {
      t.demandes.push({ url: this.url, corps: JSON.parse(corps) });
      setTimeout(() => {
        if (reponse === 'reseau') return this.onerror();
        this.status = reponse.statut;
        this.responseText = typeof reponse.corps === 'string' ? reponse.corps : JSON.stringify(reponse.corps);
        this.onload();
      }, 0);
    };
  };
  w.eval(GARDE);
  t.etapes = () => t.balises.map((b) => [b.type === 'PaiementEnPanne' ? 'panne' : b.ctx.etape, b.ctx.cause].filter(Boolean).join(':'));
  t.demarrer = (valeur) => w.document.querySelector('[data-paie="ecran"]').setAttribute('data-paie-script', valeur);
  t.bloquer = (src) => {
    const s = w.document.createElement('script');
    s.type = 'text/plain'; // jsdom ne tente pas de le charger
    s.src = src;
    w.document.body.appendChild(s);
    s.dispatchEvent(new w.Event('error'));
  };
  t.planter = (fichier) => w.dispatchEvent(new w.ErrorEvent('error', { message: 'boom', filename: fichier }));
  t.cache = (nom) => w.document.querySelector(`[data-paie="${nom}"]`).hasAttribute('hidden');
  return t;
}

const cas = [];
const test = (nom, fn) => cas.push({ nom, fn });

test('écran démarré : une arrivée comptée, rien d\'autre', async () => {
  const t = page();
  t.demarrer('pret');
  await tick(120);
  assert.deepStrictEqual(t.etapes(), ['arrivee']);
  assert.deepStrictEqual(t.departs, []);
  assert.strictEqual(t.w.OrdoPaiement, undefined);
  assert.strictEqual(t.balises[0].url, 'https://webhooks.ordotype.fr/.netlify/functions/client-beacon');
});

test('ancienne version du script (attribut vide) : la minuterie la reconnaît', async () => {
  const t = page();
  t.demarrer('');
  await tick(120);
  assert.deepStrictEqual(t.departs, []);
});

test('chargeur bloqué : départ immédiat vers Stripe, avec la même demande que le repli', async () => {
  const t = page();
  t.bloquer(CDN + 'loader.js');
  assert.strictEqual(t.cache('attente'), true);
  assert.strictEqual(t.cache('attente-repli'), false);
  await tick();
  assert.deepStrictEqual(t.etapes(), ['arrivee', 'panne:script_bloque', 'repli:script_bloque']);
  assert.deepStrictEqual(t.departs, [SESSION_OK.corps.url]);
  assert.strictEqual(t.demandes.length, 1);
  assert.deepStrictEqual(t.demandes[0].corps, {
    stripeCustomerId: 'cus_test', priceId: 'price_test', couponId: 'coupon_test', successUrl: OFFRE.successUrl,
    cancelUrl: OFFRE.cancelUrl, payment_method_types: ['sepa_debit']
  });
  await tick(120);
  assert.strictEqual(t.departs.length, 1, 'la minuterie ne repart pas');
});

test('un script en retard s\'arrête de lui-même', async () => {
  const t = page();
  t.bloquer(CDN + 'paiement.js');
  assert.strictEqual(t.w.OrdoPaiement, true);
});

test('écran planté au démarrage : départ vers Stripe ; planté plus tard : rien', async () => {
  const t = page();
  t.demarrer('');
  t.planter(CDN + 'paiement.js');
  await tick();
  assert.deepStrictEqual(t.etapes(), ['arrivee', 'panne:script_erreur', 'repli:script_erreur']);
  const u = page();
  u.demarrer('pret');
  u.planter(CDN + 'paiement.js');
  await tick(120);
  assert.deepStrictEqual(u.etapes(), ['arrivee']);
});

test('erreur d\'un autre script : rien', async () => {
  const t = page();
  t.demarrer('pret');
  t.bloquer('https://cdn.jsdelivr.net/gh/william-ordotype/crisp@main/crisp-loader.js');
  t.planter('https://www.ordotype.fr/souscription');
  await tick(120);
  assert.deepStrictEqual(t.departs, []);
});

test('rien au bout du délai, ou composant retiré de la page : départ vers Stripe', async () => {
  for (const ecran of [true, false]) {
    const t = page({ ecran });
    await tick(150);
    assert.deepStrictEqual(t.etapes(), ['arrivee', 'panne:script_lent', 'repli:script_lent']);
    assert.deepStrictEqual(t.departs, [SESSION_OK.corps.url]);
  }
});

test('serveur en panne ou réponse illisible : page de l\'offre, et le cul-de-sac est signalé', async () => {
  for (const reponse of ['reseau', { statut: 500, corps: '' }, { statut: 200, corps: '<html>' }, { statut: 200, corps: { url: 'javascript:alert(1)' } }]) {
    const t = page({ reponse });
    t.bloquer(CDN + 'loader.js');
    await tick();
    assert.deepStrictEqual(t.etapes(), ['arrivee', 'panne:script_bloque', 'echec:script_bloque']);
    assert.deepStrictEqual(t.departs, [OFFRE.page]);
  }
});

test('déjà abonné : page de l\'offre ; autre devise : la page indiquée par le serveur, sur ordotype.fr seulement', async () => {
  const t = page({ reponse: { statut: 409, corps: {} } });
  t.bloquer(CDN + 'loader.js');
  await tick();
  assert.deepStrictEqual(t.departs, [OFFRE.page]);
  const u = page({ reponse: { statut: 200, corps: { reason: 'currency_mismatch', redirectUrl: 'https://www.ordotype.fr/offre-suisse' } } });
  u.bloquer(CDN + 'loader.js');
  await tick();
  assert.deepStrictEqual(u.departs, ['https://www.ordotype.fr/offre-suisse']);
  const x = page({ reponse: { statut: 200, corps: { reason: 'currency_mismatch', redirectUrl: 'https://exemple.test/' } } });
  x.bloquer(CDN + 'loader.js');
  await tick();
  assert.deepStrictEqual(x.departs, [OFFRE.page]);
});

test('sans offre, sans client Stripe, ou stockage bloqué : la bonne page, sans demande au serveur', async () => {
  const attendus = [
    [{ offre: null }, '/nos-offres', ['panne:script_bloque']],
    [{ offre: { v: 1, priceId: 'p', page: '//exemple.test' } }, '/nos-offres', ['panne:script_bloque']],
    [{ client: null }, OFFRE.page, ['arrivee', 'panne:script_bloque']],
    [{ stockage: false }, '/nos-offres', ['panne:script_bloque']]
  ];
  for (const [options, adresse, etapes] of attendus) {
    const t = page(options);
    t.bloquer(CDN + 'loader.js');
    await tick();
    assert.deepStrictEqual(t.departs, [adresse]);
    assert.deepStrictEqual(t.etapes(), etapes);
    assert.strictEqual(t.demandes.length, 0);
  }
});

test('la balise ne porte ni client, ni membre, ni prix ; un même numéro relie les étapes', async () => {
  const t = page();
  t.bloquer(CDN + 'loader.js');
  await tick();
  t.balises.forEach((b) => {
    assert.ok(!/cus_|mem_|price_|cs_/.test(JSON.stringify(b)));
    assert.strictEqual(b.ctx.offre, 'offre-test');
    assert.strictEqual(b.ctx.page, '/souscription');
    assert.ok(/^[a-z0-9]{1,10}$/.test(b.ctx.affichage));
    assert.strictEqual(b.ctx.affichage, t.w.OrdoPaiementAffichage);
  });
});

test('retour arrière depuis Stripe : la page figée est rechargée', async () => {
  const revenir = (t) => {
    const e = new t.w.Event('pageshow');
    e.persisted = true;
    t.w.dispatchEvent(e);
  };
  const t = page();
  t.bloquer(CDN + 'loader.js');
  await tick();
  revenir(t);
  assert.strictEqual(t.departs[1], 'recharge');
  const u = page();
  u.demarrer('pret');
  revenir(u);
  assert.deepStrictEqual(u.departs, []);
});

test('balise indisponible : le membre part quand même', async () => {
  const t = page();
  t.w.navigator.sendBeacon = undefined;
  t.bloquer(CDN + 'loader.js');
  await tick();
  assert.deepStrictEqual(t.departs, [SESSION_OK.corps.url]);
});

test('le code se recopie dans la page : ES5, sans balise de fin de script', async () => {
  assert.ok(!/<\/script/i.test(SOURCE));
  assert.ok(!/=>|`|\b(?:let|const)\s/.test(SOURCE.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
});

(async () => {
  let echecs = 0;
  for (const { nom, fn } of cas) {
    try {
      await fn();
      console.log('ok  ' + nom);
    } catch (e) {
      echecs += 1;
      console.error('KO  ' + nom + '\n    ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n    '));
    }
  }
  console.log(`\n${cas.length - echecs}/${cas.length}`);
  process.exit(echecs ? 1 : 0);
})();
