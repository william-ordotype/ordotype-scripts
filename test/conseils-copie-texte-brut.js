#!/usr/bin/env node
/**
 * Conseils patients, bouton « Copier » : la version texte brut du presse-papiers
 * garde la mise en page (un paragraphe par ligne, une ligne vide entre deux
 * paragraphes, « - » devant chaque élément de liste), pour les champs qui
 * n'acceptent que du texte. La version HTML (collage dans Word) ne change pas.
 *
 * jsdom ne met pas en page : innerText y est simulé avec la règle des sauts de
 * ligne obligatoires (2 autour d'un <p>, 1 autour d'un bloc, le plus grand
 * l'emporte), et, comme dans un navigateur, il rend le texte collé
 * (textContent) pour un élément absent de la page.
 *
 * Vérifie :
 *  - texte brut : paragraphes séparés, listes à tirets, rien du bloc #userId ;
 *  - HTML : identique à la zone copiée (pas de tiret ajouté, #userId retiré) ;
 *  - la copie posée hors écran pour la mesure est retirée de la page ;
 *  - sans innerText (vieux moteur), repli sur textContent, sans erreur.
 *
 * Usage : node test/conseils-copie-texte-brut.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'conseils-patients', 'copy-handler.js'), 'utf8');

const ZONE = '<div id="printableArea_CP"><div class="rc-html-fcp w-richtext">'
    + '<p>Premier paragraphe.</p><p>Deuxième paragraphe, avec <strong>du gras</strong>.</p>'
    + '<ul><li>Point un</li><li>Point deux</li></ul>'
    + '</div><div id="userId">mem_test</div></div>';

const BLOCS = new Set(['DIV', 'LI', 'UL', 'OL', 'TABLE', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);

// innerText simplifié : liste de morceaux de texte et de sauts obligatoires (nombres).
function innerTextSimule(racine) {
    const morceaux = [];
    (function parcourir(n) {
        if (n.nodeType === 3) { morceaux.push(n.textContent); return; }
        if (n.nodeType !== 1) return;
        if (n.style && n.style.display === 'none') return;
        if (n.tagName === 'BR') { morceaux.push('\n'); return; }
        const saut = n.tagName === 'P' ? 2 : (BLOCS.has(n.tagName) ? 1 : 0);
        if (saut) morceaux.push(saut);
        n.childNodes.forEach(parcourir);
        if (saut) morceaux.push(saut);
    })(racine);
    let texte = '';
    let attente = 0;
    for (const m of morceaux) {
        if (typeof m === 'number') { attente = Math.max(attente, m); continue; }
        if (attente && texte) texte += '\n'.repeat(attente);
        attente = 0;
        texte += m;
    }
    return texte;
}

async function copier({ avecInnerText = true } = {}) {
    const erreurs = [];
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => erreurs.push(e.message));
    const dom = new JSDOM(`<!doctype html><html><body>
        <div x-ordo-utils="toast-component-common" class="hidden"><p>Conseil patient copié</p></div>
        ${ZONE}
        <a id="copy-button" href="#">Copier</a>
    </body></html>`, { url: 'https://www.ordotype.fr/recommandations/test', runScripts: 'outside-only', virtualConsole: vc, pretendToBeVisual: true });
    const w = dom.window;
    if (avecInnerText) {
        Object.defineProperty(w.HTMLElement.prototype, 'innerText', {
            configurable: true,
            get() { return this.isConnected ? innerTextSimule(this) : this.textContent; },
        });
    }
    let ecrit = null;
    w.ClipboardItem = class { constructor(parts) { this.parts = parts; this.types = Object.keys(parts); } };
    Object.defineProperty(w.navigator, 'clipboard', {
        configurable: true,
        value: { write: async (items) => { ecrit = items; } },
    });
    const avant = w.document.body.children.length;
    w.eval(SRC);
    // Le script s'initialise au DOMContentLoaded : cliquer après.
    await new Promise((r) => (w.document.readyState === 'loading'
        ? w.document.addEventListener('DOMContentLoaded', () => setTimeout(r, 0)) : r()));
    w.document.getElementById('copy-button').click();
    await new Promise((r) => setTimeout(r, 20));
    const lire = async (type) => (ecrit ? await ecrit[0].parts[type].text() : null);
    return {
        texte: await lire('text/plain'),
        html: await lire('text/html'),
        restes: w.document.body.children.length - avant,
        erreurs,
    };
}

let echecs = 0;
function verifier(nom, ok, detail) {
    console.log(`${ok ? 'OK  ' : 'ÉCHEC'} ${nom}${ok ? '' : ` : ${detail}`}`);
    if (!ok) echecs++;
}

(async () => {
    const r = await copier();
    verifier('texte brut mis en page', r.texte === 'Premier paragraphe.\n\nDeuxième paragraphe, avec du gras.\n\n- Point un\n- Point deux',
        JSON.stringify(r.texte));
    verifier('texte brut sans le bloc #userId', r.texte !== null && !r.texte.includes('mem_test'), JSON.stringify(r.texte));
    verifier('HTML sans tiret ajouté', r.html !== null && r.html.includes('<li>Point un</li>') && !r.html.includes('- Point'), r.html);
    verifier('HTML sans le bloc #userId', r.html !== null && !r.html.includes('mem_test'), r.html);
    verifier('HTML garde le gras', r.html !== null && r.html.includes('<strong>du gras</strong>'), r.html);
    verifier('copie hors écran retirée de la page', r.restes === 0, `${r.restes} élément(s) en trop`);
    verifier('aucune erreur', r.erreurs.length === 0, r.erreurs.join(' | '));

    const sans = await copier({ avecInnerText: false });
    verifier('sans innerText : repli sur textContent', sans.texte !== null && sans.texte.startsWith('Premier paragraphe.') && sans.texte.includes('- Point deux'),
        JSON.stringify(sans.texte));
    verifier('sans innerText : copie hors écran retirée', sans.restes === 0, `${sans.restes} élément(s) en trop`);
    verifier('sans innerText : aucune erreur', sans.erreurs.length === 0, sans.erreurs.join(' | '));

    console.log(echecs ? `\n${echecs} échec(s)` : '\nTout est bon.');
    process.exit(echecs ? 1 : 0);
})();
