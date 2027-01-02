#!/usr/bin/env node
/**
 * Écran de paiement (/souscription) : montants et dates lus dans la session, bon bouton,
 * repli sur la page de Stripe, erreurs, mesure sans donnée personnelle.
 *
 * Stripe, le serveur et l'horloge sont simulés ; le balisage est celui du composant
 * Webflow (test/fixtures/paiement-composant.html).
 *
 * Usage : node test/paiement-ecran.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const lireFichier = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const SCRIPT = lireFichier('paiement/paiement.js');
const COMPOSANT = lireFichier('test/fixtures/paiement-composant.html');
const SECRET = 'cs_test_a1b2_secret_NePasDivulguer';
const SESSION_URL = 'https://checkout.ordotype.fr/.netlify/functions/create-checkout-session';

// jsdom ne navigue pas : les départs sont notés au lieu d'être tentés.
const TESTABLE = SCRIPT
  .replace(/'pk_live_\w+'/, "'pk_test_x'")
  .replace(/window\.location\.href = /g, 'window.__depart = ')
  .replace(/window\.location\.replace\(/g, 'window.__partir(')
  .replace(/window\.location\.reload\(/g, 'window.__recharger(');

const OFFRE = {
  v: 1, mode: 'integre', nom: 'Le Club Test', option: 'offre-speciale',
  priceId: 'price_test', couponId: 'coupon_test', paymentMethods: ['sepa_debit'],
  successUrl: 'https://www.ordotype.fr/membership/mes-informations',
  cancelUrl: 'https://www.ordotype.fr/inscription-offre-speciale/offre-test',
  page: '/inscription-offre-speciale/offre-test?paiement=stripe',
  retour: '/inscription-offre-speciale/offre-test?paiement=integre'
};

const somme = (n) => ({ amount: String(n), minorUnitsAmount: n });
const unix = (iso) => Math.floor(Date.parse(iso) / 1000);

/** Session telle que Stripe.js la donne. */
function session({ du = 0, plein = 3000, remise = 900, pourcent = 30, mois = 13, essai = '2027-01-29T10:00:00Z', type = 'repeating', interval = 'month' } = {}) {
  return {
    id: 'cs_test_a1b2', currency: 'eur', minorUnitsAmountDivisor: 100, status: { type: 'open' },
    total: { total: somme(du) },
    discountAmounts: remise ? [{ percentOff: pourcent, recurring: type === 'forever' ? { type } : { type, durationInMonths: mois } }] : null,
    recurring: {
      interval, intervalCount: 1,
      dueNext: { subtotal: somme(plein), discount: somme(remise), taxExclusive: somme(0), total: somme(plein - remise) },
      trial: essai ? { trialEnd: unix(essai) } : null
    }
  };
}

const reponse = (status, body) => ({ ok: status < 400, status, json: () => Promise.resolve(body) });
const INTEGREE = (adresse = null) => reponse(200, { sessionId: 'cs_test_a1b2', clientSecret: SECRET, publishableKey: 'pk_test_x', adresse });
const HEBERGEE = () => reponse(200, { sessionId: 'cs_test_repli', url: 'https://checkout.stripe.com/c/pay/cs_test_repli' });
const pause = (ms = 15) => new Promise((r) => setTimeout(r, ms));

async function ouvrir({
  offre = OFFRE, donnees = session(), maintenant = '2026-12-29T10:00:00Z', client = 'cus_test',
  delai = 0, beacon = 'ok', stripeJs = 'ok', stripeLent = 0, attente = 40, repond = (corps) => (corps.integre ? INTEGREE(connue) : HEBERGEE()),
  validation = () => ({ type: 'success' }), confirmation = () => ({ type: 'success' }), champs = 'ready', loadActions = null,
  champsPage = false, uneLigne = false, connue = null, adresses = () => [], compte = () => ({ paymentMethod: { id: 'pm_test' } }), adresse = () => ({ type: 'success' }), membre = {}, identifie = true, reprise = () => ({ page: null })
} = {}) {
  const erreurs = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (e) => erreurs.push(e.message));
  const dom = new JSDOM(`<!doctype html><html><head></head><body>${COMPOSANT}</body></html>`, {
    url: 'https://www.ordotype.fr/souscription', runScripts: 'outside-only', virtualConsole
  });
  const w = dom.window;
  // Sans nos champs : la page d'avant, et l'écran de la carte.
  if (!champsPage) w.document.querySelectorAll('[data-paie^="champs-"], [data-paie="mandat"]').forEach((el) => el.remove());
  // Composant d'avant le champ d'adresse unique : un navigateur ou une page peut l'avoir encore.
  if (!uneLigne) w.document.querySelectorAll('[data-paie="suggestions"], [data-paie="adresse-main"], [data-paie="faux-rue"]').forEach((el) => el.remove());
  const t = { w, recherches: [], erreurs, departs: [], recharges: 0, demandes: [], rapports: [], paniers: [], balises: [], ecouteurs: {}, elements: {}, confirmations: 0, session: donnees, stripeDemande: 0, poses: [], comptes: [], adresses: [], reprises: [] };

  w.eval(`(() => { const D = Date, T = ${Date.parse(maintenant)};
    window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(T); } static now() { return T + (D.now() - ${Date.now()}); } }; })()`);
  Object.defineProperty(w, '__depart', { set(url) { t.departs.push(String(url)); } });
  w.__partir = (url) => t.departs.push(String(url));
  w.__recharger = () => { t.recharges += 1; };
  if (offre) w.sessionStorage.setItem('ordo-paiement-offre', typeof offre === 'string' ? offre : JSON.stringify(offre));
  w.OrdoMemberstack = { stripeCustomerId: client, memberId: identifie ? 'mem_test' : null, email: 'membre@example.org', customFields: membre, waitFor: () => Promise.resolve({ stripeCustomerId: client }) };
  w.$memberstackDom = { getMemberCookie: () => 'jeton-du-membre' };
  w.OrdoErrorReporter = {
    report: (c, e) => t.rapports.push(c + ' ' + e.name + ' ' + e.message),
    reportNetwork: (c, e) => t.rapports.push(c + ' ' + e.name + ' ' + e.message)
  };
  w.Blob = class { constructor(parties, { type }) { this.texte = parties.join(''); this.type = type; } };
  w.navigator.sendBeacon = (url, corps) => {
    if (/\/client-beacon$/.test(url)) t.balises.push(JSON.parse(corps));
    else if (beacon === 'jette') throw new Error('beacon');
    else t.paniers.push({ url_appelee: url, typeCorps: corps.type, ...JSON.parse(corps.texte) });
    return true;
  };
  w.fetch = (url, options) => {
    if (/\/reprise-paiement$/.test(url)) {
      t.reprises.push(options.headers.Authorization);
      return Promise.resolve().then(reprise).then((c) => reponse(200, c));
    }
    if (url.startsWith('https://data.geopf.fr/')) {
      const q = new URL(url).searchParams.get('q');
      t.recherches.push(q);
      return Promise.resolve().then(() => adresses(q, t)).then((r) => (typeof r === 'number' ? reponse(r, {}) : reponse(200, { features: r.map((properties) => ({ properties })) })));
    }
    const corps = JSON.parse(options.body);
    t.demandes.push({ url, corps, headers: options.headers });
    return Promise.resolve().then(() => repond(corps));
  };

  const element = (nom, options) => {
    const el = { nom, options, on: (evt, fn) => { el[evt] = fn; }, mount: (bloc) => {
      el.bloc = bloc;
      bloc.innerHTML = '<i data-champ="' + nom + '"></i>';
      // Comme chez Stripe : un champ n'est prêt qu'une fois la session connue.
      const cle = t.cle;
      Promise.resolve(t.init.clientSecret).then(() => pause(0)).then(() => {
        if (champs === 'ready') el.ready();
        else if (champs === 'loaderror') el.loaderror({ error: { message: 'load failed for ' + SECRET } });
      });
      t.poses.push(nom + ' ' + cle);
    } };
    t.elements[nom] = el;
    return el;
  };
  // Champ IBAN seul : prêt sans attendre la session, et muet sur ce qu'il contient.
  const champIban = (options) => {
    const el = { options, visees: 0, styles: [], sur: {}, on: (evt, fn) => { el.sur[evt] = fn; }, focus: () => { el.visees += 1; }, update: (o) => { el.styles.push(o.style); }, destroy: () => { t.poses.push('iban retiré'); },
      mount: (bloc) => {
        assert.strictEqual(bloc.childNodes.length, 0, 'Stripe demande un bloc vide');
        t.poses.push('iban ' + t.cle);
        bloc.innerHTML = '<i data-champ="iban"></i>';
        pause(0).then(() => (champs === 'ready' ? el.sur.ready() : champs === 'loaderror' && el.sur.loaderror({ error: { message: 'load failed' } })));
      } };
    t.iban = el;
    return el;
  };
  const Stripe = (cle, options) => {
    t.cle = cle;
    t.options = options;
    return { elements: () => ({ create: (type, o) => { assert.strictEqual(type, 'iban'); return champIban(o); } }), createPaymentMethod: (o) => { t.comptes.push(o); return Promise.resolve().then(() => compte(t)); }, initCheckout: (init) => {
      t.init = init;
      return {
        // Comme chez Stripe : la session lue est annoncée avant la réponse de loadActions.
        loadActions: () => Promise.resolve(init.clientSecret).then(() => { if (!loadActions) t.ecouteurs.change(t.session); }).then(() => loadActions || { type: 'success', actions: {
          getSession: () => t.session,
          validateElements: () => Promise.resolve(validation(t)),
          updateBillingAddress: (o) => { t.adresses.push(o); return Promise.resolve().then(() => adresse(t)); },
          confirm: (o) => { t.confirmations += 1; t.optionsConfirm = o; return Promise.resolve().then(() => confirmation(t)); }
        } }),
        on: (evt, fn) => { t.ecouteurs[evt] = fn; },
        createPaymentElement: (o) => element('paiement', o),
        createBillingAddressElement: (o) => element('adresse', o)
      };
    } };
  };
  const ajouter = w.document.head.appendChild.bind(w.document.head);
  w.document.head.appendChild = (noeud) => {
    if (noeud.tagName !== 'SCRIPT') return ajouter(noeud);
    t.stripeDemande += 1;
    assert.strictEqual(noeud.src, 'https://js.stripe.com/clover/stripe.js');
    setTimeout(() => {
      if (stripeJs !== 'ok') return noeud.onerror();
      w.Stripe = Stripe;
      noeud.onload();
    }, stripeLent);
    return noeud;
  };

  w.eval(delai ? TESTABLE.replace('ELEMENTS_TIMEOUT_MS = 15000', 'ELEMENTS_TIMEOUT_MS = ' + delai) : TESTABLE);
  await pause(attente);
  return t;
}

const $ = (t, nom) => t.w.document.querySelector(`[data-paie="${nom}"]`);
const vu = (t, nom) => { const el = $(t, nom); return !!el && !el.closest('[hidden]'); };
const normal = (s) => s.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
/** Texte visible, espaces insécables ramenées à des espaces. */
function texte(t, nom = 'ecran') {
  const copie = $(t, nom).cloneNode(true);
  copie.querySelectorAll('[hidden]').forEach((el) => el.remove());
  return normal(copie.textContent.replace(/([a-zà-ÿ.€])([A-ZÀ-Ý0-9])/g, '$1 $2'));
}
const etapes = (t) => Array.from(t.w.dataLayer || []).filter((e) => e.event === 'paiement_etape').map((e) => e.etape);
/** Signaux envoyés à nos serveurs : « étape:cause », ou « panne:cause ». */
const signaux = (t) => t.balises.map((b) => [b.type === 'PaiementEnPanne' ? 'panne' : b.ctx.etape, b.ctx.cause].filter(Boolean).join(':'));
const actif = (t) => $(t, 'btn').getAttribute('aria-disabled') === 'false' && !$(t, 'btn').classList.contains('is-disabled');
const cliquer = async (t, nom = 'btn') => { $(t, nom).click(); await pause(); };

const cas = [];
const test = (nom, fn) => cas.push({ nom, fn });

test('0 € aujourd\'hui : mois offert, remise limitée, « Démarrer la période d\'essai »', async () => {
  const t = await ouvrir();
  assert.strictEqual($(t, 'ecran').getAttribute('data-paie-etat'), 'pret');
  assert.strictEqual(texte(t, 'nom'), 'Le Club Test');
  assert.ok(vu(t, 'titre-un-mois') && !vu(t, 'titre-n-mois') && !vu(t, 'titre-remise') && !vu(t, 'titre-simple'));
  assert.match(texte(t, 'ligne-jour'), /Aujourd'hui ?0 €/);
  assert.match(texte(t, 'ligne-suite'), /29 janvier 2027 ?puis chaque mois, pendant 12 mois ?21 €/);
  assert.match(texte(t, 'ligne-apres'), /À partir du 29 janvier 2028 ?chaque mois ?30 €/);
  assert.strictEqual(texte(t, 'debit-plus-tard'), 'Rien n\'est débité avant le 29 janvier 2027. Premier prélèvement : 21 €.');
  assert.ok(!vu(t, 'debit-aujourdhui'));
  assert.strictEqual(texte(t, 'btn'), 'Démarrer la période d\'essai');
  assert.ok(actif(t));
  assert.match(texte(t), /Je souscris pour mon activité professionnelle\./);
  assert.ok(!vu(t, 'attente') && !vu(t, 'erreur'));
  assert.deepStrictEqual(t.erreurs, []);
});

test('un montant dû aujourd\'hui : le bouton porte ce montant, le premier prélèvement aussi', async () => {
  const t = await ouvrir({
    maintenant: '2027-01-04T10:00:00Z',
    donnees: session({ du: 1500, remise: 1500, pourcent: 50, mois: 3, essai: null })
  });
  assert.strictEqual(texte(t, 'titre-remise'), '3 mois à -50 %');
  assert.match(texte(t, 'ligne-jour'), /Aujourd'hui ?puis en février et en mars ?15 €/);
  assert.ok(!vu(t, 'ligne-suite'));
  assert.match(texte(t, 'ligne-apres'), /À partir du 4 avril 2027 ?chaque mois ?30 €/);
  assert.strictEqual(texte(t, 'debit-aujourdhui'), 'Premier prélèvement : 15 €, lancé aujourd\'hui. Puis 15 € en février et en mars.');
  assert.ok(!vu(t, 'debit-plus-tard'));
  assert.strictEqual(texte(t, 'btn'), 'Payer 15 € et m\'abonner');
});

test('autres offres : plusieurs mois offerts, remise sans fin, sans remise, centimes, 1er du mois', async () => {
  let t = await ouvrir({ donnees: session({ essai: '2027-06-29T10:00:00Z', mois: 18 }) });
  assert.strictEqual(texte(t, 'titre-n-mois'), '6 premiers mois offerts');
  assert.match(texte(t, 'ligne-suite'), /pendant 12 mois/);
  t = await ouvrir({ donnees: session({ type: 'forever' }) });
  assert.ok(vu(t, 'detail-suite') && !vu(t, 'detail-suite-limitee') && !vu(t, 'ligne-apres'));
  t = await ouvrir({ donnees: session({ du: 3000, remise: 0, essai: null }) });
  assert.ok(vu(t, 'titre-simple') && vu(t, 'ligne-suite') && !vu(t, 'ligne-apres'));
  assert.match(texte(t, 'ligne-suite'), /29 janvier 2027 ?puis chaque mois ?30 €/);
  assert.strictEqual(texte(t, 'debit-aujourdhui'), 'Premier prélèvement : 30 €, lancé aujourd\'hui.');
  t = await ouvrir({ maintenant: '2027-01-01T10:00:00Z', donnees: session({ plein: 2990, remise: 897, essai: '2027-02-01T10:00:00Z' }) });
  assert.strictEqual(texte(t, 'debit-plus-tard'), 'Rien n\'est débité avant le 1er février 2027. Premier prélèvement : 20,93 €.');
});

// Formes lues dans de vraies sessions du Stripe de test : un code de 100 % ne donne ni essai ni
// date, et la prochaine échéance vaut 0 € tant qu'il dure.
const PRATICIEN = Object.assign({}, OFFRE, { priceId: 'price_1R2YXmKEPftl7d7i0KUuy1bP', couponId: 'y9oEPETj', page: '/inscription-en-cours/praticien-sepa?paiement=stripe', retour: '/inscription-non-terminee/praticien-sepa' });
const REMPLA = Object.assign({}, PRATICIEN, { priceId: 'price_1REohrKEPftl7d7iemVKnl9Y', couponId: 'IJqN4FxB' });
function gratuitParCode(type, mois) {
  const s = session({ remise: type ? 3000 : 0, essai: null });
  s.discountAmounts = [{ percentOff: 100, recurring: type ? { type, durationInMonths: mois } : null }];
  s.recurring.dueNext.billingCycleAnchor = null;
  return s;
}

test('code promo de 100 % sans essai : date et montant du premier prélèvement, avant et après Stripe', async () => {
  for (const [offre, donnees, titre, date] of [
    [PRATICIEN, gratuitParCode(null), 'Premier mois offert', '29 janvier 2027'],
    [REMPLA, gratuitParCode('repeating', 6), '6 premiers mois offerts', '29 juin 2027']
  ]) {
    for (const stripeLent of [0, 80]) {
      const t = await ouvrir({ champsPage: true, offre, donnees, stripeLent, attente: 20 });
      const controle = () => {
        assert.ok(texte(t).includes(titre), titre);
        assert.match(texte(t, 'ligne-jour'), /Aujourd'hui ?0 €/);
        assert.match(texte(t, 'ligne-suite'), new RegExp(date + ' ?puis chaque mois ?30 €'));
        assert.ok(!vu(t, 'ligne-apres'));
        assert.strictEqual(texte(t, 'debit-plus-tard'), 'Rien n\'est débité avant le ' + date + '. Premier prélèvement : 30 €.');
        assert.strictEqual(texte(t, 'btn'), 'Démarrer la période d\'essai');
      };
      controle();
      await pause(120);
      controle();
      assert.deepStrictEqual([t.rapports, t.departs, t.erreurs], [[], [], []]);
    }
  }
});

test('code promo de 100 % sans fin : aucune date inventée, le membre part sur la page de Stripe', async () => {
  const t = await ouvrir({ donnees: gratuitParCode('forever') });
  assert.deepStrictEqual(t.departs, ['https://checkout.stripe.com/c/pay/cs_test_repli']);
});

test('« obligation de paiement » nulle part, aucun jeton ni secret à l\'écran', async () => {
  const interdit = /obligation\s+de\s+paiement/i;
  for (const f of ['paiement/paiement.js', 'paiement/loader.js', 'inscription-offre-speciale/paiement-integre.js', 'test/fixtures/paiement-composant.html']) {
    assert.ok(!interdit.test(lireFichier(f)), f);
  }
  for (const donnees of [session(), session({ du: 1500, remise: 1500, pourcent: 50, mois: 3, essai: null })]) {
    const t = await ouvrir({ donnees });
    const page = t.w.document.body.textContent;
    assert.ok(!interdit.test(page));
    assert.ok(!/\{[a-z_]+\}/.test(texte(t)), texte(t));
    assert.ok(!t.w.document.documentElement.outerHTML.includes(SECRET));
  }
});

test('les signes « : », « ? » et « € » ne passent jamais seuls à la ligne', async () => {
  const t = await ouvrir();
  assert.ok(!/ [:?%€]/.test($(t, 'ecran').textContent), 'espace simple avant un signe');
  assert.ok($(t, 'debit-plus-tard').textContent.includes('prélèvement\u00a0: 21\u00a0€'));
});

test('demande au serveur : offre de la page, jeton du membre, session intégrée', async () => {
  const t = await ouvrir();
  assert.strictEqual(t.demandes.length, 1);
  const { url, corps, headers } = t.demandes[0];
  assert.strictEqual(url, SESSION_URL);
  assert.strictEqual(headers.Authorization, 'Bearer jeton-du-membre');
  assert.deepStrictEqual(corps, {
    stripeCustomerId: 'cus_test', priceId: 'price_test', couponId: 'coupon_test',
    successUrl: OFFRE.successUrl, cancelUrl: OFFRE.cancelUrl, payment_method_types: ['sepa_debit'], integre: true
  });
  assert.strictEqual(await t.init.clientSecret, SECRET);
  assert.strictEqual(t.cle, 'pk_test_x');
});

test('mode carte : demande et titre adaptés, aide IBAN masquée quand la carte est choisie', async () => {
  const t = await ouvrir({ offre: Object.assign({}, OFFRE, { mode: 'carte' }) });
  assert.strictEqual(t.demandes[0].corps.integre, 'carte');
  assert.ok(vu(t, 'titre-moyens') && !vu(t, 'titre-iban') && vu(t, 'aide-btn'));
  t.elements.paiement.change({ empty: true, complete: false, value: { type: 'card' } });
  assert.ok(!vu(t, 'aide-btn'));
  t.elements.paiement.change({ empty: false, complete: true, value: { type: 'card' } });
  assert.deepStrictEqual(etapes(t).slice(-2), ['carte_commencee', 'carte_complete']);
});

test('parcours réussi : étapes mesurées, page de retour, aucune donnée personnelle', async () => {
  const t = await ouvrir();
  const change = (e) => t.elements.paiement.change(Object.assign({ value: { type: 'sepa_debit' } }, e));
  change({ empty: true, complete: false });
  change({ empty: false, complete: false });
  change({ empty: false, complete: false });
  change({ empty: false, complete: true });
  await cliquer(t);
  assert.deepStrictEqual(etapes(t), ['formulaire_affiche', 'iban_commence', 'iban_complet', 'bouton_clique', 'reussite']);
  assert.strictEqual(JSON.stringify(t.optionsConfirm), '{"redirect":"if_required"}');
  assert.deepStrictEqual(t.departs, ['https://www.ordotype.fr/membership/mes-informations?ordo_checkout=cs_test_a1b2']);
  assert.strictEqual(t.w.sessionStorage.getItem('ordo-paiement-offre'), null);
  const clics = t.w.dataLayer.filter((e) => e.event === 'stripe_signup_click');
  assert.strictEqual(clics.length, 1);
  assert.strictEqual(clics[0].checkoutSessionId, 'cs_test_a1b2');
  const mesures = JSON.stringify(t.w.dataLayer);
  for (const prive of [SECRET, 'cus_test', 'mem_test', 'membre@example.org', 'jeton-du-membre']) assert.ok(!mesures.includes(prive), prive);
  await cliquer(t);
  assert.strictEqual(t.confirmations, 1, 'un second clic ne valide pas deux fois');
});

test('le bouton Webflow est un lien : Espace le déclenche, l\'adresse ne change pas, inactif il ne fait rien', async () => {
  const t = await ouvrir();
  const btn = $(t, 'btn');
  const avant = t.w.location.href;
  btn.setAttribute('aria-disabled', 'true');
  await cliquer(t);
  assert.strictEqual(t.confirmations, 0);
  btn.setAttribute('aria-disabled', 'false');
  const espace = new t.w.KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true });
  btn.dispatchEvent(espace);
  await pause();
  assert.ok(espace.defaultPrevented);
  assert.strictEqual(t.confirmations, 1);
  assert.strictEqual(t.w.location.href, avant);
});

test('pendant l\'enregistrement : bouton bloqué, « Ne fermez pas cette page. »', async () => {
  let finir;
  const t = await ouvrir({ confirmation: () => new Promise((r) => { finir = r; }) });
  await cliquer(t);
  assert.ok(!actif(t));
  assert.strictEqual(texte(t, 'btn'), 'Enregistrement en cours…');
  assert.ok(vu(t, 'ne-pas-fermer') && !vu(t, 'securite'));
  finir({ type: 'success' });
  await pause();
  assert.strictEqual(t.departs.length, 1);
});

test('champ incomplet : Stripe l\'écrit sous le champ, rien n\'est validé, le bouton revient', async () => {
  const t = await ouvrir({ validation: () => ({ type: 'error', error: { message: 'IBAN incomplet' } }) });
  const defilements = [];
  t.w.scrollTo = (o) => defilements.push(o.top);
  // Sur téléphone, les champs sont au-dessus de l'écran quand on touche le bouton.
  const placeEn = (id, haut) => { t.w.document.getElementById(id).parentNode.getBoundingClientRect = () => ({ top: haut }); };
  t.w.pageYOffset = 900;
  placeEn('paie-element-paiement', -500);
  placeEn('paie-element-adresse', -100);
  await cliquer(t);
  assert.deepStrictEqual(defilements, [384], 'retour sur l\'IBAN');
  t.elements.paiement.change({ complete: true, empty: false, value: { type: 'sepa_debit' } });
  await cliquer(t);
  assert.deepStrictEqual(defilements, [384, 784], 'IBAN complet : retour sur l\'adresse');
  placeEn('paie-element-adresse', 60);
  await cliquer(t);
  assert.strictEqual(defilements.length, 2, 'champ déjà visible : la page ne bouge pas');
  assert.strictEqual(t.confirmations, 0);
  assert.ok(!vu(t, 'erreur'));
  assert.strictEqual(texte(t, 'btn'), 'Démarrer la période d\'essai');
  assert.ok(actif(t));
});

test('refus : message de Stripe, « Réessayer », puis réussite', async () => {
  const t = await ouvrir({
    confirmation: (x) => (x.confirmations === 1 ? { type: 'error', error: { code: 'paymentFailed', message: 'Votre carte a été refusée.' } } : { type: 'success' })
  });
  // Le message est sous l'écran : la page y descend.
  const defilements = [];
  t.w.scrollTo = (o) => defilements.push(o.top);
  t.w.pageYOffset = 200;
  $(t, 'erreur').getBoundingClientRect = () => ({ top: 924, bottom: 1069 });
  await cliquer(t);
  assert.deepStrictEqual(defilements, [1108], 'retour sur le message');
  assert.ok(vu(t, 'erreur') && vu(t, 'erreur-refus') && !vu(t, 'erreur-reseau'));
  assert.strictEqual(texte(t, 'erreur-refus'), 'Votre carte a été refusée. Rien n\'a été débité.');
  assert.strictEqual(texte(t, 'btn'), 'Réessayer');
  t.ecouteurs.change(t.session);
  assert.strictEqual(texte(t, 'erreur-refus'), 'Votre carte a été refusée. Rien n\'a été débité.', 'le message survit à une mise à jour de la session');
  await cliquer(t);
  assert.ok(!vu(t, 'erreur'));
  assert.strictEqual(t.departs.length, 1);
});

test('panne de réseau : message clair ; si Stripe a tout de même enregistré, page de retour', async () => {
  const panne = () => { throw new TypeError('Failed to fetch'); };
  let t = await ouvrir({ confirmation: panne });
  await cliquer(t);
  assert.ok(vu(t, 'erreur-reseau') && !vu(t, 'erreur-refus'));
  assert.strictEqual(texte(t, 'btn'), 'Réessayer');
  assert.strictEqual(t.departs.length, 0);
  t = await ouvrir({ confirmation: (x) => { x.session = Object.assign({}, x.session, { status: { type: 'complete' } }); return panne(); } });
  await cliquer(t);
  assert.strictEqual(t.departs.length, 1);
  assert.ok(!vu(t, 'erreur'));
});

test('session expirée au clic : la page se recharge pour en ouvrir une neuve', async () => {
  const t = await ouvrir();
  t.session = Object.assign({}, t.session, { status: { type: 'expired' } });
  await cliquer(t);
  assert.strictEqual(t.recharges, 1);
  assert.strictEqual(t.confirmations, 0);
});

test('la place du formulaire est gardée jusqu\'à ce que la taille des champs soit stable', async () => {
  const t = await ouvrir();
  const bloc = t.w.document.getElementById('paie-element-paiement');
  assert.ok(vu(t, 'groupe-adresse'));
  assert.strictEqual(t.elements.paiement.bloc.style.height, '', 'champ déplié dès qu\'il est prêt');
  assert.match(bloc.style.height, /^\d+px$/);
  assert.strictEqual(t.w.document.getElementById('paie-element-adresse').style.height, '96px');
  await pause(1200);
  assert.strictEqual(bloc.style.height, '');
  assert.strictEqual(bloc.style.overflow, '');
  assert.strictEqual(t.w.document.getElementById('paie-element-adresse').style.height, '');
});

test('Stripe.js, session et champs partent ensemble, le formulaire s\'ouvre une fois tout prêt', async () => {
  // Serveur lent : les champs de Stripe sont déjà posés, repliés, et rien ne se valide.
  let t = await ouvrir({ repond: () => pause(120).then(INTEGREE) });
  assert.deepStrictEqual(t.poses, ['paiement pk_test_x', 'adresse pk_test_x']);
  assert.strictEqual($(t, 'ecran').getAttribute('data-paie-etat'), 'chargement');
  assert.ok(vu(t, 'attente') && !actif(t));
  assert.strictEqual(t.w.document.querySelector('[data-champ="paiement"]').parentNode.style.height, '0px');
  assert.deepStrictEqual(etapes(t), []);
  await pause(140);
  assert.strictEqual($(t, 'ecran').getAttribute('data-paie-etat'), 'pret');
  assert.ok(!vu(t, 'attente') && actif(t));
  assert.strictEqual(t.poses.length, 2);
  assert.deepStrictEqual(etapes(t), ['formulaire_affiche']);

  // Stripe lent : la session est déjà demandée.
  t = await ouvrir({ stripeLent: 120 });
  assert.strictEqual(t.demandes.length, 1);
  assert.strictEqual(t.poses.length, 0);
  await pause(140);
  assert.ok(actif(t));
  assert.deepStrictEqual(t.rapports, []);
});

test('attente : squelettes à la place des textes et des champs, nom de l\'offre déjà lisible', async () => {
  const barres = (t, dans = '') => Array.from(t.w.document.querySelectorAll(`${dans} [data-paie-squelette]`));
  let t = await ouvrir({ repond: () => pause(120).then(INTEGREE) });
  assert.strictEqual(texte(t, 'nom'), 'Le Club Test');
  assert.strictEqual($(t, 'nom').style.visibility, 'visible');
  for (const nom of ['titre-un-mois', 'ligne-suite', 'debit-plus-tard']) {
    assert.ok(barres(t, `[data-paie="${nom}"]`).length, nom);
  }
  assert.ok(barres(t, '#paie-element-paiement').length > 2 && barres(t, '#paie-element-adresse').length);
  assert.strictEqual(barres(t, '[data-paie="btn"]').length, 0);
  assert.ok(barres(t).every((el) => el.getAttribute('aria-hidden') === 'true'));
  // Ni jeton, ni montant ou date qui pourraient passer pour les vrais.
  const caches = barres(t).map((el) => el.textContent).join(' ');
  assert.ok(!/[{}]|[1-9]/.test(caches), caches);
  await pause(140);
  assert.deepStrictEqual(barres(t), []);
  assert.deepStrictEqual(t.erreurs, []);

  // Tout en panne : les barres s'effacent, l'erreur reste seule.
  t = await ouvrir({ repond: () => reponse(502, { error: 'panne' }) });
  assert.ok(vu(t, 'erreur') && barres(t).every((el) => el.style.visibility === 'hidden'));
});

test('champs jamais prêts : le bouton reste inactif, le montant est affiché', async () => {
  const t = await ouvrir({ champs: 'muet' });
  assert.strictEqual($(t, 'ecran').getAttribute('data-paie-etat'), 'pret');
  assert.ok(vu(t, 'attente') && !actif(t));
  assert.deepStrictEqual(etapes(t), []);
  t.w.close();
});

test('clé publique différente de celle du serveur : champs reposés avec la sienne, et signalé', async () => {
  const t = await ouvrir({ repond: () => reponse(200, { sessionId: 'cs_test_a1b2', clientSecret: SECRET, publishableKey: 'pk_test_autre' }) });
  assert.deepStrictEqual(t.poses, ['paiement pk_test_x', 'adresse pk_test_x', 'paiement pk_test_autre', 'adresse pk_test_autre']);
  assert.strictEqual(t.w.document.querySelectorAll('[data-champ]').length, 2);
  assert.ok(actif(t));
  assert.deepStrictEqual(t.departs, []);
  assert.strictEqual(t.rapports.length, 1);
  assert.match(t.rapports[0], /cle-publiable/);
  assert.ok(!t.rapports[0].includes('pk_'));
});

test('formulaire affiché : le panier est signalé une fois, avec une adresse qui ramène à l\'offre', async () => {
  const t = await ouvrir();
  assert.ok(actif(t));
  assert.strictEqual(t.paniers.length, 1);
  const [p] = t.paniers;
  assert.match(p.url_appelee, /\/notify-webhook$/);
  assert.deepStrictEqual([p.type, p.typeCorps], ['abandon-cart', 'text/plain']);
  assert.strictEqual(p.checkoutSessionId, 'cs_test_a1b2');
  assert.strictEqual(p.url, 'https://checkout.ordotype.fr/panier/cs_test_a1b2/' + OFFRE.option);
  assert.deepStrictEqual([p.stripeCustomerId, p.memberstackUserId, p.option, p.priceId], ['cus_test', 'mem_test', OFFRE.option, OFFRE.priceId]);
  assert.ok(!JSON.stringify(p).includes('secret_'));
  assert.deepStrictEqual(t.departs, []);
});

test('signal du panier en panne : le formulaire reste utilisable, et c\'est signalé', async () => {
  const t = await ouvrir({ beacon: 'jette' });
  assert.ok(actif(t));
  assert.deepStrictEqual(t.departs, []);
  assert.deepStrictEqual(etapes(t), ['formulaire_affiche']);
  assert.strictEqual(t.rapports.length, 1, JSON.stringify(t.rapports));
  assert.match(t.rapports[0], /panier/);
});

test('déjà abonné : aucun panier signalé', async () => {
  const t = await ouvrir({ repond: () => reponse(409, { error: 'already-subscribed', reason: 'already-subscribed', eligible: false }) });
  assert.strictEqual(t.paniers.length, 0);
  assert.deepStrictEqual(t.departs, [OFFRE.page]);
});

test('Stripe.js bloqué : page de Stripe, un seul repli', async () => {
  const t = await ouvrir({ stripeJs: 'bloqué' });
  assert.deepStrictEqual(t.demandes.map((d) => 'integre' in d.corps), [true, false]);
  assert.ok(!t.demandes[1].headers.Authorization);
  assert.deepStrictEqual(t.departs, ['https://checkout.stripe.com/c/pay/cs_test_repli']);
  assert.strictEqual(t.paniers.length, 1);
  assert.strictEqual(t.paniers[0].url, 'https://checkout.stripe.com/c/pay/cs_test_repli');
  assert.ok(vu(t, 'attente-repli') && !vu(t, 'attente'));
  assert.deepStrictEqual(etapes(t), ['repli']);
  assert.strictEqual(t.rapports.length, 1);
  assert.match(t.rapports[0], /stripe-js/);
});

test('session refusée avant l\'arrivée de Stripe.js : repli immédiat, aucun champ posé ensuite', async () => {
  const t = await ouvrir({ stripeLent: 80, repond: (c) => (c.integre ? reponse(503, { error: 'x' }) : HEBERGEE()) });
  assert.deepStrictEqual(t.departs, ['https://checkout.stripe.com/c/pay/cs_test_repli']);
  await pause(100);
  assert.strictEqual(t.poses.length, 0);
  assert.strictEqual(t.demandes.length, 2);
  assert.strictEqual(t.departs.length, 1);
  assert.strictEqual(t.rapports.length, 1);
  assert.match(t.rapports[0], /OrdoPaiement:session/);
});

test('session intégrée refusée, champs en panne ou session illisible : page de Stripe', async () => {
  const sansRecurrence = session();
  delete sansRecurrence.recurring;
  for (const options of [
    { repond: (c) => (c.integre ? reponse(503, { error: 'integre_indisponible' }) : HEBERGEE()) },
    { champs: 'loaderror' },
    { loadActions: { type: 'error', error: { message: 'No such session ' + SECRET } } },
    { donnees: sansRecurrence }
  ]) {
    const t = await ouvrir(options);
    assert.deepStrictEqual(t.departs, ['https://checkout.stripe.com/c/pay/cs_test_repli']);
    assert.strictEqual(t.w.document.querySelectorAll('[data-champ]').length, 0);
    assert.strictEqual($(t, 'ecran').getAttribute('data-paie-etat'), 'chargement');
    assert.strictEqual(t.rapports.length, 1, JSON.stringify(t.rapports));
    assert.deepStrictEqual(etapes(t), ['repli']);
    assert.ok(!JSON.stringify(t.rapports).includes('secret_'), JSON.stringify(t.rapports));
  }
});

test('repli après une session reçue : le serveur sait laquelle fermer ; sinon rien à fermer', async () => {
  let t = await ouvrir({ champs: 'loaderror' });
  assert.deepStrictEqual(t.demandes.map((d) => d.corps.remplace), [undefined, 'cs_test_a1b2']);
  t = await ouvrir({ repond: (c) => (c.integre ? reponse(503, { error: 'x' }) : HEBERGEE()) });
  assert.ok(!('remplace' in t.demandes[1].corps));
});

test('repli alors que la première session est déjà payée : page de l\'offre, aucune seconde session', async () => {
  const t = await ouvrir({ champs: 'loaderror', repond: (c) => (c.integre ? INTEGREE() : reponse(409, { error: 'already-subscribed', reason: 'already-subscribed', eligible: false })) });
  assert.deepStrictEqual(t.departs, [OFFRE.page]);
  assert.strictEqual(t.paniers.length, 0);
});

test('autre appareil : le serveur retrouve la page de l\'offre du membre connecté', async () => {
  let t = await ouvrir({ offre: null, reprise: () => ({ page: '/inscription-offre-speciale/offre-test' }) });
  assert.deepStrictEqual(t.departs, ['/inscription-offre-speciale/offre-test']);
  assert.deepStrictEqual(t.reprises, ['Bearer jeton-du-membre']);
  assert.strictEqual(t.demandes.length + t.stripeDemande, 0);
  t = await ouvrir({ offre: null, reprise: () => ({ page: '/inscription-non-terminee/rempla-sepa' }) });
  assert.deepStrictEqual(t.departs, ['/inscription-non-terminee/rempla-sepa']);
  for (const options of [
    { reprise: () => { throw new Error('réseau'); } }, { reprise: () => ({ page: '//exemple.org' }) },
    { reprise: () => ({ page: '/membership/compte' }) }, { reprise: () => null },
    { reprise: () => ({ page: '/inscription-non-terminee/autre-sepa' }) }
  ]) {
    t = await ouvrir(Object.assign({ offre: null }, options));
    assert.deepStrictEqual(t.departs, ['/nos-offres']);
  }
  t = await ouvrir({ offre: null, identifie: false });
  assert.deepStrictEqual([t.departs, t.reprises], [['/nos-offres'], []]);
});

test('repli en panne lui aussi : erreur et « Réessayer », qui recharge la page', async () => {
  const t = await ouvrir({ repond: () => reponse(502, { error: 'panne' }) });
  assert.ok(vu(t, 'erreur') && vu(t, 'erreur-reseau') && !vu(t, 'attente-repli'));
  assert.strictEqual(texte(t, 'btn'), 'Réessayer');
  assert.strictEqual(t.departs.length, 0);
  await cliquer(t);
  assert.strictEqual(t.recharges, 1);
});

test('déjà abonné : retour à la page de l\'offre ; client en autre devise : sa page', async () => {
  const abonne = () => reponse(409, { error: 'x', reason: 'x', eligible: false });
  let t = await ouvrir({ repond: abonne });
  assert.deepStrictEqual(t.departs, [OFFRE.page]);
  assert.ok(!actif(t) && t.demandes.length === 1);
  assert.deepStrictEqual(t.rapports, []);
  // Sans attendre Stripe.js, même s'il finit par être bloqué.
  t = await ouvrir({ repond: abonne, stripeLent: 80, stripeJs: 'bloqué' });
  assert.deepStrictEqual(t.departs, [OFFRE.page]);
  await pause(100);
  assert.deepStrictEqual([t.departs.length, t.demandes.length, t.rapports.length], [1, 1, 0]);
  t = await ouvrir({ repond: () => reponse(200, { reason: 'currency_mismatch', redirectUrl: 'https://www.ordotype.fr/offre-suisse' }) });
  assert.deepStrictEqual(t.departs, ['https://www.ordotype.fr/offre-suisse']);
});

test('sans offre déposée, ou offre douteuse : page des offres, rien n\'est demandé', async () => {
  for (const offre of [null, 'pas du JSON', Object.assign({}, OFFRE, { page: '//exemple.org' }), Object.assign({}, OFFRE, { priceId: '' })]) {
    const t = await ouvrir({ offre });
    assert.deepStrictEqual(t.departs, ['/nos-offres']);
    assert.strictEqual(t.demandes.length + t.stripeDemande, 0);
  }
  const t = await ouvrir({ client: null });
  assert.deepStrictEqual(t.departs, [OFFRE.page]);
});

test('« Retour à l\'offre » et aide « Où trouver mon IBAN ? »', async () => {
  const t = await ouvrir();
  assert.strictEqual($(t, 'retour').getAttribute('href'), OFFRE.retour);
  assert.ok(!vu(t, 'aide'));
  await cliquer(t, 'aide-btn');
  assert.ok(vu(t, 'aide'));
  assert.strictEqual($(t, 'aide-btn').getAttribute('aria-expanded'), 'true');
  await cliquer(t, 'aide-btn');
  assert.ok(!vu(t, 'aide'));
});

// --- Champs de la page (IBAN et adresse) ---

// Ce que Stripe dit de son champ IBAN : jamais son contenu.
const IBAN = { vide: { empty: true, complete: false }, faux: { empty: false, complete: false }, bon: { empty: false, complete: true } };
const HOMEDOC = Object.assign({}, OFFRE, { priceId: 'price_1R2CIyKEPftl7d7iPflK6YQN', couponId: 'xmqd2shA' });
const champ = (t, nom) => $(t, 'champ-' + nom);
function saisir(t, nom, valeur) {
  if (nom === 'iban') return t.iban.sur.change(IBAN[valeur]);
  const el = champ(t, nom);
  el.focus();
  el.value = valeur;
  el.dispatchEvent(new t.w.Event(nom === 'pays' ? 'change' : 'input', { bubbles: true }));
}
function remplir(t, valeurs = {}) {
  const tout = Object.assign({ iban: 'bon', nom: 'Camille Test', rue: '1 rue de la Paix', cp: '75002', ville: 'Paris' }, valeurs);
  Object.keys(tout).filter((nom) => tout[nom] !== undefined).forEach((nom) => saisir(t, nom, tout[nom]));
}

test('champs de la page : affichés avant Stripe.js, montants connus d\'avance, bouton déjà actif', async () => {
  const t = await ouvrir({ champsPage: true, offre: HOMEDOC, stripeLent: 150, attente: 20, membre: { prnom: 'Camille', nom: 'Test' } });
  assert.ok(vu(t, 'champs-iban') && vu(t, 'champs-adresse') && vu(t, 'mandat'));
  assert.ok(!vu(t, 'attente') && !vu(t, 'vide-iban') && !vu(t, 'faux-iban'));
  assert.match(texte(t, 'ligne-suite'), /29 janvier 2027 ?puis chaque mois, pendant 12 mois ?21 €/);
  assert.strictEqual(texte(t, 'btn'), 'Démarrer la période d\'essai');
  assert.ok(actif(t));
  assert.ok(champ(t, 'iban').querySelector('[data-paie-squelette]'), 'attente dans le cadre de l\'IBAN');
  assert.strictEqual(champ(t, 'nom').value, 'Camille Test');
  await pause(200);
  assert.ok(actif(t));
  assert.deepStrictEqual(t.poses, ['iban pk_test_x'], 'un seul champ de Stripe : l\'IBAN');
  assert.ok(!champ(t, 'iban').querySelector('[data-paie-squelette]') && champ(t, 'iban').querySelector('[data-champ="iban"]'));
  assert.deepStrictEqual(t.rapports.concat(t.erreurs), []);
});

// Serveur lent : la saisie peut être finie avant que la session arrive.
const LENTE = (ms, suite = INTEGREE) => (corps) => (corps.integre ? pause(ms).then(suite) : HEBERGEE());

test('clic avant la session, saisie complète : attente visible, puis une seule validation', async () => {
  const t = await ouvrir({ champsPage: true, offre: HOMEDOC, repond: LENTE(120) });
  remplir(t);
  await cliquer(t);
  await cliquer(t);
  assert.ok(!actif(t));
  assert.ok(vu(t, 'btn-encours') && vu(t, 'ne-pas-fermer') && !vu(t, 'btn-essai'));
  assert.deepStrictEqual([t.comptes.length, t.confirmations, t.departs.length], [0, 0, 0]);
  await pause(180);
  assert.deepStrictEqual([t.comptes.length, t.confirmations, t.departs.length], [1, 1, 1]);
  assert.match(t.departs[0], /mes-informations\?ordo_checkout=/);
  const etapes = (t.w.dataLayer || []).filter((e) => e.event === 'paiement_etape').map((e) => e.etape);
  assert.strictEqual(etapes.slice(-3).join(' '), 'formulaire_affiche bouton_clique reussite');
  assert.deepStrictEqual(t.rapports.concat(t.erreurs), []);
});

test('clic avant la session, prix différent chez Stripe : rien n\'est validé, le membre relit', async () => {
  for (const donnees of [session({ plein: 3200, remise: 960 }), session({ du: 1500, essai: null })]) {
    const t = await ouvrir({ champsPage: true, offre: HOMEDOC, donnees, repond: LENTE(80) });
    remplir(t);
    await cliquer(t);
    await pause(140);
    assert.deepStrictEqual([t.comptes.length, t.confirmations], [0, 0]);
    assert.match(texte(t, 'erreur'), /Le prix affiché a changé\. Vérifiez-le, puis validez à nouveau\./);
    assert.ok(actif(t) && !vu(t, 'btn-encours'));
    assert.strictEqual((t.w.dataLayer || []).filter((e) => e.code_erreur === 'montant_change').length, 1);
    await cliquer(t);
    assert.strictEqual(t.confirmations, 1);
  }
});

test('clic avant la session, saisie incomplète : signalée tout de suite, rien ne part ensuite', async () => {
  const t = await ouvrir({ champsPage: true, offre: HOMEDOC, repond: LENTE(80) });
  remplir(t, { iban: 'faux', ville: '' });
  await cliquer(t);
  assert.ok(vu(t, 'faux-iban') && vu(t, 'vide-ville') && !vu(t, 'vide-nom'));
  assert.ok(actif(t) && !vu(t, 'btn-encours'));
  await pause(140);
  assert.deepStrictEqual([t.comptes.length, t.confirmations], [0, 0]);
  assert.ok(actif(t));
});

test('clic avant l\'arrivée du champ IBAN : il n\'est réclamé qu\'une fois affiché', async () => {
  const t = await ouvrir({ champsPage: true, offre: HOMEDOC, stripeLent: 120, attente: 20 });
  await cliquer(t);
  assert.ok(vu(t, 'vide-rue') && !vu(t, 'vide-iban'));
  remplir(t, { iban: undefined });
  await cliquer(t);
  assert.ok(vu(t, 'btn-encours'));
  await pause(180);
  assert.ok(vu(t, 'vide-iban') && actif(t) && !vu(t, 'btn-encours'));
  assert.ok(t.iban.visees > 0);
  assert.deepStrictEqual([t.comptes.length, t.confirmations], [0, 0]);
  assert.deepStrictEqual(t.erreurs, []);
});

test('clic avant une session refusée, ou membre déjà abonné : bouton refermé, rien n\'est validé', async () => {
  const refusee = await ouvrir({ champsPage: true, offre: HOMEDOC, repond: LENTE(80, () => reponse(500, {})) });
  remplir(refusee);
  await cliquer(refusee);
  await pause(140);
  assert.deepStrictEqual(refusee.departs, ['https://checkout.stripe.com/c/pay/cs_test_repli']);
  assert.ok(!actif(refusee) && !vu(refusee, 'btn-encours') && !vu(refusee, 'ne-pas-fermer'));
  assert.strictEqual(champ(refusee, 'rue').value, '');
  await cliquer(refusee);
  assert.deepStrictEqual([refusee.comptes.length, refusee.confirmations], [0, 0]);

  const abonne = await ouvrir({ champsPage: true, offre: HOMEDOC, repond: LENTE(80, () => reponse(409, { error: 'already_subscribed' })) });
  remplir(abonne);
  await cliquer(abonne);
  await pause(140);
  assert.deepStrictEqual(abonne.departs, [OFFRE.page]);
  assert.deepStrictEqual([abonne.comptes.length, abonne.confirmations], [0, 0]);
});

test('liste des pays : France choisie, outre-mer en tête, noms en français, sans doublon', async () => {
  const t = await ouvrir({ champsPage: true });
  const pays = Array.from(champ(t, 'pays').options);
  assert.strictEqual(champ(t, 'pays').value, 'FR');
  assert.deepStrictEqual(pays.slice(0, 3).map((o) => o.text), ['France', 'Guadeloupe', 'Martinique']);
  assert.ok(pays.length > 230 && new Set(pays.map((o) => o.value)).size === pays.length);
  assert.ok(pays.every((o) => o.text && o.text !== o.value), 'chaque pays a un nom');
});

test('montants connus d\'avance : ceux de Stripe font foi, un écart est signalé', async () => {
  const t = await ouvrir({ champsPage: true, offre: HOMEDOC, donnees: session({ plein: 3200, remise: 960 }) });
  assert.match(texte(t, 'ligne-suite'), /22,40 €/);
  assert.match(texte(t, 'ligne-apres'), /32 €/);
  assert.strictEqual(t.rapports.length, 1);
  assert.match(t.rapports[0], /^OrdoPaiement:montants MontantsDifferents/);
  assert.ok(actif(t));
});

test('offre inconnue du script : squelettes, puis les montants de Stripe, sans alerte', async () => {
  const t = await ouvrir({ champsPage: true, stripeLent: 80, attente: 20 });
  assert.ok(vu(t, 'champs-iban'));
  assert.ok(!/\{|[1-9]\d* €/.test(texte(t)), texte(t));
  assert.ok(!actif(t), 'le texte du bouton dépend du montant : il attend la session');
  await pause(120);
  assert.ok(actif(t));
  assert.match(texte(t, 'ligne-suite'), /21 €/);
  assert.deepStrictEqual(t.rapports, []);
});

test('champs de la page : compte, adresse, puis validation, dans cet ordre', async () => {
  const t = await ouvrir({ champsPage: true, offre: HOMEDOC });
  t.session.email = 'membre@example.org';
  remplir(t);
  await cliquer(t);
  const adresse = { line1: '1 rue de la Paix', postal_code: '75002', city: 'Paris', country: 'FR' };
  assert.strictEqual(t.comptes[0].sepa_debit, t.iban, 'le champ de Stripe, jamais un IBAN');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(t.comptes.map((c) => Object.assign({}, c, { sepa_debit: null })))), [{
    type: 'sepa_debit', sepa_debit: null,
    billing_details: { name: 'Camille Test', email: 'membre@example.org', address: adresse }
  }]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(t.adresses)), [{ name: 'Camille Test', address: adresse }]);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(t.optionsConfirm)), { redirect: 'if_required', paymentMethod: 'pm_test' });
  assert.strictEqual(t.departs.length, 1);
  assert.match(t.departs[0], /ordo_checkout=cs_test_a1b2/);
  assert.deepStrictEqual(etapes(t).filter((e, i, l) => l.indexOf(e) === i), ['formulaire_affiche', 'iban_commence', 'iban_complet', 'bouton_clique', 'reussite']);
  // Ni le nom, ni l'adresse dans les mesures ou les rapports.
  const mesures = JSON.stringify(Array.from(t.w.dataLayer)) + t.rapports.join();
  assert.ok(!/Camille|Paix|75002/i.test(mesures), mesures);
});

test('champs vides : un message par champ, le premier est montré, rien ne part', async () => {
  const t = await ouvrir({ champsPage: true });
  await cliquer(t);
  ['iban', 'nom', 'rue', 'cp', 'ville'].forEach((nom) => {
    assert.ok(vu(t, 'vide-' + nom), nom);
    assert.strictEqual(champ(t, nom).getAttribute('aria-invalid'), 'true');
    assert.strictEqual(t.w.document.getElementById(champ(t, nom).getAttribute('aria-describedby')), $(t, 'vide-' + nom));
  });
  assert.ok(!vu(t, 'faux-iban') && !vu(t, 'erreur'));
  assert.strictEqual(t.iban.visees, 1);
  assert.deepStrictEqual([t.comptes.length, t.adresses.length, t.confirmations], [0, 0, 0]);
  assert.ok(actif(t));
  remplir(t);
  assert.ok(!vu(t, 'vide-iban') && !vu(t, 'vide-ville') && !champ(t, 'iban').hasAttribute('aria-invalid'));
});

test('IBAN incomplet ou faux : signalé en quittant le champ, rien ne part', async () => {
  const t = await ouvrir({ champsPage: true });
  t.iban.sur.focus();
  t.iban.sur.blur();
  assert.ok(!vu(t, 'vide-iban') && !vu(t, 'faux-iban'), 'champ quitté vide : rien');
  remplir(t, { iban: 'faux' });
  assert.ok(!vu(t, 'faux-iban'), 'pas pendant la frappe');
  t.iban.sur.blur();
  assert.ok(vu(t, 'faux-iban') && !vu(t, 'vide-iban'));
  await cliquer(t);
  assert.strictEqual(t.comptes.length, 0);
  saisir(t, 'iban', 'bon');
  t.iban.sur.blur();
  assert.ok(!vu(t, 'faux-iban') && !champ(t, 'iban').hasAttribute('aria-invalid'));
});

test('cadre de l\'IBAN : l\'étiquette et les bords mènent au champ de Stripe', async () => {
  const t = await ouvrir({ champsPage: true });
  champ(t, 'iban').click();
  champ(t, 'iban').parentNode.querySelector('label').click();
  assert.strictEqual(t.iban.visees, 2);
  t.iban.sur.focus();
  t.iban.sur.blur();
  saisir(t, 'iban', 'vide');
  await cliquer(t);
  assert.ok(vu(t, 'vide-iban'));
  t.iban.sur.blur();
  assert.ok(vu(t, 'vide-iban'), 'le message reste après avoir quitté le champ');
});

// jsdom ne met rien en page : les mesures du champ « Titulaire » et du cadre IBAN sont données ici.
function mesurer(t, { police, hauteur, largeur }) {
  champ(t, 'nom').style.fontSize = police + 'px';
  Object.defineProperty(champ(t, 'nom'), 'offsetHeight', { configurable: true, value: hauteur });
  Object.defineProperty(champ(t, 'iban'), 'clientWidth', { configurable: true, value: largeur });
  champ(t, 'iban').style.padding = '8px 12px';
}
const ORDI = { police: 14.7, hauteur: 44, largeur: 424 };
const TELEPHONE = { police: 16, hauteur: 48, largeur: 300 };

test('IBAN : même taille de texte et même hauteur que le champ voisin, chiffres espacés normalement', async () => {
  const t = await ouvrir({ champsPage: true, stripeLent: 80, attente: 10 });
  mesurer(t, ORDI);
  await pause(120);
  const { base } = t.iban.options.style;
  assert.strictEqual(base.fontSize, '14.7px');
  assert.strictEqual(base.lineHeight, '28px', 'hauteur du voisin, marges du cadre ôtées');
  assert.strictEqual(base.letterSpacing, '0em');
  assert.strictEqual(base['::placeholder'].letterSpacing, '0em');
});

test('IBAN : chiffres resserrés seulement quand le cadre est étroit', async () => {
  const t = await ouvrir({ champsPage: true, stripeLent: 80, attente: 10 });
  mesurer(t, TELEPHONE);
  await pause(120);
  const { base } = t.iban.options.style;
  assert.strictEqual(base.fontSize, '16px');
  assert.strictEqual(base.letterSpacing, '-0.025em');
  assert.strictEqual(base['::placeholder'].letterSpacing, '-0.05em');
});

test('IBAN : la taille suit la fenêtre, sans rien envoyer quand elle n\'a pas changé', async () => {
  const t = await ouvrir({ champsPage: true, stripeLent: 80, attente: 10 });
  mesurer(t, ORDI);
  await pause(120);
  const redimensionner = async () => { for (let i = 0; i < 3; i += 1) t.w.dispatchEvent(new t.w.Event('resize')); await pause(220); };
  await redimensionner();
  assert.deepStrictEqual(t.iban.styles, [], 'mêmes mesures : rien à changer');
  mesurer(t, TELEPHONE);
  await redimensionner();
  assert.strictEqual(t.iban.styles.length, 1, 'une seule mise à jour par changement');
  assert.strictEqual(t.iban.styles[0].base.fontSize, '16px');
  assert.strictEqual(t.iban.styles[0].base.letterSpacing, '-0.025em');
  assert.deepStrictEqual(t.poses, ['iban pk_test_x'], 'le champ n\'est pas reposé : la saisie est gardée');
  assert.deepStrictEqual(t.erreurs, []);
});

test('texte du mandat SEPA : entier, sous le bouton', async () => {
  const t = await ouvrir({ champsPage: true });
  assert.ok(vu(t, 'mandat'));
  assert.ok($(t, 'btn').compareDocumentPosition($(t, 'mandat')) & t.w.Node.DOCUMENT_POSITION_FOLLOWING);
  assert.match(texte(t, 'mandat'), /^En confirmant votre paiement par prélèvement SEPA, .*délai de 8 semaines.* dans les 2 jours précédant leur réalisation\.$/);
});

test('champ IBAN qui ne se charge pas : page de Stripe à la place', async () => {
  const t = await ouvrir({ champsPage: true, champs: 'loaderror' });
  assert.deepStrictEqual(t.departs, ['https://checkout.stripe.com/c/pay/cs_test_repli']);
  assert.match(t.rapports[0], /^OrdoPaiement:formulaire ElementsLoadError/);
  assert.deepStrictEqual(t.poses, ['iban pk_test_x', 'iban retiré']);
});

test('clé différente de celle du serveur : le champ IBAN est reposé avec la bonne', async () => {
  const t = await ouvrir({ champsPage: true, repond: () => reponse(200, { sessionId: 'cs_test_a1b2', clientSecret: SECRET, publishableKey: 'pk_test_y' }), attente: 60 });
  assert.deepStrictEqual(t.poses, ['iban pk_test_x', 'iban retiré', 'iban pk_test_y']);
  assert.strictEqual(champ(t, 'iban').querySelectorAll('[data-champ="iban"]').length, 1);
  assert.ok(actif(t));
});

test('IBAN refusé par Stripe : message sous le champ ; autre refus : message de Stripe', async () => {
  let t = await ouvrir({ champsPage: true, compte: () => ({ error: { type: 'validation_error', code: 'invalid_iban', message: 'x' } }) });
  remplir(t);
  await cliquer(t);
  assert.ok(vu(t, 'faux-iban') && !vu(t, 'erreur') && actif(t));
  assert.strictEqual(t.adresses.length + t.confirmations, 0);
  t = await ouvrir({ champsPage: true, adresse: () => ({ type: 'error', error: { message: 'Adresse refusée.' } }) });
  remplir(t);
  await cliquer(t);
  assert.match(texte(t, 'erreur'), /Adresse refusée\. Rien n'a été débité\./);
  assert.strictEqual(t.confirmations, 0);
});

test('réseau coupé pendant l\'enregistrement : message clair, « Réessayer » garde la saisie', async () => {
  let panne = true;
  const t = await ouvrir({ champsPage: true, compte: () => (panne ? { error: { type: 'api_connection_error', message: 'x' } } : { paymentMethod: { id: 'pm_2' } }) });
  remplir(t);
  await cliquer(t);
  assert.ok(vu(t, 'erreur-reseau') && !vu(t, 'erreur-refus'));
  assert.strictEqual(texte(t, 'btn'), 'Réessayer');
  assert.strictEqual(champ(t, 'rue').value, '1 rue de la Paix');
  panne = false;
  await cliquer(t);
  assert.strictEqual(t.optionsConfirm.paymentMethod, 'pm_2');
  assert.strictEqual(t.departs.length, 1);
});

test('montant changé par l\'adresse : relu par le membre avant de valider', async () => {
  const t = await ouvrir({ champsPage: true, offre: HOMEDOC, adresse: (x) => { x.session = session({ plein: 3600, remise: 1080 }); return { type: 'success' }; } });
  remplir(t);
  await cliquer(t);
  assert.strictEqual(t.confirmations, 0);
  assert.match(texte(t, 'erreur'), /Le montant a changé avec votre adresse\./);
  assert.match(texte(t, 'ligne-suite'), /25,20 €/);
  assert.ok(actif(t));
  await cliquer(t);
  assert.strictEqual(t.confirmations, 1);
});

test('Entrée valide, le formulaire Webflow ne s\'envoie pas, la frappe ne sort pas des champs', async () => {
  const t = await ouvrir({ champsPage: true });
  const recus = [];
  ['input', 'change', 'keydown', 'paste', 'submit'].forEach((type) => t.w.document.addEventListener(type, () => recus.push(type)));
  remplir(t);
  champ(t, 'ville').dispatchEvent(new t.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  await pause();
  assert.strictEqual(t.confirmations, 1);
  const envoi = new t.w.Event('submit', { bubbles: true, cancelable: true });
  t.w.document.getElementById('paie-form-iban').dispatchEvent(envoi);
  assert.ok(envoi.defaultPrevented);
  assert.strictEqual(t.confirmations, 1);
  assert.deepStrictEqual(recus, []);
  assert.strictEqual(t.w.document.querySelectorAll('[data-paie^="champ-"][name], [data-paie^="champ-"][data-name]').length, 0);
});

test('clics répétés : un seul compte, une seule validation', async () => {
  const t = await ouvrir({ champsPage: true });
  remplir(t);
  $(t, 'btn').click(); $(t, 'btn').click(); $(t, 'btn').click();
  await pause();
  assert.deepStrictEqual([t.comptes.length, t.confirmations, t.departs.length], [1, 1, 1]);
});

test('carte, ou page de Stripe à la place : nos champs restent cachés, ou sont vidés', async () => {
  let t = await ouvrir({ champsPage: true, offre: Object.assign({}, OFFRE, { mode: 'carte', paymentMethods: ['card'] }) });
  assert.ok(!vu(t, 'champs-iban') && !vu(t, 'champs-adresse') && !vu(t, 'mandat'));
  assert.deepStrictEqual(t.poses.map((p) => p.split(' ')[0]).sort(), ['adresse', 'paiement']);
  t = await ouvrir({ champsPage: true, stripeLent: 60, stripeJs: 'bloqué', attente: 20 });
  remplir(t, { iban: undefined });
  await pause(100);
  assert.deepStrictEqual(t.departs, ['https://checkout.stripe.com/c/pay/cs_test_repli']);
  assert.ok(!vu(t, 'champs-iban') && !vu(t, 'mandat') && vu(t, 'attente-repli'));
  assert.strictEqual(champ(t, 'nom').value + champ(t, 'rue').value, '');
});

// --- Adresse sur une ligne ---

const IGN = (name, postcode, city, autres = {}) => Object.assign({ name, postcode, city, citycode: postcode, type: 'housenumber', score: 0.9 }, autres);
const PAIX = IGN('12 Rue de la Paix', '75002', 'Paris', { citycode: '75102' });
const PAIX_NICE = IGN('12 Rue de la Paix', '06000', 'Nice', { citycode: '06088', score: 0.6 });
const ligne = (o = {}) => ouvrir(Object.assign({ champsPage: true, uneLigne: true, adresses: () => [PAIX, PAIX_NICE] }, o));
const TROUVE = 230;
async function taper(t, valeur, attente = TROUVE) {
  champ(t, 'rue').focus();
  saisir(t, 'rue', valeur);
  await pause(attente);
}
const touche = (t, key) => { const e = new t.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }); champ(t, 'rue').dispatchEvent(e); return e.defaultPrevented; };
const lignes = (t) => Array.from($(t, 'suggestions').children);
const reste = (t) => { remplir(t, { rue: undefined, cp: undefined, ville: undefined }); };
const envoyee = (t) => Object.assign({}, t.adresses[0].address);

test('adresse : un seul champ, une suggestion touchée suffit pour payer', async () => {
  const t = await ligne();
  assert.ok(vu(t, 'champ-rue') && vu(t, 'adresse-main') && !vu(t, 'champ-cp') && !vu(t, 'champ-ville') && !vu(t, 'champ-pays') && !vu(t, 'suggestions'));
  await taper(t, '12 r', 230);
  assert.deepStrictEqual(t.recherches, [], 'trop court pour chercher');
  saisir(t, 'rue', '12 rue de');
  await pause(60);
  await taper(t, '12 rue de la p');
  assert.deepStrictEqual(t.recherches, ['12 rue de la p'], 'une seule demande par pause de frappe');
  assert.ok(vu(t, 'suggestions'));
  assert.deepStrictEqual(lignes(t).map((l) => normal(l.textContent)), ['12 Rue de la Paix75002 Paris', '12 Rue de la Paix06000 Nice']);
  assert.deepStrictEqual([champ(t, 'rue').getAttribute('role'), champ(t, 'rue').getAttribute('aria-expanded')], ['combobox', 'true']);
  lignes(t)[0].click();
  assert.strictEqual(champ(t, 'rue').value, '12 Rue de la Paix, 75002 Paris');
  assert.ok(!vu(t, 'suggestions') && !vu(t, 'champ-cp'));
  reste(t);
  await cliquer(t);
  assert.deepStrictEqual(envoyee(t), { line1: '12 Rue de la Paix', postal_code: '75002', city: 'Paris', country: 'FR' });
  assert.deepStrictEqual([t.confirmations, t.departs.length], [1, 1]);
  assert.deepStrictEqual(etapes(t).filter((e) => e.startsWith('adresse')), ['adresse_choisie']);
});

test('adresse : au clavier, Entrée choisit et ne paie pas ; Échap ferme', async () => {
  const t = await ligne();
  reste(t);
  champ(t, 'rue').focus();
  saisir(t, 'rue', '12 rue de la paix');
  assert.ok(touche(t, 'Enter'), 'Entrée pendant la recherche');
  await pause(TROUVE);
  assert.ok(touche(t, 'ArrowDown') && touche(t, 'ArrowDown'));
  assert.strictEqual(champ(t, 'rue').getAttribute('aria-activedescendant'), lignes(t)[1].id);
  assert.deepStrictEqual(lignes(t).map((l) => l.getAttribute('aria-selected')), ['false', 'true']);
  assert.ok(touche(t, 'Escape') && !vu(t, 'suggestions'));
  await taper(t, '12 rue de la pai');
  touche(t, 'ArrowUp');
  touche(t, 'Enter');
  await pause();
  assert.strictEqual(champ(t, 'rue').value, '12 Rue de la Paix, 06000 Nice');
  assert.strictEqual(t.confirmations, 0);
  touche(t, 'Enter');
  await pause();
  assert.strictEqual(t.confirmations, 1);
});

test('adresse : complément ajouté, numéro absent de la base, outre-mer', async () => {
  let t = await ligne();
  await taper(t, '12 rue de la paix');
  lignes(t)[0].click();
  saisir(t, 'rue', '12 Rue de la Paix bât. B, 75002 Paris');
  reste(t);
  await cliquer(t);
  assert.strictEqual(t.adresses[0].address.line1, '12 Rue de la Paix bât. B');
  assert.strictEqual(t.adresses[0].address.city, 'Paris');
  const cas = [
    ['14 bis rue neuve', IGN('Rue Neuve', '97400', 'Saint-Denis', { citycode: '97411', type: 'street' }), '14 bis Rue Neuve', 'RE'],
    ['14 bis rue neuve', IGN('14 Rue Neuve', '98800', 'Nouméa', { citycode: '98818' }), '14 bis Rue Neuve', 'NC'],
    ['14bis rue neuve', IGN('14 bis Rue Neuve', '69001', 'Lyon'), '14 bis Rue Neuve', 'FR'],
    ['8 mai 1945 rue', IGN('Rue du 8 Mai 1945', '69001', 'Lyon', { type: 'street' }), '8 Rue du 8 Mai 1945', 'FR'],
    ['rue du 8 mai', IGN('Rue du 8 Mai 1945', '69001', 'Lyon', { type: 'street' }), 'Rue du 8 Mai 1945', 'FR']
  ];
  for (const [saisie, trouve, line1, country] of cas) {
    t = await ligne({ adresses: () => [trouve] });
    await taper(t, saisie);
    lignes(t)[0].click();
    reste(t);
    await cliquer(t);
    assert.deepStrictEqual([t.adresses[0].address.line1, t.adresses[0].address.country], [line1, country]);
  }
});

test('adresse : tapée en entier sans rien choisir, elle passe si le service la confirme', async () => {
  for (const saisie of ['12 rue de la paix 75002 paris', '12, rue de la Paix, Paris', '12 rue de la paix escalier C, 75002 PARIS']) {
    const t = await ligne();
    await taper(t, saisie);
    reste(t);
    champ(t, 'nom').focus();
    await cliquer(t);
    assert.deepStrictEqual([t.confirmations, t.adresses[0].address.postal_code, vu(t, 'champ-cp')], [1, '75002', false], saisie);
  }
});

test('adresse : inconnue du service, les champs s\'ouvrent déjà remplis et le membre relit', async () => {
  let t = await ligne({ adresses: () => [] });
  await taper(t, 'Rue Neuve 5, 10115 Berlin');
  reste(t);
  await cliquer(t);
  assert.strictEqual(t.confirmations, 0);
  assert.deepStrictEqual(['rue', 'cp', 'ville'].map((n) => champ(t, n).value), ['Rue Neuve 5', '10115', 'Berlin']);
  assert.ok(vu(t, 'champ-pays') && vu(t, 'faux-rue') && !vu(t, 'adresse-main') && actif(t));
  assert.strictEqual(champ(t, 'rue').getAttribute('role'), null);
  saisir(t, 'pays', 'DE');
  await cliquer(t);
  assert.deepStrictEqual(envoyee(t), { line1: 'Rue Neuve 5', postal_code: '10115', city: 'Berlin', country: 'DE' });
  t = await ligne({ adresses: () => [] });
  await taper(t, 'Le grand chemin');
  reste(t);
  await cliquer(t);
  assert.ok(vu(t, 'vide-cp') && vu(t, 'vide-ville') && !vu(t, 'faux-rue'));
  t = await ligne();
  reste(t);
  await cliquer(t);
  assert.ok(vu(t, 'vide-rue') && !vu(t, 'champ-cp'), 'champ vide : un seul champ à remplir');
});

test('adresse : lien « à la main », et remplissage par le navigateur', async () => {
  let t = await ligne();
  assert.strictEqual(champ(t, 'rue').placeholder, 'Commencez à taper votre adresse');
  await cliquer(t, 'adresse-main');
  assert.ok(vu(t, 'champ-cp') && vu(t, 'champ-pays') && !vu(t, 'adresse-main'));
  assert.strictEqual(champ(t, 'rue').placeholder, '');
  await taper(t, '12 rue de la paix');
  assert.deepStrictEqual(t.recherches, []);
  t = await ligne();
  saisir(t, 'rue', '3 impasse des Lilas');
  saisir(t, 'cp', '31000');
  saisir(t, 'ville', 'Toulouse');
  reste(t);
  await cliquer(t);
  assert.deepStrictEqual(envoyee(t), { line1: '3 impasse des Lilas', postal_code: '31000', city: 'Toulouse', country: 'FR' });
  assert.deepStrictEqual(etapes(t).filter((e) => e.startsWith('adresse')), ['adresse_main']);
});

test('adresse : service en panne, un nouvel essai puis les champs habituels, une seule alerte sans l\'adresse', async () => {
  let t = await ligne({ adresses: (q, x) => (x.recherches.length < 2 ? 504 : [PAIX]) });
  await taper(t, '12 rue de la paix');
  assert.deepStrictEqual([t.recherches.length, lignes(t).length, t.rapports.length], [2, 1, 0]);
  t = await ligne({ adresses: () => 503 });
  await taper(t, '12 rue de la paix');
  assert.ok(vu(t, 'champ-cp') && vu(t, 'champ-ville'));
  assert.strictEqual(champ(t, 'rue').value, '12 rue de la paix');
  assert.deepStrictEqual(t.rapports.length, 1);
  assert.ok(!/paix/i.test(t.rapports.join()), t.rapports.join());
  t = await ligne({ adresses: () => 400 });
  await taper(t, '?? rue');
  assert.ok(!vu(t, 'champ-cp') && !vu(t, 'suggestions') && !t.rapports.length);
});

test('adresse : une réponse en retard ne remplace pas la suivante, le bruit est écarté', async () => {
  const t = await ligne({ adresses: (q) => (q === '12 rue de' ? pause(300).then(() => [PAIX_NICE]) : [PAIX, IGN('Paris', '75001', 'Paris', { type: 'municipality' }), IGN('Rue X', '1', 'Y', { score: 0.3 }), PAIX]) });
  await taper(t, '12 rue de');
  await taper(t, '12 rue de la paix', 400);
  assert.deepStrictEqual(lignes(t).map((l) => normal(l.textContent)), ['12 Rue de la Paix75002 Paris']);
});

test('adresse : le texte tapé ne passe pas par le suivi des erreurs', async () => {
  const t = await ligne();
  const origine = t.w.fetch;
  const vues = [];
  t.w.fetch = Object.assign((url, o) => { vues.push(url); return origine(url, o); }, { __sentry_original__: origine });
  await taper(t, '12 rue de la paix');
  assert.deepStrictEqual([t.recherches.length, vues.length], [1, 0]);
});

const CONNUE = { line1: '3 rue des Lilas', line2: 'Bâtiment C', postal_code: '31000', city: 'Toulouse', country: 'FR' };

test('adresse connue : proposée, gardée entière, jamais à la place d\'une saisie', async () => {
  let t = await ligne({ connue: CONNUE });
  assert.strictEqual(champ(t, 'rue').value, '3 rue des Lilas, 31000 Toulouse');
  reste(t);
  await cliquer(t);
  assert.deepStrictEqual(envoyee(t), CONNUE);
  assert.deepStrictEqual([etapes(t).filter((e) => e.startsWith('adresse')), t.recherches], [['adresse_connue'], []]);

  // À l'étranger : les champs, avec le pays.
  t = await ligne({ connue: Object.assign({}, CONNUE, { country: 'BE', postal_code: '1000', city: 'Bruxelles' }) });
  assert.deepStrictEqual(['rue', 'cp', 'ville', 'pays'].map((n) => champ(t, n).value), ['3 rue des Lilas', '1000', 'Bruxelles', 'BE']);
  assert.ok(vu(t, 'champ-pays'));
  reste(t);
  await cliquer(t);
  assert.strictEqual(t.adresses[0].address.line2, 'Bâtiment C');

  // Le membre écrit déjà, ou est dans le champ, quand la réponse arrive.
  const lent = { connue: CONNUE, attente: 5, repond: () => pause(60).then(() => INTEGREE(CONNUE)) };
  t = await ligne(lent);
  saisir(t, 'rue', '1 rue');
  await pause(90);
  assert.strictEqual(champ(t, 'rue').value, '1 rue');
  t = await ligne(lent);
  champ(t, 'rue').focus();
  await pause(90);
  assert.strictEqual(champ(t, 'rue').value, '');
  champ(t, 'nom').focus();
  await pause();
  assert.strictEqual(champ(t, 'rue').value, '3 rue des Lilas, 31000 Toulouse');
});

test('adresse connue, composant d\'avant : les champs habituels sont remplis', async () => {
  const t = await ouvrir({ champsPage: true, connue: CONNUE });
  assert.deepStrictEqual(['rue', 'cp', 'ville', 'pays'].map((n) => champ(t, n).value), ['3 rue des Lilas', '31000', 'Toulouse', 'FR']);
  reste(t);
  await cliquer(t);
  assert.deepStrictEqual(envoyee(t), CONNUE);
  const v = await ouvrir({ champsPage: true });
  assert.deepStrictEqual(['rue', 'cp', 'ville'].map((n) => champ(v, n).value), ['', '', '']);
});

test('un seul formulaire à l\'écran, celui de l\'offre, avant et après la session', async () => {
  const blocs = (t) => ['champs-iban', 'champs-adresse', 'mandat'].map((n) => vu(t, n))
    .concat(['paie-element-paiement', 'paie-element-adresse'].map((id) => !t.w.document.getElementById(id).closest('[hidden]')));
  const NOTRES = [true, true, true, false, false];
  const STRIPE = [false, false, false, true, true];
  const lente = () => pause(120).then(INTEGREE);
  for (const [options, attendu] of [[{}, NOTRES], [{ offre: { ...OFFRE, mode: 'carte', paymentMethods: ['card'] } }, STRIPE]]) {
    const t = await ouvrir({ champsPage: true, uneLigne: true, repond: lente, ...options });
    assert.deepStrictEqual(blocs(t), attendu, 'avant la session');
    assert.ok($(t, 'ecran').hasAttribute('data-paie-script'));
    await pause(140);
    assert.deepStrictEqual(blocs(t), attendu, 'après la session');
    assert.deepStrictEqual(t.erreurs, []);
  }
});

test('adresse : une seule ligne avec la recherche, tous les champs sans elle', async () => {
  const lignes = (t) => ['bloc-ville', 'bloc-pays', 'adresse-main'].map((n) => vu(t, n));
  assert.deepStrictEqual(lignes(await ouvrir({ champsPage: true, uneLigne: true })), [false, false, true]);
  assert.deepStrictEqual(lignes(await ouvrir({ champsPage: true })), [true, true, false]);
});

test('barres d\'attente : assez foncées pour se voir sur du blanc', async () => {
  const t = await ouvrir({ champsPage: true, uneLigne: true, stripeLent: 120, repond: () => pause(120).then(INTEGREE) });
  const barres = Array.from(t.w.document.querySelectorAll('[data-paie-squelette]'));
  assert.ok(barres.length > 1);
  assert.ok(barres.every((el) => /background-color:\s*var\(--base-200\)/.test(el.getAttribute('style'))));
  await pause(140);
  assert.strictEqual(t.w.document.querySelectorAll('[data-paie-squelette]').length, 0);
});

test('signaux : arrivé au bout, l\'écran le dit à la garde ; affiché, cliqué, réussi, une fois chacun', async () => {
  const t = await ouvrir();
  assert.strictEqual($(t, 'ecran').getAttribute('data-paie-script'), 'pret');
  await cliquer(t);
  assert.deepStrictEqual(signaux(t), ['affiche', 'clic', 'reussite']);
  t.balises.forEach((b) => {
    assert.deepStrictEqual(Object.keys(b.ctx).filter((k) => !['page', 'affichage', 'etape', 'cause', 'offre'].includes(k)), []);
    assert.strictEqual(b.ctx.affichage, t.balises[0].ctx.affichage);
    assert.ok(!/mem_|cus_|cs_|price_|@/.test(JSON.stringify(b)));
  });
});

test('signaux : refus de Stripe signalé avec son code seul ; réseau coupé, compté sans alerte', async () => {
  let t = await ouvrir({ confirmation: () => ({ type: 'error', error: { code: 'payment_failed', message: 'Votre banque a refusé pour Jeanne Martin.' } }) });
  await cliquer(t);
  assert.deepStrictEqual(signaux(t), ['affiche', 'clic', 'refus:refus']);
  assert.deepStrictEqual(t.rapports, ['OrdoPaiement:refus RefusStripe payment_failed']);
  t = await ouvrir({ confirmation: () => ({ type: 'error', error: { message: 'Failed to fetch', type: 'api_connection_error' } }) });
  Object.defineProperty(t.w.navigator, 'onLine', { value: false });
  await cliquer(t);
  assert.ok(!t.rapports.some((l) => /RefusStripe/.test(l)));
});

test('signaux : les renvois muets disent pourquoi', async () => {
  let t = await ouvrir({ offre: null });
  assert.deepStrictEqual(signaux(t), ['renvoi:offre']);
  assert.deepStrictEqual(t.rapports, []);
  t = await ouvrir({ client: null });
  assert.deepStrictEqual(signaux(t), ['renvoi:client']);
  assert.deepStrictEqual(t.departs, [OFFRE.page]);
  assert.match(t.rapports.join(), /OrdoPaiement:client ClientStripeAbsent/);
  t = await ouvrir({ repond: () => reponse(409, {}) });
  assert.deepStrictEqual(signaux(t), ['renvoi:abonne']);
  assert.deepStrictEqual(t.rapports, []);
});

test('signaux : repli réussi, puis repli en panne (le membre est bloqué)', async () => {
  let t = await ouvrir({ stripeJs: 'bloqué' });
  assert.deepStrictEqual(signaux(t), ['repli:stripe-js']);
  t = await ouvrir({ repond: () => reponse(500, {}), attente: 200 });
  assert.deepStrictEqual(signaux(t), ['repli:session', 'echec:session']);
});

test('module d\'alerte bloqué : la cause part quand même, sauf pour les suggestions d\'adresse', async () => {
  const u = await ouvrir({ confirmation: () => { throw new Error('coupé'); } });
  delete u.w.OrdoErrorReporter;
  await cliquer(u);
  assert.ok(signaux(u).includes('panne:validation'), signaux(u).join());
});

test('Stripe ne répond jamais : passé le délai, page de Stripe', async () => {
  const t = await ouvrir({ loadActions: new Promise(() => {}), delai: 60, attente: 250 });
  assert.deepStrictEqual(t.departs, ['https://checkout.stripe.com/c/pay/cs_test_repli']);
  assert.match(t.rapports.join(), /ElementsTimeout loadActions/);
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
