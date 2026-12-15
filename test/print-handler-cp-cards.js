#!/usr/bin/env node
/**
 * Ordonnances, cartes « Conseils patients » : le bouton d'impression de secours
 * d'une carte (conseil sans PDF, [data-cp-print="fallback"]) imprime le conseil
 * de cette carte seulement, avec ses QR codes. Le bouton historique
 * #print-button-cp imprime toujours tout #printableArea, sans changement.
 *
 * La page de test reprend la structure publiée par Webflow : la liste des
 * cartes, puis #printableArea (masqué par la classe hidden) avec un conseil par
 * élément et, dans chaque conseil, sa liste de QR codes. Le vrai
 * qr-code-aggregator.js tourne d'abord : il regroupe les QR codes en bas
 * (dédoublonnés, slugs exclus retirés) et masque les listes de chaque conseil.
 *
 * Vérifie :
 *  - la carte n imprime le conseil n, sa liste de QR codes visible, sous le titre de la carte ;
 *  - un QR code exclu en bas de page n'est pas imprimé, un QR code partagé l'est ;
 *  - titre de secours (name) quand titre-a-impression est vide ;
 *  - sans regroupement des QR codes, tous les QR codes du conseil sont imprimés ;
 *  - nombre de cartes différent du nombre de conseils : tout le bloc est imprimé et l'écart signalé ;
 *  - fenêtre surgissante bloquée : impression depuis un cadre caché de la page ;
 *  - #print-button-cp : même écriture qu'avant ;
 *  - chargement paresseux par loader.js : premier clic sur une carte, le script est chargé
 *    une fois, le clic rejoué sans remonter au document (un seul clic au niveau du document).
 *
 * Usage : node test/print-handler-cp-cards.js
 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ICI = path.join(__dirname, '..', 'ordonnances');
const lire = (nom) => fs.readFileSync(path.join(ICI, nom), 'utf8');
const PRINT_SRC = lire('print-handler.js');
const LOADER_SRC = lire('loader.js');
const AGG_SRC = lire('qr-code-aggregator.js');

// Carte : titre A lié à titre-a-impression, titre B lié à name ; bouton PDF si
// pdf-du-cp-ok, bouton de secours sinon. Webflow laisse l'élément masqué par
// condition dans la page avec la classe w-condition-invisible.
function carte({ titre, nom, pdf }) {
    const inv = (visible) => (visible ? '' : ' w-condition-invisible');
    return `<div role="listitem" class="cp-card w-dyn-item">
        <div class="cp-card_titles">
          <div class="cp-card_title${inv(!!titre)}">${titre || ''}</div>
          <div class="cp-card_title${inv(!titre)}">${nom}</div>
        </div>
        <a href="https://cdn.example/${nom}.pdf" target="_blank" class="cp-card_button${inv(pdf)}">PDF</a>
        <a href="#" data-cp-print="fallback" class="cp-card_button${inv(!pdf)}">Imprimer</a>
      </div>`;
}

function qr(slug) {
    return `<div role="listitem" class="w-dyn-item"><a class="qr-code-block" data-slug="${slug}" href="https://qr.example/${slug}"><img alt="QR ${slug}"></a></div>`;
}

function conseil(texte, slugs) {
    return `<div role="listitem" class="w-dyn-item">
        <div class="reco-rich-text w-richtext"><p>${texte}</p></div>
        <div class="w-dyn-list"><div role="list" class="w-dyn-items">${slugs.map(qr).join('')}</div></div>
      </div>`;
}

const CARTES = [
    { titre: 'Titre A', nom: 'nom-a', pdf: true },
    { titre: 'Titre B', nom: 'nom-b', pdf: false },
    { titre: '', nom: 'nom-c', pdf: false },
];
const CONSEILS = [
    conseil('Conseil A texte', ['qa1', 'partage']),
    conseil('Conseil B texte', ['qb1', 'partage', 'qb-exclu']),
    conseil('Conseil C texte', ['qc1']),
];

function page({ cartes = CARTES, conseils = CONSEILS } = {}) {
    return `<!doctype html><html><head></head><body>
      <div class="margin-bottom-5"><h4>Conseils patients</h4></div>
      <div class="cp-cards w-dyn-list"><div role="list" class="cp-cards_list w-dyn-items">${cartes.map(carte).join('')}</div></div>
      <div id="printableArea" class="document_card-content hidden" ms-code-skeleton="250">
        <div id="printableArea_CP" class="document_actions">
          <div id="reco-to-be-copied" class="div-block-103">
            <div class="w-dyn-list"><div role="list" class="w-dyn-items">${conseils.join('')}</div></div>
          </div>
          <div class="qr-code-fcp-div-block-wrapper">
            <div class="collection-list-wrapper-34 w-dyn-list"><div role="list" class="collection-list-13 w-dyn-items">
              <div role="listitem" class="w-dyn-item"><div class="qr-exclude-item" data-slug="qb-exclu"></div></div>
            </div></div>
          </div>
        </div>
      </div>
      <div class="margin-top margin-small"><div class="button-wrapper"><a id="print-button-cp" href="#">Imprimer tout</a></div></div>
    </body></html>`;
}

// Fenêtre d'impression simulée : garde ce qui est écrit, le titre et l'appel à print().
function fausseFenetre() {
    const f = { ecrit: '', imprime: 0, document: { title: '', close() {} }, print() { f.imprime++; } };
    f.document.write = (s) => { f.ecrit += s; };
    return f;
}

async function monter({ cartes, conseils, agregateur = true, popupBloque = false, viaLoader = false } = {}) {
    const erreurs = [];
    const vc = new VirtualConsole();
    vc.on('jsdomError', (e) => erreurs.push(e.message));
    const dom = new JSDOM(page({ cartes, conseils }), {
        url: 'https://www.ordotype.fr/ordonnances/test', runScripts: 'outside-only', virtualConsole: vc, pretendToBeVisual: true,
    });
    const w = dom.window;
    await new Promise((r) => (w.document.readyState === 'complete' ? r() : w.addEventListener('load', () => r())));

    const fenetres = [];
    w.open = () => {
        if (popupBloque) return null;
        const f = fausseFenetre();
        fenetres.push(f);
        return f;
    };
    const signalements = [];
    w.OrdoErrorReporter = { report: (ctx, err) => signalements.push(`${ctx}: ${err.message}`) };

    // Cadre d'impression : jsdom n'imprime pas et n'a pas focus(), on note ce que le cadre contient au moment du print().
    const cadres = [];
    const ajouter = w.document.body.appendChild.bind(w.document.body);
    w.document.body.appendChild = (el) => {
        const r = ajouter(el);
        if (el.tagName === 'IFRAME') {
            el.contentWindow.focus = () => {};
            el.contentWindow.print = () => {
                const d = el.contentWindow.document;
                cadres.push({ corps: d.body.innerHTML, titre: d.title });
            };
        }
        return r;
    };

    // Clics vus au niveau du document.
    const clicsDocument = [];
    w.document.addEventListener('click', (e) => clicsDocument.push(e.target));

    const chargements = [];
    if (viaLoader) {
        const ajouterTete = w.document.head.appendChild.bind(w.document.head);
        w.document.head.appendChild = (el) => {
            if (el.tagName !== 'SCRIPT') return ajouterTete(el);
            const nom = el.src.split('/').pop();
            chargements.push(nom);
            setTimeout(() => {
                if (nom === 'print-handler.js') w.eval(PRINT_SRC);
                if (nom === 'qr-code-aggregator.js' && agregateur) w.eval(AGG_SRC);
                if (el.onload) el.onload();
            }, 0);
            return el;
        };
        w.eval(LOADER_SRC);
        await new Promise((r) => setTimeout(r, 30)); // les 7 scripts chargés un par un, puis installLazyPrint()
    } else {
        if (agregateur) w.eval(AGG_SRC);
        w.eval(PRINT_SRC);
    }

    const boutons = w.document.querySelectorAll('[data-cp-print="fallback"]');
    const cliquer = async (el) => { el.click(); await new Promise((r) => setTimeout(r, 10)); };
    return { w, fenetres, cadres, signalements, erreurs, chargements, clicsDocument, boutons, cliquer };
}

let echecs = 0;
function verifier(nom, ok, detail) {
    console.log(`${ok ? 'OK  ' : 'ÉCHEC'} ${nom}${ok ? '' : ` : ${detail}`}`);
    if (!ok) echecs++;
}
const visible = (html, slug) => {
    // La liste de QR codes du conseil ne doit plus porter le display:none posé par l'agrégateur.
    const i = html.indexOf(`qr.example/${slug}`);
    return i >= 0 && !html.slice(0, i).includes('display: none');
};

(async () => {
    // 1. Carte B (2e) : conseil B seul, ses QR codes visibles, titre de la carte.
    {
        const t = await monter();
        await t.cliquer(t.boutons[1]);
        const f = t.fenetres[0];
        const html = f ? f.ecrit : '';
        verifier('carte 2 : une fenêtre ouverte et imprimée', t.fenetres.length === 1 && f.imprime === 1, `${t.fenetres.length} fenêtre(s)`);
        verifier('carte 2 : conseil B imprimé', html.includes('Conseil B texte'), html);
        verifier('carte 2 : ni le conseil A ni le C', !html.includes('Conseil A texte') && !html.includes('Conseil C texte'), html);
        verifier('carte 2 : QR code propre au conseil, visible', visible(html, 'qb1'), html);
        verifier('carte 2 : QR code partagé avec un autre conseil, gardé', html.includes('qr.example/partage'), html);
        verifier('carte 2 : QR code exclu en bas de page, retiré', !html.includes('qb-exclu'), html);
        verifier('carte 2 : page HTML complète en UTF-8', html.startsWith('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>') && html.endsWith('</body></html>'), html.slice(0, 80));
        verifier('carte 2 : titre de la carte', f && f.document.title === 'Titre B', f && f.document.title);
        verifier('carte 2 : la page elle-même garde ses listes masquées',
            Array.prototype.every.call(t.w.document.querySelectorAll('#reco-to-be-copied .w-dyn-item > .w-dyn-list'), (l) => l.style.display === 'none'), 'liste réaffichée dans la page');
        verifier('carte 2 : rien signalé, aucune erreur', t.signalements.length === 0 && t.erreurs.length === 0, [...t.signalements, ...t.erreurs].join(' | '));
    }

    // 2. Carte C (3e) : titre-a-impression vide, titre de secours name.
    {
        const t = await monter();
        await t.cliquer(t.boutons[2]);
        const f = t.fenetres[0];
        verifier('carte 3 : conseil C imprimé', f && f.ecrit.includes('Conseil C texte') && !f.ecrit.includes('Conseil B texte'), f && f.ecrit);
        verifier('carte 3 : titre de secours (name)', f && f.document.title === 'nom-c', f && f.document.title);
    }

    // 3. Agrégateur absent : les listes ne sont pas masquées, rien n'est filtré.
    {
        const t = await monter({ agregateur: false });
        await t.cliquer(t.boutons[1]);
        const html = t.fenetres[0] ? t.fenetres[0].ecrit : '';
        verifier('sans agrégateur : conseil B avec tous ses QR codes', ['qb1', 'partage', 'qb-exclu'].every((s) => html.includes(`qr.example/${s}`)), html);
    }

    // 4. Une carte de plus que de conseils : tout le bloc, écart signalé.
    {
        const t = await monter({ conseils: CONSEILS.slice(0, 2) });
        await t.cliquer(t.boutons[1]);
        const f = t.fenetres[0];
        verifier('écart : tout #printableArea imprimé', f && f.ecrit.startsWith('</head><body>') && f.ecrit.includes('Conseil A texte') && f.ecrit.includes('Conseil B texte'), f && f.ecrit.slice(0, 120));
        verifier('écart : signalé une fois, avec les nombres', t.signalements.length === 1 && t.signalements[0].includes('Carte 2 sur 3, mais 2 conseil(s)'), t.signalements.join(' | '));
    }

    // 5. Fenêtre surgissante bloquée : cadre caché.
    {
        const t = await monter({ popupBloque: true });
        await t.cliquer(t.boutons[1]);
        const c = t.cadres[0];
        verifier('fenêtre bloquée : impression depuis un cadre', t.cadres.length === 1, `${t.cadres.length} impression(s)`);
        verifier('fenêtre bloquée : le cadre contient le conseil B seul', c && c.corps.includes('Conseil B texte') && !c.corps.includes('Conseil A texte'), c && c.corps);
        verifier('fenêtre bloquée : titre de la carte', c && c.titre === 'Titre B', c && c.titre);
        const cadre = t.w.document.querySelector('iframe');
        verifier('fenêtre bloquée : cadre de taille nulle', cadre && cadre.style.width === '0px' && cadre.style.height === '0px', cadre && cadre.style.cssText);
        verifier('fenêtre bloquée : aucune erreur', t.erreurs.length === 0, t.erreurs.join(' | '));
    }

    // 6. #print-button-cp : écriture d'avant, octet pour octet.
    {
        const t = await monter();
        await t.cliquer(t.w.document.getElementById('print-button-cp'));
        const f = t.fenetres[0];
        const attendu = '</head><body>' + t.w.document.getElementById('printableArea').innerHTML + '</body></html>';
        verifier('#print-button-cp : tout le bloc, comme avant', f && f.ecrit === attendu && f.imprime === 1, f && f.ecrit.slice(0, 120));
    }

    // 7. Par loader.js : chargement au premier clic, rejeu sans remontée.
    {
        const t = await monter({ viaLoader: true });
        const avant = t.chargements.filter((n) => n === 'print-handler.js').length;
        await t.cliquer(t.boutons[1]);
        const f = t.fenetres[0];
        verifier('loader : print-handler.js absent avant le clic', avant === 0, `${avant} chargement(s)`);
        verifier('loader : chargé au premier clic, une fois', t.chargements.filter((n) => n === 'print-handler.js').length === 1, t.chargements.join(', '));
        verifier('loader : le clic rejoué imprime le conseil B', t.fenetres.length === 1 && f.ecrit.includes('Conseil B texte'), `${t.fenetres.length} fenêtre(s)`);
        verifier('loader : un seul clic vu par le document', t.clicsDocument.length === 1, `${t.clicsDocument.length} clic(s)`);
        await t.cliquer(t.boutons[2]);
        verifier('loader : 2e carte, pas de nouveau chargement', t.chargements.filter((n) => n === 'print-handler.js').length === 1, t.chargements.join(', '));
        verifier('loader : 2e carte imprime le conseil C', t.fenetres.length === 2 && t.fenetres[1].ecrit.includes('Conseil C texte'), `${t.fenetres.length} fenêtre(s)`);
        verifier('loader : aucune erreur', t.erreurs.length === 0 && t.signalements.length === 0, [...t.erreurs, ...t.signalements].join(' | '));
    }
    {
        const t = await monter({ viaLoader: true });
        await t.cliquer(t.w.document.getElementById('print-button-cp'));
        const f = t.fenetres[0];
        verifier('loader : #print-button-cp en premier, tout le bloc imprimé', t.fenetres.length === 1 && f.ecrit.startsWith('</head><body>'), `${t.fenetres.length} fenêtre(s)`);
        verifier('loader : #print-button-cp, un seul clic vu par le document', t.clicsDocument.length === 1, `${t.clicsDocument.length} clic(s)`);
        await t.cliquer(t.boutons[1]);
        verifier('loader : puis une carte, conseil B, sans rechargement',
            t.fenetres.length === 2 && t.fenetres[1].ecrit.includes('Conseil B texte') && t.chargements.filter((n) => n === 'print-handler.js').length === 1,
            `${t.fenetres.length} fenêtre(s), ${t.chargements.join(', ')}`);
    }

    console.log(echecs ? `\n${echecs} échec(s)` : '\nTout est bon.');
    process.exit(echecs ? 1 : 0);
})();
