#!/usr/bin/env node
/**
 * Page d'offre d'annulation : quand `_ms-mem` ne montre aucun abonnement payant à juger (absent,
 * illisible, incomplet), offre-annulation/loader.js relit le membre auprès de Memberstack avant
 * d'afficher la pause. Sans cela, un interne dont le navigateur n'avait pas encore ces données voyait
 * la pause et recevait un 409 `abonnement_absent` (Sentry ORDOTYPE-FRONTEND-1NW). Le cas où les
 * données suffisent est couvert par test/offre-annulation-pause-masquee.js.
 *
 * Ce qui doit tenir :
 *   - interne payant, mémoire absente ou incomplète : place gardée (`visibility`), puis bloc retiré ;
 *   - praticien MG connu par la mémoire : bloc affiché tout de suite, Memberstack jamais appelé ; interne
 *     connu par la mémoire : bloc retiré tout de suite, Memberstack jamais appelé ;
 *   - praticien MG relu en direct, membre absent, erreur, SDK absent, aucune réponse en 3 s : affiché ;
 *   - une fois le bloc affiché, une réponse tardive ne le retire jamais ;
 *   - l'intro reste juste, que current-offer.js soit passé avant ou après la relecture ;
 *   - gabarit où la pause partage son bloc avec la résiliation : seul son formulaire attend ;
 *   - le 409 dit à Sentry pourquoi la pause était affichée, sans identifiant de membre ni d'abonnement.
 *
 * Usage : node test/offre-annulation-pause-relecture.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const lire = (f) => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const LOADER = lire('offre-annulation/loader.js');
const PAUSE_FORM = lire('offre-annulation/pause-form.js');
const OFFRE_EN_COURS = lire('offre-annulation/current-offer.js');
const CARTE = lire('test/fixtures/offre-annulation-carte.html');

const INTERNE = 'pln_compte-interne-sy4j0oft';
const MG = PAUSE_FORM.match(/var MG_PLAN_IDS = \[\s*'(pln_[^']+)'/)[1];
const ATTENTE = 3000;
const INTRO_PAGE = 'Avant de confirmer la résiliation, voici deux autres possibilités.';
const INTRO_PAGE_SANS = 'Avant de confirmer la résiliation, voici une autre possibilité.';
const constante = (nom) => OFFRE_EN_COURS.match(new RegExp('var ' + nom + " = '([^']+)'"))[1];
const INTRO_OFFRE = constante('INTRO');
const INTRO_OFFRE_SANS = constante('INTRO_SANS_PAUSE');

const ABO = 'sub_fictif';
const MEMBRE = 'mem_fictif';
const plan = (planId, status = 'ACTIVE', payant = true) =>
  ({ planId, status, payment: payant ? { stripeSubscriptionId: ABO, stripeCustomerId: 'cus_fictif' } : null });
const membre = (...plans) => ({ id: MEMBRE, auth: { email: 'fictif@example.fr' }, planConnections: plans });
const souffler = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

// sdk : fonction jouée par getCurrentMember ; absente = Memberstack pas encore là (à poser ensuite).
function page({ memoire, sdk, html = CARTE } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body>' + html + '</body></html>',
    { url: 'https://www.ordotype.fr/membership/offre-annulation', runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  const w = dom.window;
  const d = w.document;
  if (memoire !== undefined) w.localStorage.setItem('_ms-mem', typeof memoire === 'string' ? memoire : JSON.stringify(memoire));
  w.console.log = w.console.error = w.console.warn = () => {};
  const rapports = [];
  w.OrdoErrorReporter = { report: (ctx, err) => rapports.push(err) };

  // Horloge à la main : les minuteries du chargeur ne partent que par avancer().
  let heure = 0;
  let minuteries = [];
  w.setTimeout = (fn, ms) => { minuteries.push({ fn, a: heure + (ms || 0) }); return minuteries.length; };
  async function avancer(ms) {
    const fin = heure + ms;
    for (;;) {
      await souffler();
      const due = minuteries.filter((m) => m.a <= fin).sort((x, y) => x.a - y.a)[0];
      if (!due) break;
      minuteries = minuteries.filter((m) => m !== due);
      heure = due.a;
      due.fn();
    }
    heure = fin;
    await souffler();
  }

  const appels = [];
  const poser = (fn) => { w.$memberstackDom = { getCurrentMember: (o) => { appels.push(o); return fn(); } }; };
  if (sdk) poser(sdk);
  w.eval(LOADER);
  const bloc = (id) => d.getElementById(id).closest('.inscr-p_actions, .text-align-center');
  const introEl = d.querySelector('.inscr-p_head .inscr-p_note:not([id])');
  return { w, d, rapports, appels, poser, avancer, bloc, introEl, intro: () => introEl.textContent.trim() };
}

const pause = (p) => p.bloc('pause-form');
function enAttente(p) {
  assert.strictEqual(pause(p).style.visibility, 'hidden', 'bloc invisible pendant la relecture');
  assert.notStrictEqual(pause(p).style.display, 'none', 'sa place est gardée');
}
function affichee(p) {
  assert.notStrictEqual(pause(p).style.display, 'none', 'bloc affiché');
  assert.strictEqual(pause(p).style.visibility, '', 'bloc visible');
  assert.strictEqual(p.d.querySelector('[data-ordo-pause]'), null, 'aucun marqueur');
  assert.strictEqual(p.intro(), INTRO_PAGE, 'intro inchangée');
  assert.strictEqual(p.w.OrdoPauseDecision.shown, true);
  assert.ok(p.w.OrdoPauseDecision.reason, 'la raison de l’affichage est gardée');
}
function retiree(p, intro = INTRO_PAGE_SANS) {
  assert.strictEqual(pause(p).style.display, 'none', 'bloc retiré');
  assert.strictEqual(pause(p).getAttribute('data-ordo-pause'), 'masquee');
  assert.strictEqual(p.intro(), intro, 'intro sans la pause');
  assert.strictEqual(p.w.OrdoPauseDecision.shown, false);
  ['redeem-form', 'cancel-form'].forEach((id) => {
    assert.notStrictEqual(p.bloc(id).style.display, 'none', id + ' reste');
  });
  assert.deepStrictEqual(p.rapports, [], 'aucun rapport Sentry');
}

const cas = [];
const verifier = (nom, fn) => cas.push([nom, fn]);

[
  ['absente', undefined],
  ['illisible', '{"planConn'],
  ['sans liste de plans', { id: MEMBRE }],
  ['avec une liste vide', membre()],
  ['avec le seul plan gratuit', membre(plan(INTERNE, 'ACTIVE', false))]
].forEach(([nom, memoire]) => {
  verifier('interne payant, mémoire ' + nom + ' : place gardée, puis bloc retiré', async () => {
    const p = page({ memoire, sdk: async () => ({ data: membre(plan(INTERNE)) }) });
    enAttente(p);
    await p.avancer(0);
    retiree(p);
    assert.strictEqual(JSON.stringify(p.appels), '[{"useCache":false}]', 'un seul appel, en direct');
    await p.avancer(ATTENTE * 2);
    retiree(p);
  });
});

verifier('praticien MG connu par la mémoire : affiché tout de suite, aucun appel', async () => {
  for (const statut of ['ACTIVE', 'TRIALING', 'PAST_DUE']) {
    const p = page({ memoire: membre(plan(MG, statut)), sdk: async () => ({ data: membre(plan(INTERNE)) }) });
    affichee(p);
    await p.avancer(ATTENTE * 2);
    affichee(p);
    assert.strictEqual(p.appels.length, 0, statut);
  }
});

verifier('interne connu par la mémoire : retiré tout de suite, aucun appel', async () => {
  const p = page({ memoire: membre(plan(INTERNE)), sdk: async () => ({ data: membre(plan(MG)) }) });
  retiree(p);
  await p.avancer(ATTENTE * 2);
  retiree(p);
  assert.strictEqual(p.appels.length, 0);
});

[
  ['praticien MG', async () => ({ data: membre(plan(MG)) })],
  ['interne qui a aussi la MG', async () => ({ data: membre(plan(INTERNE), plan(MG)) })],
  ['plan inconnu', async () => ({ data: membre(plan('pln_inconnu')) })],
  ['membre non connecté', async () => ({ data: null })],
  ['réponse inattendue', async () => undefined],
  ['promesse rejetée', async () => { throw new Error('réseau'); }],
  ['exception immédiate', () => { throw new Error('SDK'); }]
].forEach(([nom, sdk]) => {
  verifier('relecture, ' + nom + ' : affiché dès la réponse', async () => {
    const p = page({ sdk });
    enAttente(p);
    await p.avancer(0);
    affichee(p);
    assert.deepStrictEqual(p.rapports, []);
  });
});

verifier('Memberstack arrive après le chargeur : la relecture l’attend', async () => {
  const p = page();
  await p.avancer(450);
  enAttente(p);
  p.poser(async () => ({ data: membre(plan(INTERNE)) }));
  await p.avancer(100);
  retiree(p);
  assert.strictEqual(p.appels.length, 1);
});

verifier('Memberstack jamais là : affiché au bout de 3 s, plus aucune attente ensuite', async () => {
  const p = page();
  await p.avancer(ATTENTE - 1);
  enAttente(p);
  await p.avancer(1);
  affichee(p);
  p.poser(async () => ({ data: membre(plan(INTERNE)) }));
  await p.avancer(60000);
  affichee(p);
});

verifier('réponse après 3 s : le bloc affiché reste, la réponse est seulement notée', async () => {
  let repondre;
  const p = page({ sdk: () => new Promise((r) => { repondre = r; }) });
  await p.avancer(ATTENTE - 1);
  enAttente(p);
  await p.avancer(1);
  affichee(p);
  repondre({ data: membre(plan(INTERNE)) });
  await p.avancer(0);
  affichee(p);
  assert.strictEqual(p.w.OrdoPauseDecision.live, 'late: ' + INTERNE + ' ACTIVE stripe');
});

verifier('current-offer.js passé avant la fin de la relecture : son intro perd la pause', async () => {
  const p = page({ sdk: async () => ({ data: membre(plan(INTERNE)) }) });
  p.introEl.textContent = INTRO_OFFRE;
  await p.avancer(0);
  retiree(p, INTRO_OFFRE_SANS);
});

verifier('pause dans le bloc de la résiliation : seul son formulaire attend, puis il est retiré', async () => {
  const html = '<div class="inscr-p_head"><div class="inscr-p_note">' + INTRO_PAGE + '</div></div>' +
    '<div class="inscr-p_actions"><form id="redeem-form"></form></div>' +
    '<div class="inscr-p_actions"><form id="pause-form"></form>' +
    '<div id="waiting-message-pause"></div><div id="success-message-pause"></div><div id="error-message-pause"></div>' +
    '<form id="cancel-form"></form></div>';
  const p = page({ html, sdk: async () => ({ data: membre(plan(INTERNE)) }) });
  const form = p.d.getElementById('pause-form');
  const commun = form.parentElement;
  assert.strictEqual(form.style.visibility, 'hidden');
  assert.strictEqual(commun.style.visibility, '', 'bloc commun visible');
  await p.avancer(0);
  assert.strictEqual(form.style.display, 'none');
  assert.notStrictEqual(commun.style.display, 'none', 'bloc commun gardé');
  assert.strictEqual(p.intro(), INTRO_PAGE_SANS);
});

// Le 409 de bout en bout : la décision du vrai chargeur, jointe au rapport du vrai pause-form.js.
async function rapport409(p, sansDecision) {
  const w = p.w;
  if (sansDecision) delete w.OrdoPauseDecision;
  p.d.getElementById('pause-form').setAttribute('data-ordo-action', 'pause');
  w.$memberstackDom = {
    getCurrentMember: async () => ({ data: membre(plan(INTERNE)) }),
    getMemberCookie: () => 'jeton-fictif'
  };
  w.clearTimeout = () => {};
  w.fetch = async () => ({ ok: false, status: 409, text: async () => '{"error":"abonnement_absent"}', json: async () => ({ error: 'abonnement_absent' }) });
  w.Webflow = [];
  w.eval(PAUSE_FORM);
  w.Webflow.forEach((fn) => fn());
  p.d.getElementById('pause-form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await new Promise((r) => setTimeout(r, 30));
  assert.deepStrictEqual(p.rapports.map((e) => e.name), ['PauseFormNotEligible']);
  return p.rapports[0].message;
}

verifier('409 : le rapport dit pourquoi la pause était affichée, sans aucun identifiant', async () => {
  const p = page({ memoire: membre(plan(INTERNE, 'CANCELED')), sdk: async () => { throw new Error(MEMBRE); } });
  await p.avancer(0);
  affichee(p);
  const message = await rapport409(p);
  assert.ok(message.endsWith('409: {"error":"abonnement_absent"} | shown: live read failed | memory: ' +
    INTERNE + ' CANCELED stripe | live: error Error'), message);
  assert.ok(!/mem_|sub_|cus_|@/.test(message), message);
});

verifier('409 avec un vieux chargeur en cache : le rapport le dit', async () => {
  const message = await rapport409(page({ memoire: membre(plan(MG)) }), true);
  assert.ok(message.endsWith('| loader gave no reason'), message);
});

verifier('décision : ni identifiant ni adresse, et une longueur bornée', async () => {
  const beaucoup = Array.from({ length: 12 }, (_, i) => plan('pln_fictif-' + i));
  const p = page({ memoire: membre(...beaucoup) });
  const texte = JSON.stringify(p.w.OrdoPauseDecision);
  assert.ok(!/mem_|sub_|cus_|@/.test(texte), texte);
  assert.ok(/, \+6"/.test(texte), texte);
});

(async () => {
  let echecs = 0;
  for (const [nom, fn] of cas) {
    try {
      await fn();
      console.log('ok  ' + nom);
    } catch (e) {
      echecs++;
      console.error('ÉCHEC  ' + nom + '\n       ' + String(e.message).split('\n').join('\n       '));
    }
  }
  console.log('\n' + (cas.length - echecs) + ' vérifications passent' + (echecs ? ', ' + echecs + ' échouent' : ''));
  process.exit(echecs ? 1 : 0);
})();
