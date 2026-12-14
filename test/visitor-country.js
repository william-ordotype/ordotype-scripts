#!/usr/bin/env node
/**
 * Pays du visiteur sur les pages Mes informations, sans Geo Targetly pour le
 * fuseau Europe/Paris.
 *
 * Avant : chaque affichage d'une page Mes informations appelait Geo Targetly
 * (produit « Geo Location ») pour remplir le champ caché `user_country`,
 * soit environ 1 000 vues par mois sur le quota Geo Targetly.
 *
 * Ce qui doit tenir :
 *   - fuseau Europe/Paris : le champ vaut « France », Geo Targetly n'est pas
 *     appelé ;
 *   - fuseau Europe/Paris : la valeur lue par Memberstack à l'envoi est
 *     « France », même quand Memberstack a pré-rempli le champ avec un autre
 *     pays enregistré, que son écouteur ait été posé avant ou après le script ;
 *   - tout autre fuseau (Belgique, Québec, Polynésie, Maroc, La Réunion...),
 *     fuseau vide, Intl absent ou en erreur : Geo Targetly est appelé une fois,
 *     comme avant (même identifiant, `privacy`, `refurl`, `winurl` encodée),
 *     et le champ n'est pas touché par le script ;
 *   - page sans champ `user_country` : aucun appel, aucune écriture ;
 *   - un autre formulaire de la page n'est pas touché ;
 *   - script chargé deux fois : un seul appel ;
 *   - script exécuté pendant le chargement du document : il attend
 *     DOMContentLoaded.
 *
 * Le fuseau est toujours simulé, jamais celui de la machine.
 *
 * Usage : node test/visitor-country.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = fs.readFileSync(path.join(ROOT, 'shared/visitor-country.js'), 'utf8');

const GL_ID = '-P234oQIZlygUwMR-CIg';
const PAGE_URL = 'https://www.ordotype.fr/membership/mes-informations?x=1';
const REFERRER = 'https://www.ordotype.fr/membership/mon-compte';
const SANS_INTL = Symbol('sans Intl');
const ILLISIBLE = Symbol('Intl en erreur');

function intlSimule(fuseau) {
    if (fuseau === SANS_INTL) return undefined;
    return {
        DateTimeFormat() {
            if (fuseau === ILLISIBLE) throw new RangeError('Intl indisponible');
            return { resolvedOptions: () => ({ timeZone: fuseau }) };
        },
    };
}

function page({ fuseau, champ = true, enregistre = '', msAvant = true, chargement = false, deuxFois = false } = {}) {
    const erreurs = [];
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', (e) => erreurs.push(e.message));
    const dom = new JSDOM(`<!doctype html><head><script src="https://example.test/premier.js"></script></head><body>
        <form id="profil" data-ms-form="profile">
          <input data-ms-member="prnom" value="Marie">
          ${champ ? '<input type="hidden" id="user_country" name="user_country" value="" data-ms-member="country">' : ''}
        </form>
        <form id="autre" data-ms-form="signup"><input data-ms-member="country" value="Suisse"></form>
    </body>`, { url: PAGE_URL, referrer: REFERRER, runScripts: 'outside-only', virtualConsole });
    const w = dom.window;
    const d = w.document;

    const signales = [];
    w.OrdoErrorReporter = { report: (ctx, err) => signales.push(`${ctx}: ${err && err.message}`) };
    Object.defineProperty(w, 'Intl', { value: intlSimule(fuseau), configurable: true, writable: true });

    // Memberstack, script v2 : pré-remplissage seulement si la valeur
    // enregistrée n'est pas vide ; à l'envoi, lecture synchrone puis arrêt.
    const lectures = [];
    const profil = d.getElementById('profil');
    const ecouteMemberstack = () => profil.addEventListener('submit', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const valeurs = {};
        profil.querySelectorAll('[data-ms-member]').forEach((el) => { valeurs[el.getAttribute('data-ms-member')] = el.value; });
        lectures.push(valeurs);
    });
    const remplitMemberstack = () => {
        const el = d.querySelector('[data-ms-member="country"]#user_country');
        if (el && enregistre) { el.innerHTML = enregistre; el.value = enregistre; }
    };

    // jsdom reste en « loading » jusqu'au tour suivant : l'état est imposé.
    let readyState = chargement ? 'loading' : 'complete';
    Object.defineProperty(d, 'readyState', { get: () => readyState, configurable: true });

    if (msAvant) ecouteMemberstack();
    w.eval(SCRIPT);
    if (deuxFois) w.eval(SCRIPT);
    const valeurApresScript = champ ? d.getElementById('user_country').value : null;

    if (chargement) {
        readyState = 'interactive';
        d.dispatchEvent(new w.Event('DOMContentLoaded'));
    }
    remplitMemberstack();
    if (!msAvant) ecouteMemberstack();

    const envoie = (id) => {
        const form = d.getElementById(id);
        form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    };
    const appelsGT = () => Array.from(d.querySelectorAll('script')).filter((s) => /g792337341\.co/.test(s.src));

    return { w, d, erreurs, signales, lectures, envoie, appelsGT, valeurApresScript };
}

const cas = [];
function test(titre, fn) { cas.push([titre, fn]); }

test('Paris : « France » au chargement, aucun appel Geo Targetly', () => {
    const p = page({ fuseau: 'Europe/Paris' });
    if (p.valeurApresScript !== 'France') return `champ = « ${p.valeurApresScript} »`;
    if (p.appelsGT().length !== 0) return `${p.appelsGT().length} appel(s) Geo Targetly`;
    return null;
});

for (const msAvant of [true, false]) {
    test(`Paris : pays enregistré « Belgique », Memberstack lit « France » à l'envoi (écouteur Memberstack ${msAvant ? 'avant' : 'après'} le script)`, () => {
        const p = page({ fuseau: 'Europe/Paris', enregistre: 'Belgique', msAvant });
        if (p.d.getElementById('user_country').value !== 'Belgique') return 'le pré-remplissage simulé n\'a pas eu lieu';
        p.envoie('profil');
        if (p.lectures.length !== 1) return `${p.lectures.length} lecture(s) Memberstack`;
        if (p.lectures[0].country !== 'France') return `Memberstack lit « ${p.lectures[0].country} »`;
        if (p.lectures[0].prnom !== 'Marie') return 'un autre champ a changé';
        return null;
    });
}

test('Paris : pays enregistré vide, le champ garde « France » jusqu\'à l\'envoi', () => {
    const p = page({ fuseau: 'Europe/Paris', enregistre: '' });
    if (p.d.getElementById('user_country').value !== 'France') return 'champ vidé avant l\'envoi';
    p.envoie('profil');
    if (p.lectures[0].country !== 'France') return `Memberstack lit « ${p.lectures[0].country} »`;
    return null;
});

test('Paris : un autre formulaire de la page n\'est pas touché', () => {
    const p = page({ fuseau: 'Europe/Paris' });
    p.envoie('autre');
    const v = p.d.querySelector('#autre [data-ms-member="country"]').value;
    return v === 'Suisse' ? null : `l'autre formulaire vaut « ${v} »`;
});

const AUTRES = ['Europe/Brussels', 'Europe/Luxembourg', 'Europe/Zurich', 'America/Montreal', 'Pacific/Tahiti',
    'Pacific/Noumea', 'Indian/Reunion', 'America/Martinique', 'Africa/Casablanca', 'Africa/Algiers', 'UTC', '',
    SANS_INTL, ILLISIBLE];
for (const fuseau of AUTRES) {
    const nom = typeof fuseau === 'symbol' ? fuseau.description : (fuseau || 'fuseau vide');
    test(`${nom} : Geo Targetly appelé une fois comme avant, champ non touché`, () => {
        const p = page({ fuseau, enregistre: 'Belgique' });
        const gt = p.appelsGT();
        if (gt.length !== 1) return `${gt.length} appel(s) Geo Targetly`;
        const attendu = `https://g792337341.co/geolocation?privacy&id=${GL_ID}&refurl=${REFERRER}&winurl=${encodeURIComponent(PAGE_URL)}`;
        if (gt[0].src !== attendu) return `URL appelée : ${gt[0].src}`;
        if (!gt[0].async) return 'script Geo Targetly non asynchrone';
        if (p.d.querySelector('script') !== gt[0]) return 'script Geo Targetly pas inséré avant le premier script';
        if (p.valeurApresScript !== '') return `champ écrit par le script : « ${p.valeurApresScript} »`;
        p.envoie('profil');
        if (p.lectures[0].country !== 'Belgique') return `Memberstack lit « ${p.lectures[0].country} »`;
        return null;
    });
}

for (const fuseau of ['Europe/Paris', 'Europe/Brussels']) {
    test(`${fuseau}, page sans champ user_country : aucun appel, aucune écriture`, () => {
        const p = page({ fuseau, champ: false });
        if (p.appelsGT().length !== 0) return `${p.appelsGT().length} appel(s) Geo Targetly`;
        p.envoie('profil');
        if ('country' in p.lectures[0]) return 'un champ pays est apparu';
        return null;
    });
}

test('script chargé deux fois : un seul appel Geo Targetly', () => {
    const p = page({ fuseau: 'Europe/Brussels', deuxFois: true });
    return p.appelsGT().length === 1 ? null : `${p.appelsGT().length} appels`;
});

test('script exécuté pendant le chargement : attend DOMContentLoaded (Paris)', () => {
    const p = page({ fuseau: 'Europe/Paris', chargement: true });
    if (p.valeurApresScript !== '') return 'champ écrit avant DOMContentLoaded';
    if (p.d.getElementById('user_country').value !== 'France') return 'champ non écrit après DOMContentLoaded';
    return null;
});

test('script exécuté pendant le chargement : attend DOMContentLoaded (hors Paris)', () => {
    const p = page({ fuseau: 'America/Montreal', chargement: true });
    return p.appelsGT().length === 1 ? null : `${p.appelsGT().length} appel(s) Geo Targetly`;
});

let echecs = 0;
for (const [titre, fn] of cas) {
    try {
        const souci = fn();
        if (souci) { echecs += 1; console.log(`FAIL  ${titre}\n      ${souci}`); }
        else console.log(`ok    ${titre}`);
    } catch (err) {
        echecs += 1;
        console.log(`FAIL  ${titre}\n      exception : ${err.message}`);
    }
}
console.log(echecs ? `\n${echecs} cas en échec sur ${cas.length}.` : `\n${cas.length} cas, tous verts`);
process.exit(echecs ? 1 : 0);
