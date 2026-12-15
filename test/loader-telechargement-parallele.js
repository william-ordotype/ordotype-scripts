#!/usr/bin/env node
/**
 * Chargeurs de l'ordonnance et du conseil patient : tous les scripts sont
 * demandés d'un coup, mais s'exécutent toujours un par un, dans l'ordre.
 *
 * Avant, chaque script attendait la fin du précédent avant d'être demandé :
 * 6 ou 7 allers-retours à la suite. Ce test vérifie trois choses :
 *   1. avant la fin du premier script, tous les autres sont déjà demandés
 *      (<link rel="preload">), avec le même mode crossorigin que le <script>,
 *      sans quoi le navigateur télécharge le fichier deux fois ;
 *   2. un script n'est inséré qu'une fois le précédent terminé ;
 *   3. si un script échoue, la chaîne s'arrête et le contenu est affiché quand
 *      même (fallbackReveal).
 *
 * Usage : node test/loader-telechargement-parallele.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const DEPOT = 'https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@abc1234/';
const COMMUNS = ['shared/embed-mode.js', 'shared/memberstack-utils.js', 'shared/error-reporter.js'];
const CHARGEURS = [
    {
        dossier: 'ordonnances',
        scripts: ['qr-code-aggregator.js', 'opacity-reveal.js', 'urgent-handler.js', 'duplicates-cleaner.js'],
        bloc: 'ordo-for-members',
    },
    {
        dossier: 'conseils-patients',
        scripts: ['opacity-reveal.js', 'html-cleaner.js', 'tracking.js'],
        bloc: 'rc-html-fcp',
    },
];

let echecs = 0;
function verifier(nom, ok, detail) {
    if (!ok) echecs++;
    console.log(`${ok ? 'ok  ' : 'ÉCHEC'} ${nom}${ok || !detail ? '' : ` : ${detail}`}`);
}
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/** Charge la page avec un réseau simulé : rien n'aboutit tant que le test ne le décide pas. */
function ouvrir(dossier, bloc) {
    const dom = new JSDOM(
        `<!doctype html><html><head><script src="${DEPOT}${dossier}/loader.js"></script></head>` +
        `<body><div class="${bloc}" style="opacity:0"></div></body></html>`,
        { url: 'https://www.ordotype.fr/', runScripts: 'outside-only', virtualConsole: new VirtualConsole() },
    );
    const w = dom.window;
    const preloads = [];
    const scripts = [];
    w.document.head.appendChild = (el) => {
        if (el.tagName === 'SCRIPT') scripts.push(el);
        else if (el.tagName === 'LINK') preloads.push(el);
        return el;
    };
    w.eval(fs.readFileSync(path.join(ROOT, dossier, 'loader.js'), 'utf8'));
    return { w, preloads, scripts, opacite: () => w.document.querySelector(`.${bloc}`).style.opacity };
}

const court = (url) => url.replace(DEPOT, '');

(async () => {
    for (const { dossier, scripts: propres, bloc } of CHARGEURS) {
        const attendus = COMMUNS.concat(propres.map((f) => `${dossier}/${f}`));

        // 1 et 2. Tout est demandé d'un coup, puis exécuté dans l'ordre.
        {
            const page = ouvrir(dossier, bloc);
            await attendre(5);
            const demandes = page.preloads.map((l) => court(l.href));
            verifier(`${dossier} : ${attendus.length} scripts demandés avant la fin du premier`,
                page.scripts.length === 1 && demandes.join() === attendus.join(), demandes.join(', ') || 'aucun');
            verifier(`${dossier} : préchargement réutilisable par le <script> (as, rel, crossorigin)`,
                page.preloads.length > 0 && page.preloads.every((l) =>
                    l.rel === 'preload' && l.as === 'script' &&
                    l.crossOrigin === page.scripts[0].crossOrigin));

            let unParUn = true;
            for (let i = 0; i < attendus.length; i++) {
                if (page.scripts.length !== i + 1) { unParUn = false; break; }
                page.scripts[i].onload();
                await attendre(5);
            }
            const executes = page.scripts.map((s) => court(s.src));
            verifier(`${dossier} : exécutés un par un, dans l'ordre`,
                unParUn && executes.join() === attendus.join(), executes.join(', '));
            verifier(`${dossier} : pas d'affichage de secours quand tout va bien`, page.opacite() === '0');
            page.w.close();
        }

        // 3. Le deuxième script échoue : arrêt et affichage de secours.
        {
            const page = ouvrir(dossier, bloc);
            await attendre(5);
            page.scripts[0].onload();
            await attendre(5);
            page.scripts[1].onerror();
            await attendre(5);
            verifier(`${dossier} : un échec arrête la chaîne`, page.scripts.length === 2, `${page.scripts.length} script(s) insérés`);
            verifier(`${dossier} : un échec affiche quand même le contenu`, page.opacite() === '1', `opacity ${page.opacite()}`);
            page.w.close();
        }
    }
    if (echecs) { console.error(`\n${echecs} échec(s)`); process.exit(1); }
    console.log('\nTéléchargement en parallèle, exécution dans l\'ordre.');
})();
