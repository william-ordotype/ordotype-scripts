#!/usr/bin/env node
/**
 * Page d'offre d'annulation : le bloc « Mettre en pause » est retiré par offre-annulation/loader.js
 * quand la pause ne peut pas s'appliquer, c'est-à-dire quand le membre a au moins un abonnement payant
 * actif et que TOUS ses abonnements payants non résiliés sont des plans connus hors Médecine générale
 * (internes, modules). Le serveur (member-forms, action `pause`) n'accepte la pause que sur un
 * abonnement MG : un interne recevait un 409 `abonnement_absent` (Sentry ORDOTYPE-FRONTEND-1NW).
 *
 * Ce qui doit tenir :
 *   - interne seul, interne + module Rhumatologie, module seul : bloc et séparateur qui le précède
 *     masqués, intro au singulier, l'offre et la résiliation intactes, un log, aucun rapport Sentry ;
 *   - praticien MG (chaque plan de MG_PLAN_IDS de pause-form.js), interne + plan inconnu, interne + MG,
 *     interne + MG impayé (non résilié), plan interne résilié seul, interne gratuit seul, données
 *     absentes ou illisibles : rien ne bouge ;
 *   - offre praticien Belgique ou Profession paramédicale seule : pause masquée (le serveur et les
 *     scénarios Make ne traitent que le produit MG France) ; l'une d'elles + MG France : rien ne bouge ;
 *   - la liste du chargeur suit shared/memberstack-utils.js (internes + modules payants + AIMGL), plus
 *     les seules offres de HORS_MG_FRANCE, et ne contient aucun autre plan MG ;
 *   - gabarit où la pause partage son bloc avec un autre formulaire : seuls le formulaire de la pause
 *     et ses messages sont masqués.
 *
 * La carte est celle de la page en ligne (test/fixtures/offre-annulation-carte.html).
 *
 * Usage : node test/offre-annulation-pause-masquee.js
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const LOADER = fs.readFileSync(path.join(ROOT, 'offre-annulation/loader.js'), 'utf8');
const PAUSE_FORM = fs.readFileSync(path.join(ROOT, 'offre-annulation/pause-form.js'), 'utf8');
const UTILS = fs.readFileSync(path.join(ROOT, 'shared/memberstack-utils.js'), 'utf8');
const CARTE = fs.readFileSync(path.join(__dirname, 'fixtures/offre-annulation-carte.html'), 'utf8');
const URL_PAGE = 'https://www.ordotype.fr/membership/offre-annulation';

const INTRO_AVEC_PAUSE = 'Avant de confirmer la résiliation, voici deux autres possibilités.';
const INTRO_SANS_PAUSE = 'Avant de confirmer la résiliation, voici une autre possibilité.';
const INTERNE = 'pln_compte-interne-sy4j0oft';
const RHUMATO = 'pln_module-rhumatologie-kei40zul';
const AIMGL = 'pln_compte-interne-aimgl-qb4h0oj3';
// Offres hors MG France où la pause est cachée exprès : seules exceptions admises parmi les plans de
// compte praticien (KEEPS_ACCESS_PLAN_IDS).
const BELGIQUE = 'pln_praticien-belgique-2p70qka';
const PARAMEDICAL = 'pln_compte-ide-1gq10bkx';
const HORS_MG_FRANCE = [BELGIQUE, PARAMEDICAL];

function idsDe(source, declaration) {
  const m = source.match(new RegExp(declaration + ' = (\\[[\\s\\S]*?\\]);'));
  assert.ok(m, 'liste introuvable : ' + declaration);
  return m[1].match(/'pln_[^']+'/g).map((s) => s.slice(1, -1));
}
// Lue au besoin : sur un chargeur sans la liste, seuls les cas qui s'en servent échouent.
const plansSansPause = () => idsDe(LOADER, 'const PLANS_SANS_PAUSE');
const MG_PLAN_IDS = idsDe(PAUSE_FORM, 'var MG_PLAN_IDS');
assert.ok(MG_PLAN_IDS.length >= 4, 'MG_PLAN_IDS de pause-form.js');

// Un abonnement tel que Memberstack le garde ; `payant: false` = plan gratuit, sans abonnement Stripe.
function plan(planId, status = 'ACTIVE', payant = true) {
  return { planId, status, active: status === 'ACTIVE', payment: payant ? { stripeSubscriptionId: 'abonnement-fictif-' + planId.length } : null };
}

// memoire : contenu de `_ms-mem` (objet sérialisé, chaîne brute telle quelle, undefined = absent,
// 'refus' = localStorage inaccessible).
function page({ memoire, html = CARTE } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body>' + html + '</body></html>',
    { url: URL_PAGE, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  const w = dom.window;
  const d = w.document;
  if (memoire === 'refus') {
    Object.defineProperty(w, 'localStorage', { configurable: true, get() { throw new Error('stockage refusé'); } });
  } else if (memoire !== undefined) {
    w.localStorage.setItem('_ms-mem', typeof memoire === 'string' ? memoire : JSON.stringify(memoire));
  }
  const logs = [];
  w.console.log = (...a) => logs.push(a.join(' '));
  w.console.error = () => {};
  const rapports = [];
  w.OrdoErrorReporter = { report: (ctx, err) => rapports.push(err.name) };
  // Les minuteries du chargeur (filet de l'offre, garde des formulaires) ne servent pas ici.
  w.setTimeout = () => 0;
  w.eval(LOADER);
  const bloc = (id) => d.getElementById(id).closest('.inscr-p_actions, .text-align-center');
  const cache = (el) => el.style.display === 'none';
  const seps = () => Array.from(d.querySelectorAll('.inscr-p_sep'));
  const intro = () => d.querySelector('.inscr-p_head .inscr-p_note:not([id])').textContent;
  return { w, d, logs, rapports, bloc, cache, seps, intro };
}

function masquee(p, cas) {
  const pause = p.bloc('pause-form');
  assert.ok(p.cache(pause), cas + ' : bloc de la pause masqué');
  assert.strictEqual(pause.getAttribute('data-ordo-pause'), 'masquee', cas);
  assert.ok(pause.querySelector('.text-weight-semibold') && pause.querySelector('#error-message-pause'), cas + ' : titre et messages dans le bloc masqué');
  const [avantOffre, avantPause, avantResiliation] = p.seps();
  assert.ok(p.cache(avantPause), cas + ' : séparateur avant la pause masqué');
  assert.ok(!p.cache(avantOffre) && !p.cache(avantResiliation), cas + ' : les autres séparateurs restent');
  assert.ok(!p.cache(p.bloc('redeem-form')), cas + ' : offre intacte');
  assert.ok(!p.cache(p.bloc('cancel-form')), cas + ' : résiliation intacte');
  assert.strictEqual(p.intro(), INTRO_SANS_PAUSE, cas + ' : intro au singulier');
  assert.deepStrictEqual(p.rapports, [], cas + ' : aucun rapport Sentry');
  assert.ok(p.logs.some((l) => l.indexOf('[OrdoOffreAnnulation] Pause masquée') === 0), cas + ' : un log');
}

function visible(p, cas) {
  assert.ok(!p.cache(p.bloc('pause-form')), cas + ' : bloc de la pause visible');
  assert.strictEqual(p.d.querySelector('[data-ordo-pause]'), null, cas + ' : aucun marqueur');
  assert.ok(p.seps().every((s) => !p.cache(s)), cas + ' : séparateurs intacts');
  assert.strictEqual(p.intro().trim(), INTRO_AVEC_PAUSE, cas + ' : intro inchangée');
  assert.ok(!p.logs.some((l) => /Pause masquée/.test(l)), cas + ' : aucun log de masquage');
}

// Chaque cas est joué même si un autre échoue ; le moindre échec fait sortir en erreur à la fin.
let passes = 0;
const echecs = [];
function verifier(nom, fn) {
  try {
    fn();
  } catch (err) {
    echecs.push(nom);
    console.log('ÉCHEC  ' + nom + '\n        ' + String(err && err.message).split('\n')[0]);
    return;
  }
  passes += 1;
  console.log('ok  ' + nom);
}

// La carte relevée en ligne a bien la forme attendue : sinon les cas ci-dessous ne prouvent rien.
verifier('gabarit : trois séparateurs, la pause seule dans son bloc', () => {
  const p = page();
  assert.strictEqual(p.seps().length, 3);
  const pause = p.bloc('pause-form');
  assert.ok(pause.classList.contains('inscr-p_actions'));
  assert.strictEqual(pause.previousElementSibling, p.seps()[1]);
  assert.strictEqual(pause.querySelector('#redeem-form, #cancel-form'), null);
  assert.strictEqual(p.intro().trim(), INTRO_AVEC_PAUSE);
});

// --- Masqué ---------------------------------------------------------------
verifier('interne seul : pause masquée', () => {
  masquee(page({ memoire: { planConnections: [plan(INTERNE)] } }), 'interne seul');
});

verifier('interne + module Rhumatologie : pause masquée', () => {
  masquee(page({ memoire: { planConnections: [plan(INTERNE), plan(RHUMATO)] } }), 'interne + Rhumato');
});

verifier('interne en essai (TRIALING) : pause masquée', () => {
  masquee(page({ memoire: { planConnections: [plan(INTERNE, 'TRIALING')] } }), 'interne en essai');
});

verifier('offre Belgique ou Profession paramédicale seule : pause masquée', () => {
  HORS_MG_FRANCE.forEach((id) => masquee(page({ memoire: { planConnections: [plan(id)] } }), id + ' seule'));
});

verifier('interne + plan MG résilié : pause masquée (rien de MG à mettre en pause)', () => {
  masquee(page({ memoire: { planConnections: [plan(INTERNE), plan(MG_PLAN_IDS[0], 'CANCELED')] } }), 'interne + MG résilié');
});

verifier('chaque plan de la liste, seul et payant : pause masquée', () => {
  plansSansPause().forEach((id) => masquee(page({ memoire: { planConnections: [plan(id)] } }), id));
});

// --- Visible --------------------------------------------------------------
verifier('praticien MG (chaque plan de MG_PLAN_IDS) : pause visible', () => {
  MG_PLAN_IDS.forEach((id) => visible(page({ memoire: { planConnections: [plan(id)] } }), id));
});

verifier('interne + plan inconnu : pause visible', () => {
  visible(page({ memoire: { planConnections: [plan(INTERNE), plan('pln_plan-inconnu-du-chargeur')] } }), 'interne + inconnu');
});

verifier('interne + praticien MG : pause visible', () => {
  visible(page({ memoire: { planConnections: [plan(INTERNE), plan(MG_PLAN_IDS[0])] } }), 'interne + MG');
});

verifier('offre Belgique ou Profession paramédicale + praticien MG France : pause visible', () => {
  HORS_MG_FRANCE.forEach((id) => visible(page({ memoire: { planConnections: [plan(id), plan(MG_PLAN_IDS[0])] } }), id + ' + MG'));
});

verifier('interne + plan MG impayé (non résilié) : pause visible, le serveur l\'accepte', () => {
  for (const statut of ['REQUIRES_PAYMENT', 'PAST_DUE', 'UNPAID']) {
    visible(page({ memoire: { planConnections: [plan(INTERNE), plan(MG_PLAN_IDS[0], statut)] } }), 'MG ' + statut);
  }
});

verifier('plan interne résilié et rien d\'autre : pause visible', () => {
  visible(page({ memoire: { planConnections: [plan(INTERNE, 'CANCELED')] } }), 'interne résilié');
});

verifier('plan interne gratuit (sans abonnement Stripe) seul : pause visible', () => {
  visible(page({ memoire: { planConnections: [plan('pln_sau-interne-811d0aht', 'ACTIVE', false)] } }), 'interne gratuit');
});

verifier('interne seul en paiement requis (aucun actif) : pause visible', () => {
  visible(page({ memoire: { planConnections: [plan(INTERNE, 'REQUIRES_PAYMENT')] } }), 'interne impayé');
});

verifier('planConnections absent ou illisible : pause visible', () => {
  visible(page(), 'pas de _ms-mem');
  visible(page({ memoire: {} }), '_ms-mem sans planConnections');
  visible(page({ memoire: { planConnections: 'pas une liste' } }), 'planConnections pas une liste');
  visible(page({ memoire: { planConnections: [] } }), 'aucun plan');
  visible(page({ memoire: '{pas du json' }), '_ms-mem illisible');
  visible(page({ memoire: 'null' }), '_ms-mem null');
  visible(page({ memoire: 'refus' }), 'localStorage refusé');
  visible(page({ memoire: { planConnections: [null, plan(INTERNE, 'ACTIVE', false)] } }), 'entrée vide');
});

// --- Gabarits -------------------------------------------------------------
verifier('intro modifiée dans Webflow : laissée telle quelle, le bloc est masqué quand même', () => {
  const autre = CARTE.replace(INTRO_AVEC_PAUSE, 'Avant de partir, regardez ceci.');
  assert.notStrictEqual(autre, CARTE);
  const p = page({ memoire: { planConnections: [plan(INTERNE)] }, html: autre });
  assert.ok(p.cache(p.bloc('pause-form')));
  assert.strictEqual(p.intro(), 'Avant de partir, regardez ceci.');
});

verifier('pause dans le même bloc qu\'un autre formulaire : seuls son formulaire et ses messages sont masqués', () => {
  // Le bloc de la pause est fondu dans celui de l'offre.
  const fondu = CARTE.replace(/<\/div>\s*<div class="inscr-p_sep"><\/div>\s*<div class="inscr-p_actions">\s*<div class="text-weight-semibold/, '<div class="text-weight-semibold');
  assert.notStrictEqual(fondu, CARTE);
  const p = page({ memoire: { planConnections: [plan(INTERNE)] }, html: fondu });
  const commun = p.d.getElementById('pause-form').closest('.inscr-p_actions');
  assert.ok(commun.querySelector('#redeem-form'), 'gabarit fondu');
  assert.ok(!p.cache(commun), 'le bloc commun reste');
  for (const id of ['pause-form', 'waiting-message-pause', 'success-message-pause', 'error-message-pause']) {
    assert.ok(p.cache(p.d.getElementById(id)), id + ' masqué');
  }
  assert.strictEqual(p.d.getElementById('pause-form').getAttribute('data-ordo-pause'), 'masquee');
  assert.ok(!p.cache(p.d.getElementById('redeem-form')));
  assert.ok(p.seps().every((s) => !p.cache(s)));
});

verifier('page sans formulaire de pause : rien ne casse', () => {
  const sans = CARTE.replace(/<form id="pause-form"[\s\S]*?<\/form>/, '');
  assert.notStrictEqual(sans, CARTE);
  const p = page({ memoire: { planConnections: [plan(INTERNE)] }, html: sans });
  assert.ok(p.seps().every((s) => !p.cache(s)));
  assert.strictEqual(p.intro().trim(), INTRO_AVEC_PAUSE);
});

// --- Listes ---------------------------------------------------------------
verifier('la liste du chargeur suit shared/memberstack-utils.js et ne contient aucun plan MG hors HORS_MG_FRANCE', () => {
  const dom = new JSDOM('', { url: URL_PAGE, runScripts: 'outside-only', virtualConsole: new VirtualConsole() });
  dom.window.console.log = () => {};
  dom.window.eval(UTILS);
  const ms = dom.window.OrdoMemberstack;
  const attendus = Array.from(ms.ALLOWED_INTERN_PLAN_IDS).concat(Array.from(ms.PAID_MODULE_PLAN_IDS), [AIMGL], HORS_MG_FRANCE);
  assert.ok(Array.from(ms.END_OF_INTERNSHIP_PLAN_IDS).includes(AIMGL), 'AIMGL vient de END_OF_INTERNSHIP_PLAN_IDS');
  const liste = plansSansPause();
  assert.deepStrictEqual(liste.slice().sort(), attendus.slice().sort());
  assert.deepStrictEqual(liste.filter((id) => MG_PLAN_IDS.includes(id)), [], 'aucun plan MG de pause-form.js');
  const praticien = Array.from(ms.KEEPS_ACCESS_PLAN_IDS);
  assert.deepStrictEqual(liste.filter((id) => praticien.includes(id) && !HORS_MG_FRANCE.includes(id)), [], 'aucun plan de compte praticien hors HORS_MG_FRANCE');
  HORS_MG_FRANCE.forEach((id) => assert.ok(praticien.includes(id), id + ' est bien un plan de compte praticien connu'));
});

console.log('\n' + passes + ' vérifications passent' + (echecs.length ? ', ' + echecs.length + ' échouent' : ''));
if (echecs.length) process.exit(1);
