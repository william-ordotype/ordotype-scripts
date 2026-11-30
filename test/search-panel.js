#!/usr/bin/env node
/**
 * Vérifie shared/search-panel.js contre le HTML RÉEL de l'entête d'une fiche
 * (test/fixtures/entete-fiche.html).
 *
 * La géométrie simulée est celle du panneau en 390 px : la flèche de
 * fermeture à gauche (x 4 à 48), puis le champ (x 50 à 378), dont la zone de
 * saisie commence après la loupe (x 90).
 *
 * Ce qui doit tenir :
 *   - ordinateur : rien ne change, aucun tirage ;
 *   - à 100 %, tout tirage ouvre le panneau ; témoin quand POURCENT < 100,
 *     coupe-circuit (POURCENT = 0), stockage refusé, moteur de
 *     recherche absent : la loupe garde son lien ;
 *   - le panneau est un élément du Designer (composant Navbar, search-panel_*),
 *     caché dans l'entête jusqu'au premier appui ; il est alors posé en fin de
 *     page et son aperçu d'invite retiré ; sans lui, la loupe garde son lien ;
 *   - moitié panneau : la loupe l'ouvre sans changer de page ; le champ y est
 *     déplacé puis remis ;
 *   - en-tête : flèche puis champ (flèche nommée pour les lecteurs d'écran), croix
 *     masquée tant que le champ est vide, pas de loupe à droite, aucune classe
 *     du site sur le champ ouvert, tout le champ donne le focus, touche
 *     « Rechercher » du clavier ; une réponse tardive du moteur ne réaffiche
 *     rien sous un champ effacé ;
 *   - Entrée : traitée avant le moteur (requête encodée), sauf résultat choisi
 *     au clavier ; champ vide : rien ;
 *   - sorties : flèche, bouton retour, Échap, passage en paysage (texte gardé),
 *     Entrée, résultat choisi ; appli quittée puis reprise ;
 *   - la recherche abandonnée reste visible du moteur (focus perdu avant vidage) ;
 *   - retour sur l'entrée du panneau : rouvert seulement si le moteur est branché ;
 *   - un appui dans le panneau près de la flèche (marge, champ, croix) ou un appui
 *     annulé ne sont PAS des pannes ; flèche recouverte et fermeture sans effet
 *     le sont ;
 *   - panneau ouvert d'après l'état mais effacé de l'écran (retour par
 *     l'historique sur Android, 1KM) : remis à l'écran, sans alerte, noté
 *     « panneau_remis » ; la loupe le remet aussi ; un champ masqué dans un
 *     panneau bien affiché reste signalé ;
 *   - un point sans élément (page pas encore affichée, restaurée par Safari
 *     depuis l'historique) ou un écran décalé/zoomé (clavier au retour dans
 *     Safari) n'est PAS un recouvrement : remesuré, puis noté
 *     « controle_impossible » à la fermeture, sans alerte ; un vrai
 *     recouvrement une fois l'écran stable reste signalé ;
 *   - panneau ouvert d'après ses classes mais masqué par la feuille de styles
 *     (combo is-open retirée du Designer, 23/11/2026) : alerte bloquante
 *     « panneau_invisible », panneau refermé, la loupe suit son lien ;
 *   - la liste des résultats est toujours posée sous l'en-tête ;
 *   - le panneau se ferme même si l'entête a changé entre-temps ;
 *   - chaque envoi porte toutes les clés ; une mesure en panne ne casse rien ;
 *     le rapporteur commun est utilisé quand il est là.
 *
 * Usage : node test/search-panel.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(__dirname, 'fixtures', 'entete-fiche.html'), 'utf8');
const SRC = fs.readFileSync(path.join(ROOT, 'shared', 'search-panel.js'), 'utf8');
function withPercent(n) {
    const out = SRC.replace(/var POURCENT = \d+;/, 'var POURCENT = ' + n + ';');
    if (out === SRC && !SRC.includes('var POURCENT = ' + n + ';')) throw new Error('POURCENT introuvable dans search-panel.js');
    return out;
}
const KEYS = ['event', 'element', 'rollout_bucket', 'rollout_percent', 'rollout_reason',
    'reason', 'reason_codes', 'failure_reason', 'time_on_page_sec'];
const ARROW = { left: 4, top: 10, width: 44, height: 44, right: 48, bottom: 54 };
const SCREEN = { left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844 };
const FIELD = { left: 90, top: 8, width: 250, height: 48, right: 340, bottom: 56 };
const TAP_BACK = [26, 32]; // un appui au milieu de la flèche

async function load(opts) {
    const o = Object.assign({ mobile: true, bucket: '10', engine: true, covered: false, storageBroken: false,
        pushBroken: false, random: 0.5, src: SRC, state: null, reporter: false, variantWriteBroken: false,
        nullPoints: 0, viewport: null, inputHidden: false, neverPainted: false, hiddenByCss: false }, opts);
    const dom = new JSDOM(html, {
        url: 'https://www.ordotype.fr/pathologies/exemple',
        runScripts: 'outside-only',
        pretendToBeVisual: true,
        virtualConsole: new VirtualConsole(),
    });
    const win = dom.window;
    const doc = win.document;
    const pushed = [];
    const reported = [];
    const clarity = [];
    const sideEffects = [];
    const viaReporter = [];
    win.dataLayer = { push: (p) => { if (o.pushBroken) throw new Error('dataLayer cassé'); pushed.push(p); } };
    if (o.reporter) {
        win.OrdoErrorReporter = {
            track: (p) => { viaReporter.push(p); try { win.dataLayer.push(p); } catch (e) { sideEffects.push(e.message); } },
            reportSideEffect: (ctx, e) => sideEffects.push(ctx + ':' + e.message),
        };
    }
    win.clarity = function () { clarity.push([].slice.call(arguments)); };
    const mq = { matches: o.mobile, listeners: [], addEventListener(t, fn) { this.listeners.push(fn); } };
    win.matchMedia = () => mq;
    win.Math.random = () => o.random;
    if (o.bucket !== null) win.localStorage.setItem('ot_search_bucket', o.bucket);
    if (o.variantWriteBroken) {
        const set = win.Storage.prototype.setItem;
        win.Storage.prototype.setItem = function (k, v) {
            if (k === 'ot_search_variant') throw new Error('quota');
            return set.call(this, k, v);
        };
    }
    if (o.storageBroken) {
        Object.defineProperty(win, 'localStorage', { get() { throw new Error('stockage refusé'); } });
    }
    if (o.state) win.history.replaceState(o.state, '');
    if (o.viewport) win.visualViewport = o.viewport; // objet modifiable par le test
    // Feuille de styles où la combo is-open n'existe plus (23/11/2026) : le panneau
    // reste masqué même ouvert.
    if (o.hiddenByCss) {
        const st = doc.createElement('style');
        st.textContent = '.search-panel_component{display:none}';
        doc.head.appendChild(st);
    }
    win.addEventListener('error', (e) => reported.push({ name: e.error && e.error.name, message: e.message }));
    // Géométrie fidèle au DOM : le panneau n'a une boîte que s'il est ouvert et
    // dans la page ; la flèche et le champ seulement à l'intérieur de ce panneau.
    const ZERO = { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
    const shownPanel = () => {
        const p = doc.querySelector('.search-panel_component.is-open');
        return p && p.parentNode === doc.body && !o.hiddenByCss ? p : null;
    };
    win.HTMLElement.prototype.getBoundingClientRect = function () {
        const p = shownPanel();
        if (this.classList.contains('search-panel_component')) return this === p && !o.neverPainted ? SCREEN : ZERO;
        if (this.classList.contains('search-panel_back')) return p && p.contains(this) ? ARROW : ZERO;
        if (this.id === 'search-bar-nav') return p && p.contains(this) && !o.inputHidden ? FIELD : ZERO;
        return ZERO;
    };
    let nulls = o.nullPoints; // nombre de points mesurés hors de l'écran affiché
    doc.elementFromPoint = (x) => {
        if (nulls > 0) { nulls--; return null; }
        if (!shownPanel()) return doc.documentElement; // rien de peint à cet endroit : la page
        if (o.covered) return doc.querySelector('.navbar2_container');
        return x < ARROW.right ? doc.querySelector('.search-panel_back img') : doc.getElementById('search-bar-nav');
    };
    if (o.engine) win.eval("var searchBar = document.getElementById('search-bar-nav');");
    win.eval(o.src);
    await new Promise((res) => {
        if (doc.readyState !== 'loading') return res();
        doc.addEventListener('DOMContentLoaded', () => res());
        win.addEventListener('load', () => res());
    });
    return { win, doc, mq, pushed, reported, clarity, sideEffects, viaReporter };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (win) => new Promise((r) => win.requestAnimationFrame(() => win.requestAnimationFrame(() => r())));
const panelOpen = (doc) => !!doc.querySelector('.search-panel_component.is-open');
const events = (pushed, name) => pushed.filter((p) => p.event === name);
const blocking = (reported) => reported.filter((r) => r.name === 'SearchPanelBlocked');
function tapLoupe(win, doc) {
    const ev = new win.MouseEvent('click', { bubbles: true, cancelable: true });
    doc.getElementById('logo-finder-mobile').dispatchEvent(ev);
    return ev.defaultPrevented;
}
function click(win, el) { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })); }
function pointer(win, el, x, y) { el.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true, clientX: x, clientY: y })); }
// Bouton retour du téléphone sur une page rouverte depuis l'historique (pas d'entrée avant elle ici).
function phoneBack(win) { win.history.replaceState(null, ''); win.dispatchEvent(new win.PopStateEvent('popstate', { state: null })); }
function type(win, input, value) { input.value = value; input.dispatchEvent(new win.Event('input', { bubbles: true })); }
function results(doc, n) {
    const list = doc.createElement('div');
    list.id = 'search-results';
    for (let i = 0; i < n; i++) list.innerHTML += '<a class="search-result" href="#r' + i + '">R' + i + '</a>';
    doc.body.appendChild(list);
    list.querySelectorAll('a').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
    return list;
}
const settle = () => wait(30);

let fail = 0;
function check(label, cond, detail) {
    console.log((cond ? '  OK  ' : '  KO  ') + label + (cond ? '' : '  → ' + detail));
    if (!cond) fail++;
}

async function main() {
    console.log('ordinateur');
    {
        const { win, doc } = await load({ mobile: false, bucket: null });
        check('panneau resté caché dans l’entête', !panelOpen(doc) && !!doc.querySelector('.navbar_component .search-panel_component'), 'panneau ouvert ou déplacé');
        check('aucun tirage stocké', win.localStorage.getItem('ot_search_bucket') === null, win.localStorage.getItem('ot_search_bucket'));
    }

    console.log('100 % : le tirage le plus haut ouvre aussi le panneau (tirage 99)');
    {
        const { win, doc, pushed } = await load({ bucket: '99' });
        check('panneau ouvert sans changer de page', tapLoupe(win, doc) === true && panelOpen(doc), 'loupe suivie');
        const open = events(pushed, 'search_panel_open')[0];
        check('ouverture comptée, moitié panneau', open && open.rollout_bucket === 'panneau' && open.rollout_percent === '100', JSON.stringify(open));
    }

    console.log('témoin si POURCENT = 50 (tirage 90)');
    {
        const { win, doc, pushed } = await load({ bucket: '90', src: withPercent(50) });
        check('la loupe garde son lien', !tapLoupe(win, doc), 'navigation empêchée');
        check('panneau resté caché dans l’entête', !panelOpen(doc) && !!doc.querySelector('.navbar_component .search-panel_component'), 'panneau ouvert ou déplacé');
        const open = events(pushed, 'search_panel_open')[0];
        check('ouverture comptée, moitié page', open && open.rollout_bucket === 'page' && open.reason === 'loupe', JSON.stringify(open));
        check('toutes les clés présentes', open && KEYS.every((k) => k in open), open && KEYS.filter((k) => !(k in open)));
        check('variante stockée', win.localStorage.getItem('ot_search_variant') === 'page', win.localStorage.getItem('ot_search_variant'));
    }

    console.log('coupe-circuit POURCENT = 0 (tirage 10)');
    {
        const { win, doc } = await load({ src: withPercent(0) });
        check('la loupe garde son lien', !tapLoupe(win, doc), 'navigation empêchée');
        check('panneau resté caché dans l’entête', !panelOpen(doc) && !!doc.querySelector('.navbar_component .search-panel_component'), 'panneau ouvert ou déplacé');
    }

    console.log('tirage neuf');
    {
        const { win } = await load({ bucket: null, random: 0.3 });
        check('tirage 30 stocké', win.localStorage.getItem('ot_search_bucket') === '30', win.localStorage.getItem('ot_search_bucket'));
        check('variante panneau', win.localStorage.getItem('ot_search_variant') === 'panneau', win.localStorage.getItem('ot_search_variant'));
    }

    console.log('stockage refusé');
    {
        const { win, doc, pushed } = await load({ storageBroken: true });
        check('la loupe garde son lien', !tapLoupe(win, doc), 'navigation empêchée');
        const open = events(pushed, 'search_panel_open')[0];
        check('marqué sans_stockage', open && open.rollout_reason === 'sans_stockage', JSON.stringify(open));
    }

    console.log('écriture de la variante refusée seule');
    {
        const { win, doc, pushed } = await load({ variantWriteBroken: true });
        check('le tirage décide quand même : panneau', tapLoupe(win, doc) === true && panelOpen(doc), 'témoin forcé');
        const open = events(pushed, 'search_panel_open')[0];
        check('moitié et tirage cohérents', open && open.rollout_bucket === 'panneau' && open.rollout_reason === '10', JSON.stringify(open));
    }

    console.log('moteur de recherche absent');
    {
        const { win, doc, pushed, reported } = await load({ engine: false });
        check('la loupe garde son lien', !tapLoupe(win, doc), 'navigation empêchée');
        check('panneau fermé', !panelOpen(doc), 'ouvert');
        const open = events(pushed, 'search_panel_open')[0];
        check('compté comme repli, pas comme blocage', open && open.reason === 'repli' && events(pushed, 'search_panel_problem').length === 0, JSON.stringify(pushed));
        check('aucune alerte', blocking(reported).length === 0, JSON.stringify(reported));
    }

    console.log('panneau du Designer absent (page ancienne, cache) : la loupe garde son lien');
    {
        const { win, doc, pushed, reported } = await load({ src: "document.querySelector('.search-panel_component').remove();\n" + SRC });
        check('la loupe garde son lien', !tapLoupe(win, doc), 'navigation empêchée');
        const open = events(pushed, 'search_panel_open')[0];
        check('compté comme repli', open && open.reason === 'repli', JSON.stringify(pushed));
        check('aucune alerte', blocking(reported).length === 0 && reported.length === 0, JSON.stringify(reported));
    }

    console.log('panneau du Designer incomplet (croix sortie du cadre) : la loupe garde son lien');
    {
        const { win, doc, pushed, reported } = await load({ src: "document.querySelector('.search-panel_field').appendChild(document.querySelector('.search-panel_clear'));\n" + SRC });
        check('la loupe garde son lien', !tapLoupe(win, doc), 'navigation empêchée');
        check('compté comme repli', (events(pushed, 'search_panel_open')[0] || {}).reason === 'repli', JSON.stringify(pushed));
        check('aucune panne', reported.length === 0, JSON.stringify(reported));
    }

    console.log('panneau : ouverture puis flèche');
    {
        const { win, doc, pushed, reported, clarity } = await load({});
        await wait(50); // une construction différée aurait eu lieu
        check('panneau préparé au premier appui seulement', !!doc.querySelector('.navbar_component .search-panel_component .is-preview'), 'déplacé ou aperçu retiré au chargement');
        const input = doc.getElementById('search-bar-nav');
        const home = input.parentNode;
        let blurValue = null;
        input.addEventListener('blur', () => { blurValue = input.value; });
        check('la loupe ouvre sur place', tapLoupe(win, doc) === true, 'navigation non empêchée');
        check('panneau ouvert', panelOpen(doc), 'fermé');
        check('champ déplacé dans le panneau', !!input.closest('.search-panel_component'), 'resté dans l’entête');
        check('champ sélectionné', doc.activeElement === input, doc.activeElement && doc.activeElement.tagName);
        check('entrée d’historique ajoutée', win.history.state && win.history.state.otSearch === 1, JSON.stringify(win.history.state));
        const css = [...doc.querySelectorAll('style')].map((s) => s.textContent).join('');
        check('styles sans « inset » ni « gap », avec repli vh', !/inset:/.test(css) && !/[{;]gap:/.test(css) && css.indexOf('100vh') >= 0 && css.indexOf('100vh') < css.indexOf('100dvh'), 'styles non compatibles');
        check('sans dvh, la marge sous la liste reste celle d’avant', css.includes('max-height:calc(100vh - 11rem)'), 'repli vh réduit');
        const pose = [...doc.styleSheets].flatMap((sh) => [...sh.cssRules])
            .find((r) => r.selectorText === 'html.ot-search-open #search-results' && r.style.top);
        check('liste toujours posée sous l’en-tête', pose && pose.style.top === '61px' && pose.style.getPropertyPriority('top') === 'important',
            pose ? pose.style.cssText : 'aucune règle');
        const open = events(pushed, 'search_panel_open')[0];
        check('ouverture : moitié panneau, loupe', open && open.rollout_bucket === 'panneau' && open.reason === 'loupe', JSON.stringify(open));
        check('toutes les clés présentes', open && KEYS.every((k) => k in open), open && KEYS.filter((k) => !(k in open)));
        await frames(win);
        check('contrôle à l’ouverture : rien de recouvert', events(pushed, 'search_panel_problem').length === 0, JSON.stringify(events(pushed, 'search_panel_problem')));
        type(win, input, 'angine');
        const head = doc.querySelector('.search-panel_head');
        // espacés : trois appuis rapprochés en moins de 800 ms seraient des « appuis rageurs »
        pointer(win, head, ARROW.left + 1, 30); // marge de l'en-tête, dans la zone de la flèche
        await wait(850);
        pointer(win, doc.querySelector('.search-panel_field'), ARROW.right + 3, 30); // bord gauche du champ, juste après la flèche
        await wait(850);
        pointer(win, doc.querySelector('.search-panel_clear-button'), FIELD.right + 20, 30); // croix
        await wait(1700);
        check('appuis dans le panneau près de la flèche : pas de panne', events(pushed, 'search_panel_problem').length === 0 && blocking(reported).length === 0,
            JSON.stringify(events(pushed, 'search_panel_problem')));
        const back = doc.querySelector('.search-panel_back');
        pointer(win, back, ...TAP_BACK);
        click(win, back);
        await settle();
        check('panneau fermé', !panelOpen(doc), 'ouvert');
        check('le moteur voit la recherche abandonnée', blurValue === 'angine', JSON.stringify(blurValue));
        check('champ remis dans l’entête et vidé', input.parentNode === home && input.value === '', input.value);
        check('entrée d’historique retirée', !win.history.state, JSON.stringify(win.history.state));
        const close = events(pushed, 'search_panel_close')[0];
        check('fermeture : fleche, a tapé', close && close.reason === 'fleche' && /tape/.test(close.reason_codes), JSON.stringify(close));
        check('toutes les clés présentes', close && KEYS.every((k) => k in close), close && KEYS.filter((k) => !(k in close)));
        await wait(1600);
        check('aucune alerte', reported.length === 0, JSON.stringify(reported));
        check('séance étiquetée pour les enregistrements', clarity.some((c) => c[0] === 'event' && c[1] === 'search_panel_close_fleche'), JSON.stringify(clarity));
    }

    console.log('en-tête : flèche puis champ, croix seulement avec du texte');
    {
        const { win, doc, clarity } = await load({});
        const input = doc.getElementById('search-bar-nav');
        const navClasses = input.className;
        tapLoupe(win, doc);
        const head = doc.querySelector('.search-panel_component .search-panel_head');
        const back = doc.querySelector('.search-panel_back');
        const field = doc.querySelector('.search-panel_field');
        check('flèche, à gauche du champ', back && back.querySelector('img') && back.textContent.trim() === '' && field && back.parentNode === head &&
            !!(field.compareDocumentPosition(back) & win.Node.DOCUMENT_POSITION_PRECEDING), back && back.outerHTML);
        check('flèche nommée pour les lecteurs d’écran', back && back.getAttribute('aria-label') === 'Fermer la recherche' && back.querySelector('img').getAttribute('alt') === '',
            back && back.outerHTML);
        check('pas de loupe à droite', !doc.querySelector('.search-panel_component .seaparator-nav, .search-panel_component .search-nav_separator, .search-panel_component .is-search'), 'loupe de droite présente');
        check('loupe dans le champ', !!doc.querySelector('.search-panel_field > img.search-panel_icon'), 'loupe absente');
        check('aperçu de l’invite retiré à l’ouverture', !doc.querySelector('.search-panel_component .is-preview'), 'aperçu resté');
        check('panneau posé en fin de page (au-dessus de l’entête)', doc.querySelector('.search-panel_component').parentNode === doc.body, 'resté dans l’entête');
        const clearWrap = doc.querySelector('.search-panel_clear');
        const clear = doc.querySelector('.search-panel_clear-button');
        check('champ juste avant la croix (règle :placeholder-shown)', input.nextElementSibling === clearWrap && input.placeholder === 'Rechercher',
            input.nextElementSibling && input.nextElementSibling.outerHTML);
        // jsdom n'évalue pas :placeholder-shown selon la valeur : on vérifie qu'une règle
        // « display:none » conditionnée par :placeholder-shown vise bien la croix,
        // champ vide. L'affichage avec du texte est vérifié en navigateur.
        const hides = [...doc.styleSheets].flatMap((sh) => [...sh.cssRules])
            .filter((r) => r.style && r.style.display === 'none' && /:placeholder-shown/.test(r.selectorText));
        check('croix masquée tant que le champ est vide', input.value === '' && hides.some((r) => clearWrap.matches(r.selectorText)),
            hides.map((r) => r.selectorText).join(' | ') || 'aucune règle');
        check('touche « Rechercher » du clavier', input.getAttribute('enterkeyhint') === 'search', input.getAttribute('enterkeyhint'));
        check('champ ouvert : classe du panneau seule', input.className === 'search-panel_input', input.className);
        check('en-tête = élément du Designer (classes search-panel_*)', ![...head.querySelectorAll('*')].some((e) => [...e.classList].some((c) => !/^(search-panel_|w-inline-block$|w-embed$)/.test(c))),
            [...head.querySelectorAll('*')].map((e) => e.className).join(' | '));
        type(win, input, 'hta');
        clear.focus(); // sur un vrai appareil, le bouton prend le focus
        click(win, clear);
        check('la croix vide le champ et le garde sélectionné', input.value === '' && doc.activeElement === input, input.value);
        results(doc, 3); // réponse du moteur arrivée après l'effacement
        await settle();
        check('réponse tardive : rien sous le champ effacé', !doc.getElementById('search-results'), 'résultats réaffichés');
        type(win, input, 'hta');
        results(doc, 3);
        await settle();
        check('avec du texte, les résultats restent', !!doc.getElementById('search-results'), 'résultats retirés');
        doc.getElementById('search-results').remove();
        for (const sel of ['.search-panel_icon', '.search-panel_form']) {
            clear.focus();
            click(win, doc.querySelector(sel));
            check('appui sur ' + sel + ' : le champ prend le focus', doc.activeElement === input, doc.activeElement && doc.activeElement.className);
        }
        clear.focus();
        click(win, clear);
        check('appui sur la croix : pas détourné', input.value === '', input.value);
        click(win, back);
        await settle();
        check('classes de l’entête rendues au champ', input.className === navClasses, input.className);
        check('touche du clavier rendue', !input.hasAttribute('enterkeyhint'), input.getAttribute('enterkeyhint'));
        await wait(20);
        results(doc, 2); // panneau fermé : la garde ne touche plus à rien
        await settle();
        check('panneau fermé : la garde ne retire rien', !!doc.getElementById('search-results'), 'retiré');
        check('repère de version de l’en-tête pour les enregistrements', clarity.some((c) => c[0] === 'set' && c[1] === 'recherche_entete' && c[2] === 'designer'), JSON.stringify(clarity));
    }

    console.log('panneau : bouton retour, Échap, Entrée');
    {
        let t = await load({});
        tapLoupe(t.win, t.doc);
        t.win.history.back();
        await settle();
        check('retour : panneau fermé', !panelOpen(t.doc), 'ouvert');
        check('retour : retour_telephone', (events(t.pushed, 'search_panel_close')[0] || {}).reason === 'retour_telephone', JSON.stringify(t.pushed));
        t = await load({});
        tapLoupe(t.win, t.doc);
        t.doc.dispatchEvent(new t.win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await settle();
        check('Échap : echap', !panelOpen(t.doc) && (events(t.pushed, 'search_panel_close')[0] || {}).reason === 'echap', JSON.stringify(t.pushed));
        t = await load({});
        tapLoupe(t.win, t.doc);
        let input = t.doc.getElementById('search-bar-nav');
        let engineSaw = 0; // le moteur écoute Entrée sur le champ
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') engineSaw++; });
        type(t.win, input, 'hta & grossesse');
        let ev = new t.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        input.dispatchEvent(ev);
        check('Entrée : page_resultats', (events(t.pushed, 'search_panel_close')[0] || {}).reason === 'page_resultats', JSON.stringify(t.pushed));
        check('Entrée : traitée avant le moteur (requête encodée par le panneau)', engineSaw === 0 && ev.defaultPrevented, 'moteur atteint : ' + engineSaw);
        t = await load({});
        tapLoupe(t.win, t.doc);
        input = t.doc.getElementById('search-bar-nav');
        engineSaw = 0;
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') engineSaw++; });
        ev = new t.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
        input.dispatchEvent(ev);
        check('Entrée champ vide : rien, panneau ouvert', engineSaw === 0 && ev.defaultPrevented && panelOpen(t.doc) && events(t.pushed, 'search_panel_close').length === 0, JSON.stringify(t.pushed));
        type(t.win, input, 'hta');
        const list = results(t.doc, 3);
        list.querySelector('a').classList.add('autocomplete-active'); // résultat choisi aux flèches
        input.dispatchEvent(new t.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        check('Entrée sur un résultat choisi au clavier : laissée au moteur', engineSaw === 1 && events(t.pushed, 'search_panel_close').length === 0, 'moteur : ' + engineSaw);
        ev = new t.win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: true });
        list.querySelector('a').classList.remove('autocomplete-active');
        input.dispatchEvent(ev);
        check('Entrée pendant une saisie composée : ignorée', engineSaw === 2 && panelOpen(t.doc), 'moteur : ' + engineSaw);
    }

    console.log('panneau : résultat choisi tôt');
    {
        const { win, doc, pushed } = await load({});
        tapLoupe(win, doc);
        type(win, doc.getElementById('search-bar-nav'), 'hta');
        const list = results(doc, 3);
        click(win, list.querySelector('a')); // avant le relevé différé
        const close = events(pushed, 'search_panel_close')[0];
        check('fermeture : resultat', close && close.reason === 'resultat', JSON.stringify(close));
        check('pas marqué aucun_resultat', close && !/aucun_resultat/.test(close.reason_codes), close && close.reason_codes);
    }

    console.log('panneau : passage en paysage');
    {
        const { win, doc, mq, pushed } = await load({});
        const input = doc.getElementById('search-bar-nav');
        const home = input.parentNode;
        tapLoupe(win, doc);
        type(win, input, 'angine');
        mq.matches = false;
        mq.listeners.forEach((fn) => fn({ matches: false }));
        await settle();
        check('panneau fermé', !panelOpen(doc), 'ouvert');
        check('champ dans l’entête, texte gardé', input.parentNode === home && input.value === 'angine', input.value);
        check('fermeture : rotation', (events(pushed, 'search_panel_close')[0] || {}).reason === 'rotation', JSON.stringify(pushed));
    }

    console.log('panneau : appli quittée puis reprise');
    {
        const { win, doc, pushed } = await load({});
        tapLoupe(win, doc);
        let vis = 'hidden';
        Object.defineProperty(doc, 'visibilityState', { configurable: true, get: () => vis });
        doc.dispatchEvent(new win.Event('visibilitychange'));
        vis = 'visible';
        doc.dispatchEvent(new win.Event('visibilitychange'));
        const closes = events(pushed, 'search_panel_close');
        const opens = events(pushed, 'search_panel_open');
        check('fermeture : quitte', closes[0] && closes[0].reason === 'quitte', JSON.stringify(closes));
        check('reprise sans marque de réouverture', opens[1] && opens[1].reason === 'reprise' && opens[1].reason_codes === '', JSON.stringify(opens));
    }

    console.log('retour par l’historique (Android, 1KM) : panneau ouvert mais effacé de l’écran');
    {
        const { win, doc, pushed, reported } = await load({});
        const input = doc.getElementById('search-bar-nav');
        tapLoupe(win, doc);
        type(win, input, 'ulcère');
        click(win, results(doc, 3).querySelector('a')); // résultat choisi : la fiche s'ouvre
        let vis = 'hidden';
        Object.defineProperty(doc, 'visibilityState', { configurable: true, get: () => vis });
        doc.dispatchEvent(new win.Event('visibilitychange'));
        // Constaté le 06/10 : page restaurée avec html sans « ot-search-open » et un champ de taille nulle.
        doc.documentElement.classList.remove('ot-search-open');
        doc.querySelector('.search-panel_component').classList.remove('is-open');
        vis = 'visible';
        doc.dispatchEvent(new win.Event('visibilitychange'));
        await wait(600);
        check('aucune alerte', blocking(reported).length === 0, JSON.stringify(reported));
        check('aucun problème compté', events(pushed, 'search_panel_problem').length === 0, JSON.stringify(events(pushed, 'search_panel_problem')));
        check('panneau remis à l’écran, champ dedans', panelOpen(doc) && doc.documentElement.classList.contains('ot-search-open') && !!input.closest('.search-panel_component'),
            doc.documentElement.className);
        vis = 'hidden';
        doc.dispatchEvent(new win.Event('visibilitychange'));
        const close = events(pushed, 'search_panel_close').pop();
        check('fermeture notée panneau_remis, sans faux problème', close && /panneau_remis/.test(close.reason_codes) &&
            !/controle_impossible|champ_invisible|fleche_recouverte/.test(close.reason_codes), JSON.stringify(close));
    }

    console.log('loupe touchée sur un panneau ouvert mais effacé : elle le remet');
    {
        const { win, doc, pushed, reported } = await load({});
        const input = doc.getElementById('search-bar-nav');
        tapLoupe(win, doc);
        click(win, results(doc, 2).querySelector('a')); // séance close par le résultat
        doc.documentElement.classList.remove('ot-search-open');
        doc.querySelector('.search-panel_component').classList.remove('is-open');
        input.blur();
        check('la loupe reste interceptée', tapLoupe(win, doc) === true, 'lien suivi');
        check('panneau remis, champ sélectionné', panelOpen(doc) && doc.activeElement === input, doc.activeElement && doc.activeElement.tagName);
        const opens = events(pushed, 'search_panel_open');
        check('nouvelle séance comptée', opens.length === 2 && opens[1].reason === 'loupe', JSON.stringify(opens));
        await wait(600);
        check('aucune alerte', blocking(reported).length === 0, JSON.stringify(reported));
    }

    console.log('page restaurée (pageshow) sans le panneau à l’écran : remis');
    {
        const { win, doc } = await load({});
        tapLoupe(win, doc);
        doc.documentElement.classList.remove('ot-search-open');
        doc.querySelector('.search-panel_component').classList.remove('is-open');
        win.dispatchEvent(new win.Event('pageshow'));
        check('panneau remis', panelOpen(doc) && doc.documentElement.classList.contains('ot-search-open'), doc.documentElement.className);
    }

    console.log('panneau à l’écran mais champ masqué : alerte');
    {
        const { win, doc, pushed, reported } = await load({ inputHidden: true });
        tapLoupe(win, doc);
        await frames(win);
        check('champ_invisible signalé', events(pushed, 'search_panel_problem').some((p) => p.failure_reason === 'champ_invisible'),
            JSON.stringify(events(pushed, 'search_panel_problem')));
        check('alerte bloquante', blocking(reported).some((r) => /champ_invisible/.test(r.message)), JSON.stringify(reported));
    }

    console.log('panneau masqué par la feuille de styles (combo is-open absente) : alerte, puis la loupe suit son lien');
    {
        const { win, doc, pushed, reported } = await load({ hiddenByCss: true });
        const link = doc.getElementById('logo-finder-mobile').closest('a');
        const suivi = []; // pour chaque clic sur la loupe : le lien est-il suivi ?
        link.addEventListener('click', (e) => suivi.push(!e.defaultPrevented));
        tapLoupe(win, doc);
        await wait(1600);
        check('panneau_invisible signalé', events(pushed, 'search_panel_problem').some((p) => p.failure_reason === 'panneau_invisible'),
            JSON.stringify(events(pushed, 'search_panel_problem')));
        check('alerte bloquante', blocking(reported).some((r) => /panneau_invisible/.test(r.message)), JSON.stringify(reported));
        check('panneau refermé', !panelOpen(doc), 'resté ouvert');
        check('la loupe suit son lien (page de résultats)', suivi.length === 2 && suivi[0] === false && suivi[1] === true, JSON.stringify(suivi));
        check('plus d’entrée d’historique du panneau', !(win.history.state && win.history.state.otSearch), JSON.stringify(win.history.state));
        const close = events(pushed, 'search_panel_close')[0];
        check('fermeture notée panneau_invisible', close && close.reason === 'panneau_invisible', JSON.stringify(close));
        check('nouvel appui : lien direct, panneau pas rouvert', tapLoupe(win, doc) === false && !panelOpen(doc), 'panneau rouvert');
    }

    console.log('panneau jamais peint (page pas encore affichée) : pas d’alerte');
    {
        const { win, doc, pushed, reported } = await load({ neverPainted: true });
        tapLoupe(win, doc);
        await wait(1500);
        check('aucune alerte', blocking(reported).length === 0 && events(pushed, 'search_panel_problem').length === 0, JSON.stringify(reported));
        win.history.back();
        await settle();
        const close = events(pushed, 'search_panel_close')[0];
        check('noté controle_impossible, pas panneau_remis', close && /controle_impossible/.test(close.reason_codes) && !/panneau_remis/.test(close.reason_codes),
            JSON.stringify(close));
    }

    console.log('panneau : entête modifié pendant l’ouverture');
    {
        const { win, doc } = await load({});
        const input = doc.getElementById('search-bar-nav');
        tapLoupe(win, doc);
        const reset = doc.querySelector('.html-reset-button-navbar');
        reset.parentNode.removeChild(reset);
        click(win, doc.querySelector('.search-panel_back'));
        await settle();
        check('panneau fermé quand même', !panelOpen(doc), 'resté ouvert');
        check('champ revenu dans son formulaire', !!input.closest('#wf-form-search-bar-form-mobile'), 'perdu');
    }

    console.log('retour sur l’entrée du panneau (rechargement)');
    {
        let t = await load({ state: { otSearch: 1 } });
        check('moteur branché : rouvert', panelOpen(t.doc) && (events(t.pushed, 'search_panel_open')[0] || {}).reason === 'retour', JSON.stringify(t.pushed));
        t = await load({ state: { otSearch: 1 }, engine: false });
        await wait(50);
        check('moteur absent : reste fermé', !panelOpen(t.doc), 'ouvert sans moteur');
    }

    console.log('bloqué : flèche recouverte');
    {
        const { win, doc, pushed, reported } = await load({ covered: true });
        tapLoupe(win, doc);
        await frames(win);
        const pb = events(pushed, 'search_panel_problem').map((p) => p.failure_reason);
        check('détectée à l’ouverture', pb.some((r) => /^fleche_recouverte:div\.navbar2_container/.test(r)), JSON.stringify(pb));
        check('alerte bloquante', blocking(reported).some((r) => /fleche_recouverte/.test(r.message)), JSON.stringify(reported));
    }

    console.log('page restaurée par Safari : point hors écran, puis affichée');
    {
        const { win, doc, pushed, reported } = await load({ state: { otSearch: 1 }, nullPoints: 2 });
        check('rouvert par le retour', panelOpen(doc), 'fermé');
        await wait(600);
        check('pas de recouvrement signalé', events(pushed, 'search_panel_problem').length === 0, JSON.stringify(events(pushed, 'search_panel_problem')));
        check('aucune alerte', blocking(reported).length === 0, JSON.stringify(reported));
        phoneBack(win);
        const close = events(pushed, 'search_panel_close')[0];
        check('remesuré avec succès : pas de controle_impossible', close && !/controle_impossible/.test(close.reason_codes), JSON.stringify(close));
    }

    console.log('point hors écran tout le temps');
    {
        const { win, doc, pushed, reported } = await load({ state: { otSearch: 1 }, nullPoints: Infinity });
        await wait(1500);
        check('pas de recouvrement signalé', events(pushed, 'search_panel_problem').length === 0, JSON.stringify(events(pushed, 'search_panel_problem')));
        check('aucune alerte', blocking(reported).length === 0, JSON.stringify(reported));
        phoneBack(win);
        const close = events(pushed, 'search_panel_close')[0];
        check('noté controle_impossible à la fermeture', close && /controle_impossible/.test(close.reason_codes), JSON.stringify(close));
    }

    console.log('retour dans Safari, écran décalé (clavier) : pas d’alerte');
    {
        const { win, doc, pushed, reported } = await load({ covered: true, viewport: { offsetTop: 60, scale: 1 } });
        tapLoupe(win, doc);
        await wait(1500);
        check('pas de recouvrement signalé', events(pushed, 'search_panel_problem').length === 0, JSON.stringify(events(pushed, 'search_panel_problem')));
        check('aucune alerte', blocking(reported).length === 0, JSON.stringify(reported));
        pointer(win, doc.querySelector('.navbar2_logo-link'), ...TAP_BACK);
        check('appui pendant le décalage : pas de panne', events(pushed, 'search_panel_problem').length === 0, JSON.stringify(events(pushed, 'search_panel_problem')));
        win.history.back();
        await settle();
        const close = events(pushed, 'search_panel_close')[0];
        check('noté controle_impossible à la fermeture', close && /controle_impossible/.test(close.reason_codes), JSON.stringify(close));
    }

    console.log('écran zoomé : pas d’alerte');
    {
        const { win, doc, pushed, reported } = await load({ covered: true, viewport: { offsetTop: 0, scale: 1.6 } });
        tapLoupe(win, doc);
        await wait(1500);
        check('aucune alerte', blocking(reported).length === 0 && events(pushed, 'search_panel_problem').length === 0, JSON.stringify(reported));
    }

    console.log('écran décalé puis stabilisé, flèche vraiment recouverte : alerte');
    {
        const vv = { offsetTop: 60, scale: 1 };
        const { win, doc, reported } = await load({ covered: true, viewport: vv });
        tapLoupe(win, doc);
        await frames(win);
        check('rien tant que l’écran est décalé', blocking(reported).length === 0, JSON.stringify(reported));
        vv.offsetTop = 0;
        await wait(500);
        check('signalé une fois l’écran stable', blocking(reported).some((r) => /fleche_recouverte/.test(r.message)), JSON.stringify(reported));
    }

    console.log('écran stable (offsetTop 0, échelle 1) : contrôle normal');
    {
        const { win, doc, pushed } = await load({ viewport: { offsetTop: 0, scale: 1 } });
        tapLoupe(win, doc);
        await frames(win);
        check('rien de recouvert, rien signalé', events(pushed, 'search_panel_problem').length === 0, JSON.stringify(events(pushed, 'search_panel_problem')));
        pointer(win, doc.querySelector('.navbar2_logo-link'), ...TAP_BACK);
        check('appui qui tombe sur l’entête : détecté', events(pushed, 'search_panel_problem').some((p) => /^fleche_recouverte:/.test(p.failure_reason)), JSON.stringify(events(pushed, 'search_panel_problem')));
    }

    console.log('page cachée à l’ouverture, flèche recouverte une fois affichée');
    {
        const t = await load({ covered: true, state: { otSearch: 1 }, src: 'Object.defineProperty(document, "visibilityState", { configurable: true, get: function () { return window.__vis || "hidden"; } });\n' + SRC });
        await frames(t.win);
        check('rien signalé tant que la page est cachée', blocking(t.reported).length === 0, JSON.stringify(t.reported));
        t.win.__vis = 'visible';
        await wait(500);
        check('signalé une fois affichée', blocking(t.reported).some((r) => /fleche_recouverte/.test(r.message)), JSON.stringify(t.reported));
    }

    console.log('bloqué : appui sur la flèche qui tombe sur l’entête');
    {
        const { win, doc, pushed } = await load({});
        tapLoupe(win, doc);
        pointer(win, doc.querySelector('.navbar2_logo-link'), ...TAP_BACK);
        const pb = events(pushed, 'search_panel_problem').map((p) => p.failure_reason);
        check('flèche recouverte détectée à l’appui', pb.some((r) => /^fleche_recouverte:/.test(r)), JSON.stringify(pb));
    }

    console.log('bloqué : la flèche ne ferme plus');
    {
        const { win, doc, pushed, reported } = await load({});
        tapLoupe(win, doc);
        const back = doc.querySelector('.search-panel_back');
        back.addEventListener('click', (e) => { e.stopImmediatePropagation(); e.preventDefault(); }, true);
        pointer(win, back, ...TAP_BACK);
        click(win, back);
        await wait(1700);
        check('toujours ouvert', panelOpen(doc), 'fermé');
        const pb = events(pushed, 'search_panel_problem').map((p) => p.failure_reason);
        check('fermeture_sans_effet détectée', pb.indexOf('fermeture_sans_effet') >= 0, JSON.stringify(pb));
        check('alerte bloquante', blocking(reported).some((r) => /fermeture_sans_effet/.test(r.message)), JSON.stringify(reported));
    }

    console.log('appui annulé sur la flèche (défilement)');
    {
        const { win, doc, pushed, reported } = await load({});
        tapLoupe(win, doc);
        pointer(win, doc.querySelector('.search-panel_back'), ...TAP_BACK); // pas de clic ensuite
        await wait(1700);
        check('pas de panne', events(pushed, 'search_panel_problem').length === 0 && blocking(reported).length === 0,
            JSON.stringify(events(pushed, 'search_panel_problem')));
    }

    console.log('mesure en panne');
    {
        const { win, doc, reported } = await load({ pushBroken: true });
        check('la loupe ouvre quand même', tapLoupe(win, doc) === true && panelOpen(doc), 'panneau non ouvert');
        // Une exception de mesure au milieu de l'ouverture laisserait le panneau
        // ouvert sans champ sélectionné ni entrée d'historique : le bouton retour
        // quitterait alors la page au lieu de fermer la recherche.
        check('champ sélectionné quand même', doc.activeElement === doc.getElementById('search-bar-nav'), doc.activeElement && doc.activeElement.tagName);
        check('entrée d’historique quand même', win.history.state && win.history.state.otSearch === 1, JSON.stringify(win.history.state));
        win.history.back();
        await settle();
        check('le retour ferme quand même', !panelOpen(doc), 'ouvert');
        check('la panne est signalée', reported.some((r) => /dataLayer cassé/.test(r.message)), JSON.stringify(reported));
    }

    console.log('rapporteur commun présent');
    {
        const { win, doc, sideEffects, viaReporter } = await load({ reporter: true });
        tapLoupe(win, doc);
        check('les envois passent par lui', events(viaReporter, 'search_panel_open').length === 1, JSON.stringify(viaReporter));
        check('aucune panne sans raison', sideEffects.length === 0, JSON.stringify(sideEffects));
        const t = await load({ reporter: true, pushBroken: true });
        tapLoupe(t.win, t.doc);
        check('une panne de mesure lui est confiée, le panneau s’ouvre', t.sideEffects.length > 0 && panelOpen(t.doc), JSON.stringify(t.sideEffects));
    }

    console.log(fail ? `\n${fail} échec(s)` : '\ntout est bon');
    process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
