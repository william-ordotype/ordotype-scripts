/**
 * Ordotype Paiement - Écran de paiement sur ordotype.fr
 *
 * Page Webflow /souscription, composant « Paiement ». Les textes et la mise en page se
 * modifient dans Webflow ; ce script lit la session Stripe, remplit les montants et
 * les dates, choisit la variante à montrer et place les champs de Stripe (Checkout
 * Sessions, ui_mode custom).
 *
 * L'offre arrive par sessionStorage, déposée par la page d'offre
 * (inscription-offre-speciale/paiement-integre.js) ou, après une inscription, par
 * inscription-en-cours/auto-checkout.js. Sans offre (autre appareil, onglet neuf) : le
 * serveur retrouve la page de l'offre du membre connecté ; sinon /nos-offres.
 *
 * Repli : si Stripe.js, la session ou un champ de Stripe ne se charge pas, la même
 * offre est ouverte sur la page de paiement de Stripe, et la session de cet écran est
 * fermée pour qu'une seule puisse être payée. Un membre déjà abonné ou au paiement en
 * attente retourne à la page de l'offre, qui affiche son état.
 *
 * Balisage attendu :
 * - [data-paie="…"]          élément piloté par ce script (montré, masqué, écouté)
 * - [data-paie-modele]       texte à jetons : {offre} {mois} {remise} {montant_jour}
 *                            {echeances} {date} {periode} {duree} {montant}
 *                            {date_apres} {montant_apres} {message}
 * - #paie-element-paiement, #paie-element-adresse   emplacements des champs de Stripe
 * - [data-paie="champs-iban"], [data-paie="champs-adresse"], [data-paie="mandat"]
 *                            champs de la page, masqués dans Webflow. S'ils sont là et que
 *                            le paiement se fait par prélèvement seul, ils remplacent le
 *                            formulaire de Stripe : [data-paie="champ-nom|rue|cp|ville|pays"],
 *                            messages [data-paie="vide-…"] et [data-paie="faux-iban"].
 *                            [data-paie="champ-iban"] est un cadre vide : Stripe y pose son
 *                            propre champ, la page ne voit jamais l'IBAN.
 *
 * Ne jamais écrire le secret de la session, l'IBAN ou le nom du titulaire dans une
 * adresse, un journal, une alerte ou une mesure.
 *
 * ES2019 max (cf. eslint.config.js).
 */
(function() {
  'use strict';

  if (window.OrdoPaiement) return;
  window.OrdoPaiement = true;

  const PREFIX = '[OrdoPaiement]';
  const STORAGE_KEY = 'ordo-paiement-offre';
  const OFFERS_URL = '/nos-offres';
  const SESSION_URL = 'https://checkout.ordotype.fr/.netlify/functions/create-checkout-session';
  const REPRISE_URL = 'https://checkout.ordotype.fr/.netlify/functions/reprise-paiement';
  const REPRISE_MAX_MS = 3000;
  const PAGES_DE_REPRISE = /^\/(inscription-offre-speciale\/[a-z0-9-]+|inscription-non-terminee\/(praticien|rempla)-sepa)$/;
  const ABANDON_URL = 'https://pricing.ordotype.fr/.netlify/functions/notify-webhook';
  const PANIER_URL = 'https://checkout.ordotype.fr/panier/';
  const BALISE_URL = 'https://webhooks.ordotype.fr/.netlify/functions/client-beacon';
  const STRIPE_JS = 'https://js.stripe.com/clover/stripe.js';
  // Clé publique de Stripe, la même que celle du serveur : elle permet d'afficher les
  // champs sans attendre sa réponse. Si elles diffèrent, celle du serveur est utilisée.
  const CLE_PUBLIABLE = 'pk_live_51K2AysKEPftl7d7ikrHBvUaOugdnljtnLiepcpyYAEleyKPHTwKYeN6sYZx87W2YD8f1U0czoAqpinOUsbUzZLdu00enzfCHba';
  const STRIPE_TIMEOUT_MS = 8000;
  const ATTEMPT_MAX_MS = 10000;
  const RETRIES = 2;
  const RETRY_DELAY_MS = 1000;
  const ELEMENTS_TIMEOUT_MS = 15000;
  const VALIDATION_LONGUE_MS = 45000;
  const FUSEAU = 'Europe/Paris';
  const JOURS_PAR_MOIS = 30.44;

  const racine = document.querySelector('[data-paie="ecran"]');
  if (!racine) {
    console.warn(PREFIX, 'Composant « Paiement » absent de la page');
    return;
  }

  // --- Page ---

  const $ = (nom) => racine.querySelector('[data-paie="' + nom + '"]');

  function montrer(nom, visible) {
    const el = $(nom);
    if (!el) return;
    if (visible) el.removeAttribute('hidden');
    else el.setAttribute('hidden', 'hidden');
  }

  // Espace insécable avant « : », « ? », « % », « € » : le signe ne passe jamais
  // seul à la ligne.
  const insecables = (texte) => texte.replace(/ (?=[:?!;%€»])/g, '\u00a0').replace(/« /g, '«\u00a0');

  function soignerLesTextes() {
    const parcours = document.createTreeWalker(racine, 4 /* NodeFilter.SHOW_TEXT */);
    while (parcours.nextNode()) {
      const noeud = parcours.currentNode;
      const soigne = insecables(noeud.nodeValue);
      if (soigne !== noeud.nodeValue) noeud.nodeValue = soigne;
    }
  }

  // Textes à jetons tels qu'écrits dans Webflow, gardés pour pouvoir les remplir à
  // nouveau quand la session change.
  const modeles = Array.prototype.map.call(
    racine.querySelectorAll('[data-paie-modele]'),
    (el) => ({ el, texte: el.textContent })
  );

  function remplir(valeurs) {
    modeles.forEach(({ el, texte }) => {
      // Rempli par afficherErreur, et par elle seule.
      if (texte.indexOf('{message}') !== -1) return;
      const rempli = texte.replace(/\{([a-z_]+)\}/g, (jeton, nom) => (
        valeurs[nom] === undefined || valeurs[nom] === null || valeurs[nom] === '' ? jeton : String(valeurs[nom])
      ));
      el.textContent = insecables(rempli);
    });
  }

  function visible(el) {
    return !el.closest('[hidden]');
  }

  // Montants et dates lisibles à l'écran, pour repérer un changement.
  function montantsAffiches() {
    return modeles
      .filter(({ el, texte }) => texte.indexOf('{message}') === -1 && !el.closest('[data-paie="btn"]') && visible(el))
      .map(({ el }) => el.textContent)
      .join(' | ');
  }

  // Un montant ou une date manquants ne doivent jamais s'afficher sous forme de jeton.
  function jetonsVisibles() {
    return modeles
      .filter(({ el }) => visible(el))
      .map(({ el }) => (el.textContent.match(/\{[a-z_]+\}/) || [])[0])
      .filter(Boolean);
  }

  // --- Attente : squelettes ---

  // Même classe que « Mon compte » pour la forme. La couleur est plus soutenue : ici les barres
  // sont posées sur du blanc, où celle de « Mon compte » ne se voit pas.
  const CLASSE_SQUELETTE = 'compte-v2_squelette';
  const TEINTE_SQUELETTE = 'background-color:var(--base-200);border-color:transparent;';
  // Longueurs courantes, pour des barres à la taille du texte qui les remplace. Des zéros :
  // jamais un montant plausible avant celui de la session.
  const LONGUEURS = {
    offre: 'Offre Ordotype', mois: '0', remise: '00', montant_jour: '00 €', echeances: 'en janvier et en février',
    date: '00 janvier 0000', periode: 'mois', duree: '00', montant: '00 €', date_apres: '00 janvier 0000', montant_apres: '00 €'
  };

  function pulser(el) {
    try {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      el.animate([{ opacity: 0.5 }, { opacity: 1 }, { opacity: 0.5 }], { duration: 1200, iterations: Infinity, easing: 'ease-in-out' });
    } catch (e) { /* navigateur ancien : barres fixes */ }
  }

  function barre(style, texte) {
    const el = document.createElement(texte ? 'span' : 'div');
    el.className = CLASSE_SQUELETTE;
    el.setAttribute('data-paie-squelette', '');
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = TEINTE_SQUELETTE + style;
    if (texte) el.textContent = texte;
    return el;
  }

  // Chaque texte à remplir devient une barre de sa taille, bord compris ; remplir() la remplace.
  function squelettesDesTextes() {
    remplir(LONGUEURS);
    modeles.forEach(({ el, texte }) => {
      if (texte.indexOf('{message}') !== -1 || el.closest('[data-paie="btn"]')) return;
      const trait = barre('display:inline;height:auto;margin:-1px 0;visibility:visible;color:transparent;user-select:none;'
        + '-webkit-box-decoration-break:clone;box-decoration-break:clone', el.textContent);
      el.textContent = '';
      el.appendChild(trait);
      pulser(trait);
    });
  }

  // Formulaire de Stripe tel qu'il arrive : intitulé, champ IBAN, puis les deux paragraphes
  // du mandat. L'adresse déjà connue tient dans un cadre.
  function squeletteDuFormulaire(id, dessiner) {
    const parent = document.getElementById(id);
    if (!parent) return;
    const calque = document.createElement('div');
    calque.setAttribute('data-paie-squelette', '');
    calque.setAttribute('aria-hidden', 'true');
    calque.style.cssText = 'position:absolute;top:0;right:0;bottom:0;left:0;overflow:hidden;pointer-events:none';
    dessiner((haut, hauteur, largeur) => {
      calque.appendChild(barre('position:absolute;left:0;top:' + haut + 'px;height:' + hauteur + 'px;width:' + largeur));
    }, parent.offsetHeight);
    parent.appendChild(calque);
    pulser(calque);
  }

  function dessinerLAttente() {
    squelettesDesTextes();
    squeletteDuFormulaire('paie-element-paiement', (trait, hauteur) => {
      trait(3, 14, '40px');
      trait(26, 46, '100%');
      const lignes = (haut, bas) => {
        for (let y = haut; y + 10 <= bas; y += 17) trait(y, 10, y + 27 > bas ? '45%' : '100%');
      };
      lignes(117, 183);
      lignes(205, hauteur - 4);
    });
    squeletteDuFormulaire('paie-element-adresse', (trait, hauteur) => trait(0, hauteur, '100%'));
    // Le message reste pour les lecteurs d'écran : les barres disent la même chose à l'œil.
    const attente = $('attente');
    if (attente) attente.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  }

  function retirerLeSqueletteDuFormulaire() {
    Array.prototype.forEach.call(racine.querySelectorAll('.paie_stripe > [data-paie-squelette]'), (el) => {
      el.parentNode.removeChild(el);
    });
  }

  // Rien ne viendra plus remplacer les barres : elles s'effacent sans rendre leur place.
  function effacerLesSquelettes() {
    Array.prototype.forEach.call(racine.querySelectorAll('[data-paie-squelette]'), (el) => { el.style.visibility = 'hidden'; });
  }

  // Le nom de l'offre est connu dès l'arrivée : il n'attend pas la session.
  function nommerLOffre() {
    const el = $('nom');
    if (!el || !offre.nom) return;
    el.textContent = insecables(offre.nom);
    el.style.visibility = 'visible';
  }

  // --- Mesure et alertes ---

  let offre = null;
  // Champs de la page, et seulement l'IBAN chez Stripe, à la place de son formulaire complet.
  let maison = false;

  function track(payload) {
    try {
      const complet = Object.assign({ page_location: window.location.href }, payload);
      complet.option = (offre && offre.option) || 'default';
      try {
        complet.rollout_reason = localStorage.getItem('ordo_rollout') ? 'override' : 'open';
      } catch (e) {
        complet.rollout_reason = 'open';
      }
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(complet);
    } catch (e) {
      // la mesure ne doit jamais casser la page
    }
  }

  // Compte tenu par nos serveurs, à côté de GA4 : il existe même quand la mesure est refusée
  // ou bloquée, et c'est lui que lit le contrôle qui prévient l'équipe. Anonyme : un numéro au
  // hasard par affichage (celui de paiement/garde.js), l'étape, l'offre, une cause fixe.
  const AFFICHAGE = window.OrdoPaiementAffichage || Math.random().toString(36).slice(2, 12) || '0';
  const balisesVues = {};
  function baliser(type, detail) {
    try {
      const cle = type + (detail.etape || '') + detail.cause;
      if (balisesVues[cle]) return;
      balisesVues[cle] = true;
      const ctx = Object.assign({ page: window.location.pathname, affichage: AFFICHAGE }, detail);
      if (offre) ctx.offre = offre.page.split(/[?#]/)[0].split('/').pop();
      navigator.sendBeacon(BALISE_URL, JSON.stringify({ type, ctx }));
    } catch (e) {
      // le compte ne doit jamais gêner le paiement
    }
  }

  // Un seul événement pour tout l'écran, une étape par valeur. Chaque étape compte
  // une fois par affichage, sauf le clic et l'erreur, qui peuvent se répéter.
  const BALISES = { formulaire_affiche: 'affiche', bouton_clique: 'clic', reussite: 'reussite', repli: 'repli', renvoi: 'renvoi' };
  const etapesVues = {};
  function etape(nom, extra, cause) {
    const repetable = nom === 'bouton_clique' || nom === 'erreur';
    if (etapesVues[nom] && !repetable) return;
    etapesVues[nom] = true;
    track(Object.assign({ event: 'paiement_etape', etape: nom }, extra));
    if (BALISES[nom]) baliser('PaiementEtape', { etape: BALISES[nom], cause });
  }

  function report(contexte, err, reseau) {
    console.error(PREFIX, contexte, err && err.name);
    try {
      const reporter = window.OrdoErrorReporter;
      // Module d'alerte bloqué ou pas encore là : la cause part par nos serveurs. Les
      // suggestions d'adresse sont un confort, leur panne n'empêche personne de payer.
      if (!reporter) return contexte === 'adresses' ? undefined : baliser('PaiementEnPanne', { cause: contexte });
      // Un message de Stripe peut citer le secret de la session ou la saisie : retirés.
      const e = new Error(String((err && err.message) || err).replace(/cs_(live|test)_[\w%-]+/g, 'cs_…')
        .replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}/gi, 'IBAN…'));
      e.name = (err && err.name) || 'Error';
      if (reseau && typeof reporter.reportNetwork === 'function') reporter.reportNetwork('OrdoPaiement:' + contexte, e);
      else reporter.report('OrdoPaiement:' + contexte, e);
    } catch (e) {
      // never throw from the reporting path
    }
  }

  function erreurNommee(nom, message) {
    const err = new Error(message);
    err.name = nom;
    return err;
  }

  // Stripe ne borne pas toutes ses attentes : passé le délai, c'est une panne comme une autre.
  function avantDelai(promesse, ms, quoi) {
    let minuteur;
    const limite = new Promise((resolve, reject) => {
      minuteur = setTimeout(() => reject(erreurNommee('ElementsTimeout', quoi + ': nothing after ' + ms + ' ms')), ms);
    });
    const fini = () => clearTimeout(minuteur);
    promesse.then(fini, fini);
    return Promise.race([promesse, limite]);
  }

  // --- Offre déposée par la page d'offre ---

  const cheminInterne = (valeur) => typeof valeur === 'string' && /^\/(?!\/)/.test(valeur);

  function lireOffre() {
    try {
      const lue = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
      if (!lue || lue.v !== 1 || !lue.priceId || !cheminInterne(lue.page)) return null;
      return lue;
    } catch (e) {
      return null;
    }
  }

  // `cause` : pourquoi le membre repart sans avoir vu le formulaire. Il ne voit aucun
  // message ; sans ce compte, personne ne le saurait.
  function quitter(adresse, cause) {
    if (cause) etape('renvoi', { raison: cause }, cause);
    window.location.replace(adresse);
  }

  // --- Membre ---

  function clientStripe() {
    const ms = window.OrdoMemberstack;
    if (!ms) return Promise.resolve(null);
    if (ms.stripeCustomerId || typeof ms.waitFor !== 'function') return Promise.resolve(ms.stripeCustomerId || null);
    return ms.waitFor('stripeCustomerId').then((api) => (api && api.stripeCustomerId) || null);
  }

  // Même lecture que pricing/stripe-checkout.js : le serveur exige le jeton du membre.
  function jetonDuMembre() {
    return new Promise((resolve) => {
      let essais = 0;
      (function attendre() {
        if (window.$memberstackDom) return resolve(window.$memberstackDom);
        essais += 1;
        if (essais > 50) return resolve(null);
        setTimeout(attendre, 200);
      })();
    }).then((ms) => {
      if (!ms || typeof ms.getMemberCookie !== 'function') {
        throw erreurNommee('MemberstackMissing', 'Memberstack not ready after 10 s');
      }
      return Promise.resolve().then(() => ms.getMemberCookie()).then((t) => (t ? String(t) : ''), () => '');
    }).then((jeton) => {
      if (!jeton) throw erreurNommee('MemberTokenMissing', 'No member token');
      return jeton;
    });
  }

  // Page de l'offre que le membre payait ici, retrouvée par le serveur dans sa dernière
  // session Stripe : seul moyen quand il change d'appareil. Lecture seule, et jamais plus
  // de 3 s d'attente. Même fonction dans inscription-en-cours/auto-checkout.js.
  function pageDeReprise() {
    const ms = window.OrdoMemberstack;
    if (!ms || !ms.memberId) return Promise.resolve(null);
    const chercher = jetonDuMembre()
      .then((jeton) => fetch(REPRISE_URL, { headers: { Authorization: 'Bearer ' + jeton } }))
      .then((rep) => (rep.ok ? rep.json() : null))
      .then((data) => {
        const page = data && data.page;
        return typeof page === 'string' && PAGES_DE_REPRISE.test(page) ? page : null;
      })
      .catch(() => null);
    return Promise.race([chercher, new Promise((resolve) => setTimeout(resolve, REPRISE_MAX_MS, null))]);
  }

  // --- Session Stripe ---

  function unEssai(options) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    let minuteur;
    const coupure = new Promise((resolve, reject) => {
      minuteur = setTimeout(() => {
        try { if (ctrl) ctrl.abort(); } catch (e) { /* la course suffit */ }
        reject(erreurNommee('SessionTimeout', 'No session response after ' + ATTEMPT_MAX_MS + ' ms'));
      }, ATTEMPT_MAX_MS);
    });
    const envoi = fetch(SESSION_URL, ctrl ? Object.assign({}, options, { signal: ctrl.signal }) : options);
    return Promise.race([envoi, coupure]).then((rep) => {
      clearTimeout(minuteur);
      return rep;
    }, (err) => {
      clearTimeout(minuteur);
      throw err;
    });
  }

  function avecReprise(options, restants) {
    return unEssai(options).catch((err) => {
      if (restants > 0 && (err instanceof TypeError || err.name === 'TypeError' || err.name === 'SessionTimeout')) {
        return new Promise((r) => setTimeout(r, RETRY_DELAY_MS)).then(() => avecReprise(options, restants - 1));
      }
      throw err;
    });
  }

  // Session de cet écran, dès que le serveur l'a rendue : le repli la fait fermer.
  let sessionIntegree = null;

  async function demanderSession(client, integre) {
    const corps = {
      stripeCustomerId: client,
      priceId: offre.priceId,
      couponId: offre.couponId,
      successUrl: offre.successUrl,
      cancelUrl: offre.cancelUrl,
      payment_method_types: offre.paymentMethods
    };
    const headers = { 'Content-Type': 'application/json' };
    if (integre) {
      corps.integre = offre.mode === 'carte' ? 'carte' : true;
      headers.Authorization = 'Bearer ' + await jetonDuMembre();
    } else if (sessionIntegree) {
      corps.remplace = sessionIntegree;
    }
    const rep = await avecReprise({ method: 'POST', headers, body: JSON.stringify(corps) }, RETRIES);
    const data = await rep.json().catch(() => null);
    if (rep.status === 409) return { dejaAbonne: true };
    if (!rep.ok || !data) throw erreurNommee('SessionRefused', 'Session API error: ' + rep.status);
    if (data.reason === 'currency_mismatch') {
      if (/^https:\/\/www\.ordotype\.fr\//.test(data.redirectUrl || '')) return { ailleurs: data.redirectUrl };
      throw erreurNommee('SessionRefused', 'Session API error: currency_mismatch');
    }
    if (integre) sessionIntegree = data.sessionId || null;
    return data;
  }

  // Relance des paniers abandonnés, comme shared/stripe-checkout.js. Une session intégrée n'a
  // pas d'adresse chez Stripe : celle du panier ramène à la page de l'offre.
  function signalerPanier(client, session) {
    const ms = window.OrdoMemberstack || {};
    const data = JSON.stringify({
      type: 'abandon-cart',
      timestamp: new Date().toISOString(),
      checkoutSessionId: session.sessionId,
      url: session.url || PANIER_URL + session.sessionId + '/' + offre.option,
      stripeCustomerId: client,
      memberstackUserId: ms.memberId || null,
      memberstackEmail: ms.email || null,
      option: offre.option,
      priceId: offre.priceId,
      couponId: offre.couponId,
      successUrl: offre.successUrl,
      cancelUrl: offre.cancelUrl,
      originPage: window.location.href,
      paymentMethods: offre.paymentMethods
    });
    if (navigator.sendBeacon) navigator.sendBeacon(ABANDON_URL, new Blob([data], { type: 'text/plain' }));
  }

  // --- Repli : page de paiement de Stripe ---

  let repliEnCours = false;
  async function repli(client, raison, contexte) {
    if (repliEnCours) return;
    repliEnCours = true;
    fermerLeBouton();
    racine.setAttribute('data-paie-etat', 'chargement');
    viderLesChamps();
    montrer('aide-btn', false);
    montrer('attente', false);
    montrer('attente-repli', true);
    etape('repli', { raison }, contexte);
    try {
      const session = await demanderSession(client, false);
      if (session.dejaAbonne) return quitter(offre.page, 'abonne');
      if (session.ailleurs) return quitter(session.ailleurs, 'devise');
      if (!session.url) throw erreurNommee('SessionRefused', 'Invalid session payload');
      try {
        signalerPanier(client, session);
        track({ event: 'stripe_signup_click', checkoutSessionId: session.sessionId });
      } catch (err) {
        report('panier', err);
      }
      window.location.href = session.url;
    } catch (err) {
      report('repli', err, true);
      baliser('PaiementEtape', { etape: 'echec', cause: contexte });
      track({ event: 'checkout_failed', checkout_source: 'paiement', failure_reason: err.name || 'other' });
      montrer('attente-repli', false);
      effacerLesSquelettes();
      bouton('erreur');
      afficherErreur(null);
      etape('erreur', { type_erreur: 'chargement' });
      auClic = () => window.location.reload();
    }
  }

  // --- Montants connus d'avance ---

  // Offres dont les montants ne changent pas d'un membre à l'autre : affichés dès l'arrivée,
  // puis remplacés par ceux de la session. Le bouton attend toujours la session. À tenir à
  // jour avec Stripe : un écart est corrigé à l'écran et signalé (« MontantsDifferents »).
  const OFFRES_CONNUES = {
    'price_1R2CIyKEPftl7d7iPflK6YQN|xmqd2shA': { plein: 3000, remise: 900, pourcent: 30, moisDeRemise: 13, moisOfferts: 1 },
    // Gratuites par leur code promo, sans période d'essai chez Stripe. `moisDeRemise: null` :
    // la première facture seulement.
    'price_1R2YXmKEPftl7d7i0KUuy1bP|y9oEPETj': { plein: 3000, remise: 0, pourcent: 100, moisDeRemise: null },
    'price_1REohrKEPftl7d7iemVKnl9Y|IJqN4FxB': { plein: 3000, remise: 3000, pourcent: 100, moisDeRemise: 6 }
  };

  // Même forme que la session de Stripe, pour passer par la même lecture.
  function sessionConnue() {
    const connue = OFFRES_CONNUES[offre.priceId + '|' + offre.couponId];
    if (!connue) return null;
    const somme = (unites) => ({ minorUnitsAmount: unites });
    return {
      currency: 'eur',
      minorUnitsAmountDivisor: 100,
      total: { total: somme(0) },
      discountAmounts: [{
        percentOff: connue.pourcent,
        recurring: connue.moisDeRemise ? { type: 'repeating', durationInMonths: connue.moisDeRemise } : null
      }],
      recurring: {
        interval: 'month',
        intervalCount: 1,
        dueNext: { subtotal: somme(connue.plein), discount: somme(connue.remise), total: somme(connue.plein - connue.remise) },
        trial: connue.moisOfferts
          ? { trialEnd: Math.floor(ajouterMois(new Date(), connue.moisOfferts).getTime() / 1000) }
          : null
      }
    };
  }

  function annoncer() {
    const connue = sessionConnue();
    if (!connue) return squelettesDesTextes();
    try {
      afficher(connue);
    } catch (err) {
      report('montants', err);
      return squelettesDesTextes();
    }
    bouton('pret');
    auClic = cliquerTot;
  }

  // --- Lecture de la session : montants, dates, variante ---

  function formats(session) {
    const devise = String(session.currency || 'eur').toUpperCase();
    const diviseur = session.minorUnitsAmountDivisor || 100;
    return {
      montant: (unites) => {
        const decimales = unites % diviseur === 0 ? 0 : 2;
        return new Intl.NumberFormat('fr-FR', {
          style: 'currency',
          currency: devise,
          minimumFractionDigits: decimales,
          maximumFractionDigits: decimales
        }).format(unites / diviseur);
      },
      // Espaces insécables : « 29 janvier 2027 » ne se coupe pas en fin de ligne.
      date: (instant) => new Intl.DateTimeFormat('fr-FR', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: FUSEAU
      }).format(instant).replace(/^1 /, '1er ').replace(/ /g, '\u00a0'),
      mois: (instant) => new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: FUSEAU }).format(instant)
    };
  }

  // Même jour du mois, N mois plus tard ; un 31 qui n'existe pas devient le dernier
  // jour du mois d'arrivée (règle du serveur et de Stripe).
  function ajouterMois(instant, mois) {
    const d = new Date(instant.getTime());
    const jour = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + mois);
    const dernier = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(jour, dernier));
    return d;
  }

  function enumerer(mots) {
    const avecEn = mots.map((m) => 'en ' + m);
    if (avecEn.length < 2) return avecEn.join('');
    return avecEn.slice(0, -1).join(', ') + ' et ' + avecEn[avecEn.length - 1];
  }

  // Mois gratuits d'un code promo de 100 %, arrondis à la facture entière. Stripe ne donne
  // alors aucune date : sans essai, `trial` et `billingCycleAnchor` sont vides, et la
  // « prochaine échéance » vaut 0 € tant que le code dure. 0 si le code ne s'arrête jamais.
  function moisParCodePromo(session, parPeriode) {
    const total = (session.discountAmounts || []).filter((r) => r && r.percentOff === 100)[0];
    if (!total) return 0;
    if (!total.recurring) return parPeriode;
    if (total.recurring.type !== 'repeating') return 0;
    return Math.ceil(total.recurring.durationInMonths / parPeriode) * parPeriode;
  }

  /**
   * Tout ce que l'écran affiche, tiré de la session et de rien d'autre.
   * `variante` : 'essai' (0 € aujourd'hui) ou 'payer' (un montant est dû aujourd'hui).
   */
  function lire(session, maintenant) {
    const f = formats(session);
    const du = session.total.total.minorUnitsAmount;
    const recurrent = session.recurring;
    if (!recurrent || !recurrent.dueNext) throw erreurNommee('SessionIllisible', 'Session without recurring amounts');

    const suivant = recurrent.dueNext;
    const montant = suivant.total.minorUnitsAmount;
    const parPeriode = (recurrent.interval === 'year' ? 12 : 1) * (recurrent.intervalCount || 1);

    // Plein tarif : avant remise, taxe hors prix comprise s'il y en a une.
    const brut = suivant.subtotal.minorUnitsAmount;
    const net = brut - suivant.discount.minorUnitsAmount;
    const taxe = suivant.taxExclusive ? suivant.taxExclusive.minorUnitsAmount : 0;
    const plein = taxe && net > 0 ? Math.round(brut * (1 + taxe / net)) : brut;

    const remise = (session.discountAmounts || []).filter((r) => r && r.recurring)[0] || null;
    const moisDeRemise = remise && remise.recurring.type === 'repeating' ? remise.recurring.durationInMonths : null;

    const finEssai = recurrent.trial && recurrent.trial.trialEnd ? new Date(recurrent.trial.trialEnd * 1000) : null;
    const moisGratuits = du === 0 && !finEssai ? moisParCodePromo(session, parPeriode) : 0;
    const moisOfferts = finEssai ? Math.round((finEssai - maintenant) / 86400000 / JOURS_PAR_MOIS) : moisGratuits;

    const valeurs = {
      offre: offre.nom,
      periode: recurrent.interval === 'year' ? 'an' : 'mois',
      montant_jour: f.montant(du),
      montant: f.montant(moisGratuits ? plein : montant),
      montant_apres: f.montant(plein)
    };

    if (du === 0) {
      const premier = finEssai
        || (moisGratuits ? ajouterMois(maintenant, moisGratuits) : null)
        || (suivant.billingCycleAnchor ? new Date(suivant.billingCycleAnchor * 1000) : null);
      if (!premier) throw erreurNommee('SessionIllisible', 'Session without first payment date');
      // La remise court dès l'inscription, mois offerts compris.
      const duree = moisDeRemise === null ? null : moisDeRemise - moisOfferts;
      const limitee = duree !== null && duree > 0 && plein !== montant;
      valeurs.date = f.date(premier);
      valeurs.mois = moisOfferts || null;
      if (limitee) {
        valeurs.duree = duree;
        valeurs.date_apres = f.date(ajouterMois(premier, duree));
      }
      return { variante: 'essai', valeurs, moisOfferts, limitee, suite: true, apres: limitee };
    }

    const echeances = [];
    if (moisDeRemise !== null) {
      for (let m = parPeriode; m < moisDeRemise; m += parPeriode) echeances.push(f.mois(ajouterMois(maintenant, m)));
    }
    const apres = moisDeRemise !== null;
    valeurs.mois = moisDeRemise;
    valeurs.remise = remise && remise.percentOff ? remise.percentOff : null;
    valeurs.echeances = enumerer(echeances) || null;
    if (apres) valeurs.date_apres = f.date(ajouterMois(maintenant, moisDeRemise));
    return {
      variante: 'payer',
      valeurs,
      moisOfferts: 0,
      remiseEnTitre: apres && !!valeurs.remise,
      echeances: echeances.length > 0,
      // Remise sans fin ou absence de remise : une seule ligne de plus, sans changement de prix.
      suite: !apres,
      suiteDate: suivant.billingCycleAnchor ? new Date(suivant.billingCycleAnchor * 1000) : ajouterMois(maintenant, parPeriode),
      apres
    };
  }

  let variante = 'essai';

  function afficher(session) {
    const lu = lire(session, new Date());
    variante = lu.variante;
    const essai = variante === 'essai';
    if (!essai && lu.suite) lu.valeurs.date = formats(session).date(lu.suiteDate);

    const titre = essai
      ? (lu.moisOfferts === 1 ? 'titre-un-mois' : lu.moisOfferts > 1 ? 'titre-n-mois' : 'titre-simple')
      : (lu.remiseEnTitre ? 'titre-remise' : 'titre-simple');
    ['titre-un-mois', 'titre-n-mois', 'titre-remise', 'titre-simple'].forEach((nom) => montrer(nom, nom === titre));

    montrer('detail-jour', !essai && !!lu.echeances);
    montrer('ligne-suite', lu.suite);
    montrer('detail-suite-limitee', essai && !!lu.limitee);
    montrer('detail-suite', !(essai && lu.limitee));
    montrer('ligne-apres', lu.apres);
    montrer('debit-plus-tard', essai);
    montrer('debit-aujourdhui', !essai);
    montrer('debit-suite', !essai && !!lu.echeances);

    remplir(lu.valeurs);
    const vides = jetonsVisibles();
    if (vides.length) throw erreurNommee('SessionIllisible', 'Unfilled text: ' + vides.join(' '));
    racine.setAttribute('data-paie-etat', 'pret');
  }

  // --- Bouton et erreurs ---

  let auClic = null;

  // Un bouton Webflow est un lien « # » avec role="button" : il n'a pas de `disabled`,
  // et la barre d'espace ne le déclenche pas toute seule.
  const inactif = (btn) => btn.getAttribute('aria-disabled') === 'true';

  function activer(btn, actif) {
    btn.setAttribute('aria-disabled', String(!actif));
    btn.classList.toggle('is-disabled', !actif);
  }

  function brancherBouton(nom, action) {
    const btn = $(nom);
    if (!btn) return;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!inactif(btn)) action(btn);
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key !== ' ') return;
      e.preventDefault();
      btn.click();
    });
  }

  function bouton(etat) {
    const btn = $('btn');
    const encours = etat === 'encours';
    montrer('btn-essai', etat === 'pret' && variante === 'essai');
    montrer('btn-payer', etat === 'pret' && variante === 'payer');
    montrer('btn-encours', encours);
    montrer('btn-reessayer', etat === 'erreur');
    montrer('securite', !encours);
    montrer('ne-pas-fermer', encours);
    if (!btn) return;
    activer(btn, !encours);
    if (encours) btn.setAttribute('aria-busy', 'true');
    else btn.removeAttribute('aria-busy');
  }

  // Clic avant que Stripe soit prêt : la saisie est contrôlée tout de suite, et la validation
  // part d'elle-même une fois la session lue et ses montants comparés (cf. `demarrer`).
  let clicEnAttente = false;

  function cliquerTot() {
    if (!lireLaSaisie()) {
      etape('bouton_clique');
      etape('erreur', { type_erreur: 'champ', code_erreur: 'aucun' });
      return;
    }
    clicEnAttente = true;
    bouton('encours');
  }

  function fermerLeBouton() {
    auClic = null;
    if (clicEnAttente) bouton('pret');
    clicEnAttente = false;
    if ($('btn')) activer($('btn'), false);
  }

  // `message` : refus de Stripe, déjà en français. Sans message : panne de réseau.
  function afficherErreur(message) {
    const texte = message ? String(message).trim().replace(/([^.!?])$/, '$1.') : '';
    modeles.forEach(({ el, texte: modele }) => {
      if (modele.indexOf('{message}') !== -1) el.textContent = insecables(modele.replace('{message}', () => texte));
    });
    montrer('erreur-refus', !!texte);
    montrer('erreur-reseau', !texte);
    montrer('erreur', true);
    const el = $('erreur');
    if (!el) return;
    const place = el.getBoundingClientRect();
    if (place.top < 0 || place.bottom > window.innerHeight) defilerJusqua(place.top);
  }

  // `haut` : distance de l'élément au haut de l'écran.
  function defilerJusqua(haut) {
    const calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: Math.max(0, window.pageYOffset + haut - 16), behavior: calme ? 'auto' : 'smooth' });
  }

  // --- Champs de Stripe ---

  // Valeurs du design system d'Ordotype : les champs sont dans une iframe de Stripe,
  // qui ne voit pas les styles de la page.
  const POLICE = 'https://webflow-files-prod.global.ssl.fastly.net/604b9ac88b080efc7ce802bd/fonts/';
  const APPARENCE = {
    theme: 'stripe',
    labels: 'above',
    variables: {
      colorPrimary: '#3454f6',
      colorText: '#0c0e16',
      colorTextSecondary: '#565862',
      colorDanger: '#b42318',
      colorBackground: '#ffffff',
      fontFamily: 'Inter, Arial, sans-serif',
      fontSizeBase: '16px',
      borderRadius: '4px',
      gridRowSpacing: '16px',
      gridColumnSpacing: '16px'
    },
    rules: {
      '.Label': { fontSize: '14px', lineHeight: '20px', fontWeight: '500', color: '#0c0e16', marginBottom: '6px' },
      '.Input': { border: '1px solid #9a9ca5', boxShadow: 'none', padding: '12px', lineHeight: '20px' },
      '.Input:focus': { border: '1px solid #3454f6', boxShadow: '0 0 0 1px #3454f6' },
      '.Input--invalid': { border: '1px solid #c0281c', boxShadow: '0 0 0 1px #c0281c', color: '#0c0e16' },
      '.Error': { fontSize: '14px', lineHeight: '20px', color: '#b42318' },
      '.TermsText': { fontSize: '12px', lineHeight: '17px', color: '#565862' }
    }
  };
  // `swap` : l'exemple d'IBAN s'affiche tout de suite, sans attendre la police.
  const POLICES = [
    { family: 'Inter', display: 'swap', weight: '400', src: 'url(' + POLICE + '6af301c295b67cc75f93220f-inter-v20-latin-exta-regular.woff2)' },
    { family: 'Inter', display: 'swap', weight: '500', src: 'url(' + POLICE + '6af301cf04510f93ebdfcb61-inter-v20-latin-exta-500.woff2)' }
  ];

  function chargerStripe() {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const minuteur = setTimeout(() => {
        reject(erreurNommee('StripeJsTimeout', 'Stripe.js not loaded after ' + STRIPE_TIMEOUT_MS + ' ms'));
      }, STRIPE_TIMEOUT_MS);
      script.src = STRIPE_JS;
      script.onload = () => {
        clearTimeout(minuteur);
        if (typeof window.Stripe === 'function') resolve(window.Stripe);
        else reject(erreurNommee('StripeJsMissing', 'Stripe.js loaded without window.Stripe'));
      };
      script.onerror = () => {
        clearTimeout(minuteur);
        reject(erreurNommee('StripeJsBlocked', 'Failed to load: ' + STRIPE_JS));
      };
      document.head.appendChild(script);
    });
  }

  const emplacements = {};

  // Place gardée pendant le chargement, pour que la page ne saute pas à l'arrivée des
  // champs. Hauteurs relevées sur le formulaire : IBAN et mandat SEPA, puis l'adresse
  // déjà connue. Elle est rendue ensuite : la carte ou une autre adresse prennent la leur.
  const PLACES = {
    'paie-element-paiement': (largeur) => (largeur < 340 ? 474 : largeur < 400 ? 423 : 389),
    'paie-element-adresse': () => 96
  };

  function reserverLaPlace(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.height = PLACES[id](el.offsetWidth) + 'px';
    el.style.overflow = 'hidden';
  }

  function rendreLaPlace(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.height = '';
    el.style.overflow = '';
  }

  // Stripe annonce un champ prêt, puis change encore sa hauteur : une seconde environ pour
  // le paiement (relevé : 765 px, puis 431), 0,3 s pour l'adresse (256 px, puis 104).
  function rendreUneFoisStable(id, calme) {
    const debut = Date.now();
    let derniere = null;
    let depuis = debut;
    const minuteur = setInterval(() => {
      const taille = emplacements[id] ? emplacements[id].offsetHeight : 0;
      if (taille !== derniere) {
        derniere = taille;
        depuis = Date.now();
      }
      if (Date.now() - depuis < calme && Date.now() - debut < 3000) return;
      clearInterval(minuteur);
      rendreLaPlace(id);
    }, 50);
  }

  // Le champ va dans un bloc à lui : l'emplacement porte aussi le message d'attente.
  // Il reste replié (et non `display: none`, qui empêcherait Stripe de le mesurer)
  // jusqu'à ce que tous les champs soient prêts.
  function placer(element, id) {
    const parent = document.getElementById(id);
    if (!parent) throw erreurNommee('EmplacementAbsent', 'Missing #' + id);
    const bloc = document.createElement('div');
    bloc.style.height = '0';
    bloc.style.overflow = 'hidden';
    parent.appendChild(bloc);
    emplacements[id] = bloc;
    element.mount(bloc);
  }

  function deplierLesChamps() {
    Object.keys(emplacements).forEach((id) => {
      emplacements[id].style.height = '';
      emplacements[id].style.overflow = '';
    });
    montrer('attente', false);
    retirerLeSqueletteDuFormulaire();
    rendreUneFoisStable('paie-element-adresse', 300);
    rendreUneFoisStable('paie-element-paiement', 1000);
  }

  function retirerLesChamps() {
    Object.keys(emplacements).forEach((id) => {
      if (emplacements[id].parentNode) emplacements[id].parentNode.removeChild(emplacements[id]);
      delete emplacements[id];
    });
  }

  function viderLesChamps() {
    Object.keys(PLACES).forEach(rendreLaPlace);
    retirerLeSqueletteDuFormulaire();
    retirerLesChamps();
    if (maison) {
      retirerLIban();
      retirerNosChamps();
    }
    montrer('groupe-adresse', false);
  }

  // Moyen de paiement rempli ou non, d'après Stripe : dit quel bloc est à corriger.
  let paiementComplet = false;

  // Stripe écrit l'erreur sous le champ. Sur téléphone, le champ est au-dessus de l'écran
  // quand on touche le bouton : sans ce défilement, rien ne semblerait se passer.
  function montrerLeChampACorriger() {
    const el = document.getElementById(paiementComplet ? 'paie-element-adresse' : 'paie-element-paiement');
    if (el) ramenerALEcran(el.parentNode);
  }

  function ramenerALEcran(el) {
    const haut = el.getBoundingClientRect().top;
    if (haut >= 0 && haut < window.innerHeight / 2) return;
    defilerJusqua(haut);
  }

  function monterLesChamps(checkout) {
    return new Promise((resolve, reject) => {
      const echec = (e) => {
        reject(erreurNommee('ElementsLoadError', ((e && e.error && e.error.message) || 'Payment fields failed to load')));
      };

      let attendus = 2;
      const pret = () => {
        attendus -= 1;
        if (attendus === 0) resolve();
      };

      const paiement = checkout.createPaymentElement({
        layout: { type: 'tabs', defaultCollapsed: false },
        wallets: { applePay: 'never', googlePay: 'never', link: 'never' }
      });
      paiement.on('ready', pret);
      paiement.on('loaderror', echec);
      paiement.on('change', (e) => {
        const carte = !!(e.value && e.value.type === 'card');
        const moyen = carte ? 'carte' : 'iban';
        paiementComplet = !!e.complete;
        montrer('aide-btn', !carte);
        if (carte) fermerAide();
        if (!e.empty) etape(carte ? 'carte_commencee' : 'iban_commence', { moyen });
        if (e.complete) etape(carte ? 'carte_complete' : 'iban_complet', { moyen });
      });
      placer(paiement, 'paie-element-paiement');

      const adresse = checkout.createBillingAddressElement({ fields: { phone: 'never' } });
      adresse.on('ready', pret);
      adresse.on('loaderror', echec);
      placer(adresse, 'paie-element-adresse');
    });
  }

  // Le délai part de la session lue : avant, les champs attendent encore le serveur.
  function attendreLesChamps(champs) {
    let minuteur;
    const coupure = new Promise((resolve, reject) => {
      minuteur = setTimeout(() => {
        reject(erreurNommee('ElementsTimeout', 'Payment fields not ready after ' + ELEMENTS_TIMEOUT_MS + ' ms'));
      }, ELEMENTS_TIMEOUT_MS);
    });
    const arreter = () => clearTimeout(minuteur);
    champs.then(arreter, arreter);
    return Promise.race([champs, coupure]);
  }

  let sessionLue = false;

  // Champs posés avant la réponse du serveur : `secret` est une promesse, Stripe charge
  // ses champs pendant ce temps et lit la session dès qu'elle arrive.
  function poserLeFormulaire(StripeJs, cle, secret) {
    const stripe = StripeJs(cle, { locale: 'fr' });
    // En premier : c'est le seul champ que le membre attend.
    const iban = maison ? monterLIban(stripe) : null;
    const checkout = stripe.initCheckout({
      clientSecret: secret,
      elementsOptions: { appearance: APPARENCE, fonts: POLICES, loader: 'auto' }
    });
    // Stripe annonce aussi la première lecture de la session : `demarrer` s'en charge, pour
    // la comparer aux montants connus d'avance.
    checkout.on('change', (session) => {
      if (!sessionLue || repliEnCours || terminee(session)) return;
      try {
        afficher(session);
      } catch (err) {
        report('session-change', err);
      }
    });
    const champs = iban || monterLesChamps(checkout);
    champs.catch(() => { /* lu plus tard, par attendreLesChamps */ });
    return { stripe, checkout, champs };
  }

  // --- Champ IBAN de Stripe, seul ---

  // L'IBAN se tape chez Stripe, dans son iframe : la page sait si le champ est vide ou complet,
  // jamais ce qu'il contient. Le cadre, l'étiquette et les messages sont ceux de la page.
  // L'iframe n'hérite de rien : la taille du texte et la hauteur du champ, qui suivent la
  // largeur de la fenêtre, sont lues sur le champ voisin.
  function styleDeLIban() {
    const cadre = getComputedStyle(champ('iban'));
    const somme = (...noms) => noms.reduce((total, nom) => total + (parseFloat(cadre[nom]) || 0), 0);
    const taille = parseFloat(getComputedStyle(champ('nom')).fontSize) || 16;
    const haut = (champ('nom').offsetHeight || somme('minHeight')) - somme('paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth');
    const large = champ('iban').clientWidth - somme('paddingLeft', 'paddingRight');
    // Un IBAN français entier tient dans un cadre étroit, comme sur un téléphone de 375 px, à
    // condition de resserrer les lettres ; l'exemple, tout en zéros, est plus large.
    const serre = large < 20 * taille;
    return {
      base: {
        color: '#0c0e16', fontFamily: 'Inter, Arial, sans-serif', fontSize: taille + 'px',
        letterSpacing: serre ? '-0.025em' : '0em', lineHeight: (haut > taille ? haut : 30) + 'px',
        '::placeholder': { color: '#6d6e73', letterSpacing: serre ? '-0.05em' : '0em' }
      },
      invalid: { color: '#0c0e16' }
    };
  }
  const IBAN_VIDE = { empty: true, complete: false };
  let champIban = null;
  let styleIban = '';
  let etatIban = IBAN_VIDE;
  let ibanPret = false;

  function viderLeCadre() {
    const cadre = champ('iban');
    cadre.textContent = '';
    const trait = barre('position:absolute;left:.75rem;top:50%;width:55%;height:1rem;margin-top:-.5rem');
    cadre.appendChild(trait);
    pulser(trait);
  }

  function preparerLIban() {
    const cadre = champ('iban');
    viderLeCadre();
    // L'étiquette et les bords du cadre ne font pas partie du champ de Stripe.
    const etiquette = cadre.parentNode.querySelector('label');
    [cadre, etiquette].forEach((el) => {
      if (el) el.addEventListener('click', () => { if (champIban) champIban.focus(); });
    });
    let minuteur = null;
    window.addEventListener('resize', () => {
      clearTimeout(minuteur);
      minuteur = setTimeout(ajusterLIban, 150);
    });
  }

  function ajusterLIban() {
    if (!champIban) return;
    const style = styleDeLIban();
    if (JSON.stringify(style) === styleIban) return;
    styleIban = JSON.stringify(style);
    champIban.update({ style });
  }

  function monterLIban(stripe) {
    return new Promise((resolve, reject) => {
      const cadre = champ('iban');
      const style = styleDeLIban();
      styleIban = JSON.stringify(style);
      const element = stripe.elements({ locale: 'fr', fonts: POLICES }).create('iban', {
        supportedCountries: ['SEPA'], placeholderCountry: 'FR', hideIcon: true, style
      });
      const bloc = document.createElement('div');
      cadre.appendChild(bloc);
      champIban = element;
      let choisi = false;
      const border = () => {
        if (!cadre.hasAttribute('aria-invalid')) cadre.style.borderColor = choisi ? 'var(--_theme---border--accent)' : '';
      };
      element.on('ready', () => {
        const attente = cadre.querySelector('[data-paie-squelette]');
        if (attente) cadre.removeChild(attente);
        ibanPret = true;
        resolve();
      });
      element.on('loaderror', (e) => {
        reject(erreurNommee('ElementsLoadError', (e && e.error && e.error.message) || 'IBAN field failed to load'));
      });
      element.on('change', (e) => {
        etatIban = e;
        signalerLeChamp('iban', null);
        border();
        if (!e.empty) etape('iban_commence', { moyen: 'iban' });
        if (e.complete) etape('iban_complet', { moyen: 'iban' });
      });
      element.on('focus', () => {
        choisi = true;
        border();
      });
      // En quittant le champ, seul un IBAN faux est signalé : un champ vide ne l'est qu'au clic.
      element.on('blur', () => {
        choisi = false;
        border();
        if (defautDuChamp('iban') === 'faux') signalerLeChamp('iban', 'faux');
      });
      element.mount(bloc);
    });
  }

  function retirerLIban() {
    if (!champIban) return;
    champIban.destroy();
    champIban = null;
    etatIban = IBAN_VIDE;
    ibanPret = false;
    viderLeCadre();
  }

  // --- Champs de la page : titulaire et adresse ---

  // Ils s'affichent avec la page, sans attendre Stripe.js. L'IBAN n'en fait pas partie : il
  // reste dans un champ de Stripe.
  const CHAMPS = ['nom', 'rue', 'cp', 'ville', 'pays'];
  const NOS_BLOCS = ['champs-iban', 'champs-adresse', 'mandat'];
  const champ = (nom) => $('champ-' + nom);
  const saisi = (nom) => champ(nom).value.trim();

  // France et outre-mer d'abord, puis tous les pays acceptés par Stripe, par ordre alphabétique :
  // un compte en euros peut appartenir à quelqu'un qui vit ailleurs.
  const PAYS_DE_TETE = 'FR GP MQ GF RE YT PM BL MF NC PF WF MC'.split(' ');
  const AUTRES_PAYS = ('AC AD AE AF AG AI AL AM AO AQ AR AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BM BN BO BQ BR BS BT BV '
    + 'BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CV CW CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FO GA GB '
    + 'GD GE GG GH GI GL GM GN GQ GR GS GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IS IT JE JM JO JP KE KG KH KI KM '
    + 'KN KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MD ME MG MK ML MM MN MO MR MS MT MU MV MW MX MY MZ NA NE NG NI '
    + 'NL NO NP NR NU NZ OM PA PE PG PH PK PL PN PR PS PT PY QA RO RS RU RW SA SB SC SE SG SH SI SJ SK SL SM SN SO SR SS '
    + 'ST SV SX SZ TA TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VN VU WS XK YE ZA ZM ZW').split(' ');

  function champsDeLaPage() {
    return !!$('champs-iban') && !!$('champs-adresse') && ['iban'].concat(CHAMPS).every((nom) => !!champ(nom))
      && !!(window.Intl && Intl.DisplayNames);
  }

  // Webflow n'ouvre pas les choix d'une liste à ses outils : ils sont posés ici.
  function remplirLesPays() {
    const noms = new Intl.DisplayNames(['fr'], { type: 'region' });
    const choix = (code) => new Option(noms.of(code), code);
    const autres = AUTRES_PAYS.map(choix).sort((a, b) => a.text.localeCompare(b.text, 'fr'));
    const liste = champ('pays');
    liste.textContent = '';
    PAYS_DE_TETE.map(choix).concat(autres).forEach((option) => liste.appendChild(option));
    liste.value = 'FR';
  }

  // `defaut` : null, « vide » ou « faux ». Les messages sont écrits dans Webflow.
  function signalerLeChamp(nom, defaut) {
    const el = champ(nom);
    ['vide', 'faux'].forEach((type) => montrer(type + '-' + nom, defaut === type));
    const message = defaut && $(defaut + '-' + nom);
    el.style.borderColor = defaut ? 'var(--_theme---text--error)' : '';
    if (!defaut) {
      el.removeAttribute('aria-invalid');
      el.removeAttribute('aria-describedby');
      return;
    }
    el.setAttribute('aria-invalid', 'true');
    if (!message) return;
    if (!message.id) message.id = 'paie-' + defaut + '-' + nom;
    el.setAttribute('aria-describedby', message.id);
  }

  function defautDuChamp(nom) {
    if (nom !== 'iban') return saisi(nom) ? null : 'vide';
    return etatIban.empty ? 'vide' : etatIban.complete ? null : 'faux';
  }

  // Saisie complète, ou null : le premier champ à corriger est alors montré. Un champ IBAN pas
  // encore affiché n'est pas reproché au membre : la validation, plus tard, le relit.
  function lireLaSaisie() {
    // Adresse tapée sans choisir de suggestion : les champs s'ouvrent, déjà remplis de ce qui
    // en a été compris, et le membre la relit une fois.
    const aRelire = enRecherche && !!saisi('rue') && !adresseEnRecherche();
    if (aRelire) ouvrirLaMain('adresse_main');
    const visibles = enRecherche ? ['nom', 'rue'] : CHAMPS;
    const fautifs = (ibanPret ? ['iban'] : []).concat(visibles).filter((nom) => {
      const defaut = defautDuChamp(nom);
      signalerLeChamp(nom, defaut);
      return !!defaut;
    });
    if (fautifs.length) {
      montrerNotreChamp(fautifs[0]);
      return null;
    }
    if (aRelire) {
      signalerLeChamp('rue', 'faux');
      montrerNotreChamp('rue');
      return null;
    }
    return { nom: saisi('nom'), adresse: enRecherche ? adresseEnRecherche() : adresseDesChamps() };
  }

  function montrerNotreChamp(nom) {
    if (nom === 'iban') champIban.focus();
    else champ(nom).focus({ preventScroll: true });
    ramenerALEcran(champ(nom).parentNode);
  }

  // Ce qui est tapé ici ne va qu'à Stripe : les autres scripts de la page ne reçoivent pas la
  // frappe, les enregistreurs d'écran la masquent, et le formulaire Webflow ne s'envoie
  // jamais (sans noms de champs, un envoi serait vide). La touche Entrée, dans le champ de
  // Stripe, demande cet envoi : elle vaut un clic sur le bouton.
  function isoler(bloc) {
    bloc.setAttribute('data-clarity-mask', 'true');
    ['input', 'change', 'keydown', 'keypress', 'keyup', 'paste', 'submit'].forEach((type) => {
      bloc.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type !== 'submit') return;
        e.preventDefault();
        cliquerLeBouton();
      });
    });
  }

  function cliquerLeBouton() {
    const btn = $('btn');
    if (btn) btn.click();
  }

  function poserNosChamps() {
    ['champs-iban', 'champs-adresse'].forEach((nom) => isoler($(nom)));
    CHAMPS.forEach((nom) => {
      const el = champ(nom);
      el.removeAttribute('name');
      el.removeAttribute('data-name');
      const etiquette = el.parentNode.querySelector('label');
      if (etiquette) etiquette.htmlFor = el.id;
      el.addEventListener('keydown', (e) => {
        if (nom === 'rue' && toucheDeLaListe(e)) return e.preventDefault();
        if (e.key !== 'Enter' || e.isComposing || nom === 'pays') return;
        e.preventDefault();
        cliquerLeBouton();
      });
      el.addEventListener('input', () => signalerLeChamp(nom, null));
    });
    remplirLesPays();
    preparerLAdresse();
    preparerLIban();

    Object.keys(PLACES).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.setAttribute('hidden', 'hidden');
    });
    NOS_BLOCS.forEach((nom) => montrer(nom, true));
  }

  // Écran de la carte, ou navigateur trop ancien pour nos champs : la page peut arriver avec
  // eux déjà affichés, ils laissent la place au formulaire de Stripe.
  function laisserLaPlaceAStripe() {
    NOS_BLOCS.forEach((nom) => montrer(nom, false));
    Object.keys(PLACES).forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.removeAttribute('hidden');
      reserverLaPlace(id);
    });
  }

  // Le nom du membre est proposé ; le titulaire du compte peut être quelqu'un d'autre.
  function proposerLeNom() {
    const connus = (window.OrdoMemberstack && window.OrdoMemberstack.customFields) || {};
    const el = champ('nom');
    if (el.value || document.activeElement === el) return;
    el.value = [connus.prnom, connus.nom].filter(Boolean).join(' ').trim();
  }

  // Page de Stripe à la place : la saisie est effacée, le message d'attente revient.
  function retirerNosChamps() {
    oublierLaRecherche();
    CHAMPS.forEach((nom) => { if (nom !== 'pays') champ(nom).value = ''; });
    NOS_BLOCS.forEach((nom) => montrer(nom, false));
    const el = document.getElementById('paie-element-paiement');
    if (el) el.removeAttribute('hidden');
  }

  // --- Adresse : un seul champ, avec suggestions ---

  // Service public d'adresses (Géoplateforme de l'IGN), sans clé. Il ne reçoit que le texte de
  // ce champ. Le code postal, la ville et le pays ne s'affichent que pour une saisie à la main.
  const ADRESSES_URL = 'https://data.geopf.fr/geocodage/search?index=address&autocomplete=1&limit=5&q=';
  const ADRESSES_MAX_MS = 2500;
  const FRAPPE_MS = 180;
  const LETTRES_MIN = 4;
  // En dessous, le service propose une rue qui ressemble de loin à celle qui est tapée.
  const SCORE_MIN = 0.5;
  // Stripe attend le code du territoire, pas « FR » : lu au début du code de la commune.
  const TERRITOIRES = { 971: 'GP', 972: 'MQ', 973: 'GF', 974: 'RE', 975: 'PM', 976: 'YT', 977: 'BL', 978: 'MF', 986: 'WF', 987: 'PF', 988: 'NC' };

  let enRecherche = false;
  // Dernière adresse choisie, reconnue ou déjà connue : { texte (celui du champ), adresse }.
  let retenue = null;
  let connue = null;
  let modeleSuggestion = null;
  let suggestions = [];
  let active = -1;
  let recherche = 0;
  let enCours = false;
  let minuteurFrappe = null;
  let pannes = 0;

  const enUneLigne = (a) => a.line1 + ', ' + a.postal_code + ' ' + a.city;
  const simplifier = (texte) => texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ').replace(/\bsaint(e?)\b/g, 'st$1').trim();

  function preparerLAdresse() {
    // Adresse connue arrivée pendant que le membre était dans ces champs : à sa sortie.
    $('champs-adresse').addEventListener('focusout', () => setTimeout(() => { if (connue) proposerLAdresse(connue); }));

    const utiles = ['suggestions', 'suggestion', 'suggestion-rue', 'suggestion-ville', 'bloc-ville', 'bloc-pays', 'adresse-main'];
    if (!utiles.every((nom) => !!$(nom))) {
      montrer('bloc-ville', true);
      montrer('bloc-pays', true);
      return;
    }
    modeleSuggestion = $('suggestion');
    modeleSuggestion.remove();
    enRecherche = true;
    montrer('bloc-ville', false);
    montrer('bloc-pays', false);
    montrer('adresse-main', true);

    const el = champ('rue');
    const liste = $('suggestions');
    if (!liste.id) liste.id = 'paie-suggestions';
    liste.setAttribute('role', 'listbox');
    liste.setAttribute('aria-label', 'Adresses proposées');
    el.setAttribute('role', 'combobox');
    el.setAttribute('aria-autocomplete', 'list');
    el.setAttribute('aria-controls', liste.id);
    el.setAttribute('aria-expanded', 'false');
    el.placeholder = el.getAttribute('data-paie-indice') || '';

    el.addEventListener('input', chercherBientot);
    el.addEventListener('focus', () => { if (enRecherche && saisi('rue') && !adresseEnRecherche()) montrerLaListe(); });
    // Fermer le clavier du téléphone fait perdre le focus sans rien toucher : la liste reste.
    ['pointerdown', 'focusin'].forEach((type) => document.addEventListener(type, (e) => {
      if (enRecherche && e.target !== el && !liste.contains(e.target)) quitterLaRue();
    }));
    // Le navigateur ou un gestionnaire de mots de passe a rempli les champs cachés.
    ['cp', 'ville'].forEach((nom) => champ(nom).addEventListener('input', () => {
      if (saisi(nom)) ouvrirLaMain('adresse_main');
    }));
    brancherBouton('adresse-main', () => {
      ouvrirLaMain('adresse_main');
      champ(saisi('rue') ? 'cp' : 'rue').focus();
    });
  }

  function oublierLaRecherche() {
    connue = null;
    clearTimeout(minuteurFrappe);
    recherche += 1;
    enCours = false;
    suggestions = [];
    fermerLaListe();
  }

  // Adresse complète d'après le seul champ visible, ou null. Un complément ajouté devant la
  // ville (« bâtiment B ») garde l'adresse choisie.
  function adresseEnRecherche() {
    const texte = saisi('rue');
    if (!retenue || !texte) return null;
    if (texte === retenue.texte) return retenue.adresse;
    const { postal_code, city, country } = retenue.adresse;
    const fin = ', ' + postal_code + ' ' + city;
    const line1 = texte.endsWith(fin) ? texte.slice(0, -fin.length).trim() : '';
    return line1 ? { line1, postal_code, city, country } : null;
  }

  // La seconde ligne d'une adresse déjà connue n'est pas affichée : elle est gardée tant que
  // le reste ne change pas.
  function adresseDesChamps() {
    const lue = { line1: saisi('rue'), postal_code: saisi('cp'), city: saisi('ville'), country: saisi('pays') };
    const inchangee = !!retenue && Object.keys(lue).every((cle) => lue[cle] === retenue.adresse[cle]);
    return inchangee ? retenue.adresse : lue;
  }

  // « 12 rue de la Paix 75002 Paris », tapé d'une traite.
  function decouper(texte) {
    const m = texte.match(/^(.*[^\s,])[\s,]+(\d{5})[\s,]+([^\s\d,].*)$/);
    return m && { line1: m[1], postal_code: m[2], city: m[3] };
  }

  function retenir(adresse) {
    retenue = { texte: enUneLigne(adresse), adresse };
    champ('rue').value = retenue.texte;
    signalerLeChamp('rue', null);
  }

  function remplirLesChamps(adresse) {
    champ('rue').value = adresse.line1;
    if (!saisi('cp')) champ('cp').value = adresse.postal_code;
    if (!saisi('ville')) champ('ville').value = adresse.city;
    if (adresse.country) champ('pays').value = adresse.country;
  }

  // Adresse que Stripe a déjà pour ce membre. Elle ne remplace jamais une saisie.
  function proposerLAdresse(adresse) {
    connue = null;
    if (!adresse || ['line1', 'postal_code', 'city', 'country'].some((cle) => !adresse[cle])) return;
    if (['rue', 'cp', 'ville'].some((nom) => saisi(nom))) return;
    if ($('champs-adresse').contains(document.activeElement)) {
      connue = adresse;
      return;
    }
    if (enRecherche && PAYS_DE_TETE.indexOf(adresse.country) !== -1) {
      retenir(adresse);
      etape('adresse_connue');
      return;
    }
    retenue = { texte: '', adresse };
    remplirLesChamps(adresse);
    if (enRecherche) ouvrirLaMain('adresse_connue');
    else etape('adresse_connue');
  }

  // --- Recherche ---

  // Le suivi des erreurs note l'adresse de chaque appel, donc ici le texte tapé : l'appel passe
  // par le `fetch` d'origine du navigateur, qu'il ne voit pas.
  function fetchDuNavigateur() {
    let f = window.fetch;
    for (let i = 0; i < 5 && f.__sentry_original__; i += 1) f = f.__sentry_original__;
    return f.bind(window);
  }

  function interroger(texte) {
    const question = texte.replace(/^[^a-z0-9\u00c0-\u017f]+/i, '').slice(0, 200);
    const arret = new AbortController();
    const minuteur = setTimeout(() => arret.abort(), ADRESSES_MAX_MS);
    return fetchDuNavigateur()(ADRESSES_URL + encodeURIComponent(question), { signal: arret.signal })
      .then((rep) => {
        if (rep.ok) return rep.json();
        // Texte que le service ne sait pas lire : aucune proposition, sans panne.
        if (rep.status === 400) return null;
        throw erreurNommee('AdressesHttp', 'HTTP ' + rep.status);
      })
      .then((data) => ((data && data.features) || []).map((f) => f.properties || {}))
      .finally(() => clearTimeout(minuteur));
  }

  // Numéro absent de la base : le service rend la rue seule. Celui du membre est remis devant.
  function lireResultat(trouve, texte) {
    const lu = texte.match(/^\s*(\d{1,4}(?:\s?(?:bis|ter|quater|[a-d]))?)(?=[\s,])/i);
    const numero = lu && lu[1];
    const serre = (t) => simplifier(t).replace(/ /g, '');
    let line1 = trouve.name;
    if (numero && trouve.type !== 'housenumber') line1 = numero + ' ' + line1;
    else if (numero && parseInt(numero, 10) === parseInt(line1, 10) && serre(line1).indexOf(serre(numero)) !== 0) {
      line1 = line1.replace(/^\d+/, numero);
    }
    const territoire = TERRITOIRES[String(trouve.citycode || trouve.postcode).slice(0, 3)];
    return { line1, postal_code: trouve.postcode, city: trouve.city, country: territoire || 'FR' };
  }

  function chercherBientot() {
    if (!enRecherche) return;
    clearTimeout(minuteurFrappe);
    recherche += 1;
    enCours = false;
    if (adresseEnRecherche() || (simplifier(saisi('rue')).match(/[a-z]/g) || []).length < LETTRES_MIN) {
      suggestions = [];
      fermerLaListe();
      return;
    }
    enCours = true;
    minuteurFrappe = setTimeout(chercher, FRAPPE_MS);
  }

  function chercher() {
    const moi = recherche;
    const texte = saisi('rue');
    interroger(texte).then((trouves) => {
      if (moi !== recherche || !enRecherche) return;
      pannes = 0;
      enCours = false;
      const vues = {};
      const valides = trouves.filter((t) => t.name && t.postcode && t.city && ['housenumber', 'street', 'locality'].indexOf(t.type) !== -1);
      reconnaitre(texte, valides);
      suggestions = valides.filter((t) => t.score >= SCORE_MIN).map((t) => lireResultat(t, texte)).filter((a) => {
        const cle = simplifier(enUneLigne(a));
        return vues[cle] ? false : (vues[cle] = true);
      });
      remplirLaListe();
      montrerLaListe();
    }).catch((err) => {
      if (moi !== recherche || !enRecherche) return;
      pannes += 1;
      if (pannes < 2) return chercher();
      // Service en panne : la page redevient un formulaire ordinaire.
      report('adresses', err, true);
      ouvrirLaMain('adresse_panne');
    });
  }

  // Adresse tapée en entier : elle vaut un choix si le service la confirme. Soit tous ses mots
  // sont dans un seul résultat, ville comprise ; soit son code postal et sa ville existent.
  function reconnaitre(texte, trouves) {
    const mots = simplifier(texte).split(' ');
    const lues = trouves.map((t) => lireResultat(t, texte));
    const memes = lues.filter((a) => {
      const siens = simplifier(enUneLigne(a)).split(' ');
      return mots.every((mot) => siens.indexOf(mot) !== -1) && simplifier(a.city).split(' ').every((mot) => mots.indexOf(mot) !== -1)
        && simplifier(a.line1).split(' ').every((mot) => mots.indexOf(mot) !== -1);
    });
    if (memes.length === 1) {
      retenue = { texte, adresse: memes[0] };
      return;
    }
    const tapee = decouper(texte);
    const lieu = tapee && lues.filter((a) => a.postal_code === tapee.postal_code && simplifier(a.city) === simplifier(tapee.city))[0];
    if (lieu) retenue = { texte, adresse: Object.assign({}, lieu, { line1: tapee.line1 }) };
  }

  // --- Liste des suggestions ---

  const listeOuverte = () => enRecherche && !$('suggestions').hasAttribute('hidden');

  function remplirLaListe() {
    const liste = $('suggestions');
    liste.textContent = '';
    active = -1;
    champ('rue').removeAttribute('aria-activedescendant');
    suggestions.forEach((adresse, i) => {
      const ligne = modeleSuggestion.cloneNode(true);
      ligne.removeAttribute('hidden');
      ligne.id = 'paie-suggestion-' + i;
      ligne.setAttribute('role', 'option');
      ligne.setAttribute('aria-selected', 'false');
      ligne.querySelector('[data-paie="suggestion-rue"]').textContent = adresse.line1;
      ligne.querySelector('[data-paie="suggestion-ville"]').textContent = adresse.postal_code + ' ' + adresse.city;
      // Le champ garde le focus : sinon le clavier du téléphone se ferme avant le choix.
      ligne.addEventListener('mousedown', (e) => e.preventDefault());
      ligne.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && active !== i) surligner(i); });
      ligne.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        choisir(i);
      });
      liste.appendChild(ligne);
    });
  }

  function montrerLaListe() {
    const el = champ('rue');
    if (!suggestions.length || document.activeElement !== el) return fermerLaListe();
    const deja = listeOuverte();
    montrer('suggestions', true);
    el.setAttribute('aria-expanded', 'true');
    if (deja) return;
    // Liste cachée par le clavier ou le bas de l'écran : la page remonte, sans perdre le champ.
    const ecran = window.visualViewport;
    const bas = ecran ? ecran.offsetTop + ecran.height : window.innerHeight;
    const depasse = $('suggestions').getBoundingClientRect().bottom + 8 - bas;
    const marge = el.parentNode.getBoundingClientRect().top - 16;
    if (depasse > 0 && marge > 0) defilerJusqua(16 + Math.min(depasse, marge));
  }

  function fermerLaListe() {
    if (!enRecherche) return;
    montrer('suggestions', false);
    surligner(-1);
    champ('rue').setAttribute('aria-expanded', 'false');
  }

  function surligner(i) {
    active = i;
    const el = champ('rue');
    Array.from($('suggestions').children).forEach((ligne, n) => {
      ligne.setAttribute('aria-selected', String(n === i));
      ligne.style.backgroundColor = n === i ? 'var(--_theme---background--secondary)' : '';
    });
    if (i < 0) el.removeAttribute('aria-activedescendant');
    else el.setAttribute('aria-activedescendant', 'paie-suggestion-' + i);
  }

  function choisir(i) {
    if (!suggestions[i]) return;
    retenir(suggestions[i]);
    oublierLaRecherche();
    etape('adresse_choisie');
    // Téléphone : le clavier se ferme, le bouton réapparaît.
    if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) champ('rue').blur();
  }

  // Vrai si la touche est pour la liste. Entrée y prend une adresse au lieu de valider le paiement.
  function toucheDeLaListe(e) {
    if (!enRecherche || e.isComposing) return false;
    if (e.key === 'Enter' && enCours) return true;
    if (!listeOuverte()) return false;
    if (e.key === 'Enter') choisir(Math.max(active, 0));
    else if (e.key === 'Escape') fermerLaListe();
    else if (e.key === 'ArrowDown') surligner((active + 1) % suggestions.length);
    else if (e.key === 'ArrowUp') surligner(active > 0 ? active - 1 : suggestions.length - 1);
    else return false;
    return true;
  }

  function quitterLaRue() {
    fermerLaListe();
    const adresse = adresseEnRecherche();
    if (adresse && saisi('rue') === retenue.texte && retenue.texte !== enUneLigne(adresse)) {
      retenir(adresse);
      etape('adresse_choisie');
    }
  }

  function ouvrirLaMain(nomEtape) {
    if (!enRecherche) return;
    const adresse = adresseEnRecherche() || decouper(saisi('rue'));
    oublierLaRecherche();
    enRecherche = false;
    ['role', 'aria-autocomplete', 'aria-controls', 'aria-expanded', 'aria-activedescendant'].forEach((nom) => champ('rue').removeAttribute(nom));
    champ('rue').placeholder = '';
    if (adresse) remplirLesChamps(adresse);
    montrer('bloc-ville', true);
    montrer('bloc-pays', true);
    montrer('adresse-main', false);
    etape(nomEtape);
  }

  // --- Aide « Où trouver mon IBAN ? » ---

  function fermerAide() {
    const btn = $('aide-btn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
    montrer('aide', false);
  }

  function brancherAide() {
    brancherBouton('aide-btn', (btn) => {
      const ouvrir = btn.getAttribute('aria-expanded') !== 'true';
      btn.setAttribute('aria-expanded', String(ouvrir));
      montrer('aide', ouvrir);
    });
  }

  // --- Validation ---

  // Même adresse que celle posée par le serveur (`return_url`), que Stripe suit
  // lui-même quand la banque demande une redirection.
  function adresseDeRetour(sessionId) {
    const u = new URL(offre.successUrl || '/membership/mes-informations', window.location.origin);
    u.searchParams.set('ordo_checkout', sessionId);
    return u.toString();
  }

  const terminee = (session) => !!(session && session.status && session.status.type === 'complete');

  function preparerValidation(actions, sessionId, stripe) {
    let occupe = false;
    let finie = false;

    function reussir() {
      if (finie) return;
      finie = true;
      etape('reussite');
      try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) { /* stockage indisponible */ }
      window.location.href = adresseDeRetour(sessionId);
    }

    function lireSession() {
      try { return actions.getSession(); } catch (e) { return null; }
    }

    function echouer(message, type, code) {
      if (terminee(lireSession())) return reussir();
      bouton('erreur');
      afficherErreur(message);
      etape('erreur', { type_erreur: type, code_erreur: code || 'aucun' });
      baliser('PaiementEtape', { etape: 'refus', cause: type });
    }

    // Champs de la page : Stripe enregistre le compte, puis recalcule la taxe avec
    // l'adresse. Si le montant change, le membre le lit avant de valider à nouveau.
    async function enregistrerLeCompte(saisie, email) {
      const cree = await stripe.createPaymentMethod({
        type: 'sepa_debit',
        sepa_debit: champIban,
        billing_details: { name: saisie.nom, email: email || undefined, address: saisie.adresse }
      });
      if (cree.error) return cree;
      const annonce = montantsAffiches();
      const mise = await actions.updateBillingAddress({ name: saisie.nom, address: saisie.adresse });
      if (mise && mise.type === 'error') return { error: mise.error || {} };
      afficher(actions.getSession());
      return { id: cree.paymentMethod.id, montantChange: annonce !== montantsAffiches() };
    }

    async function valider() {
      if (occupe || finie) return;
      occupe = true;
      montrer('erreur', false);
      bouton('encours');
      etape('bouton_clique');
      // Prévenir seulement : interrompre une validation en cours risquerait un double paiement.
      const longue = setTimeout(() => {
        report('validation', erreurNommee('ValidationLongue', 'No answer after ' + VALIDATION_LONGUE_MS + ' ms'));
      }, VALIDATION_LONGUE_MS);
      try {
        const avant = lireSession();
        if (terminee(avant)) return reussir();
        // Session ouverte depuis trop longtemps : une neuve, avec la même offre.
        if (avant && avant.status && avant.status.type === 'expired') return window.location.reload();

        const aCorriger = (code) => {
          bouton('pret');
          etape('erreur', { type_erreur: 'champ', code_erreur: code || 'aucun' });
        };
        const options = { redirect: 'if_required' };
        let resultat = null;
        if (maison) {
          const saisie = lireLaSaisie();
          if (!saisie) return aCorriger();
          const compte = await enregistrerLeCompte(saisie, avant && avant.email);
          if (compte.montantChange) {
            aCorriger('montant_change');
            return afficherErreur('Le montant a changé avec votre adresse. Vérifiez-le, puis validez à nouveau.');
          }
          if (compte.error && /iban/.test(compte.error.code || '')) {
            signalerLeChamp('iban', 'faux');
            montrerNotreChamp('iban');
            return aCorriger(compte.error.code);
          }
          if (compte.error) resultat = compte;
          else options.paymentMethod = compte.id;
        } else {
          // Champ vide ou IBAN incomplet : Stripe l'écrit sous le champ, rien à ajouter.
          const controle = await actions.validateElements();
          if (controle && (controle.type === 'error' || controle.error)) {
            montrerLeChampACorriger();
            return aCorriger();
          }
        }

        if (!resultat) resultat = await actions.confirm(options);
        if (resultat && resultat.type === 'success') return reussir();
        const err = (resultat && resultat.error) || {};
        const horsLigne = navigator.onLine === false || err.type === 'api_connection_error';
        // Le code seul : le message de Stripe est pour le membre.
        if (!horsLigne) report('refus', erreurNommee('RefusStripe', String(err.code || err.type || 'sans code')));
        echouer(horsLigne ? null : err.message, horsLigne ? 'reseau' : 'refus', err.code);
      } catch (err) {
        report('validation', err, navigator.onLine === false);
        echouer(null, 'reseau', err && err.name);
      } finally {
        clearTimeout(longue);
        occupe = false;
      }
    }

    return { valider, reussir };
  }

  // --- Démarrage ---

  async function demarrer() {
    if (!offre) return quitter(await pageDeReprise() || OFFERS_URL, 'offre');
    nommerLOffre();

    const retour = $('retour');
    if (retour) retour.setAttribute('href', cheminInterne(offre.retour) ? offre.retour : offre.page);

    const client = await clientStripe();
    if (!client) {
      report('client', erreurNommee('ClientStripeAbsent', 'No Stripe customer on the payment page'));
      return quitter(offre.page, 'client');
    }
    if (maison) proposerLeNom();

    // Stripe.js, la session et les champs partent ensemble : à la suite, l'attente
    // s'additionne. Le premier échec mène au repli ; une session déjà ouverte expire seule.
    let contexte = 'formulaire';
    const echec = (nom) => (err) => {
      if (contexte === 'formulaire') contexte = nom;
      throw err;
    };
    try {
      let confier;
      const secret = new Promise((resolve) => { confier = resolve; });
      const stripe = chargerStripe().catch(echec('stripe-js'));
      const session = demanderSession(client, true).catch(echec('session'));
      const pose = stripe.then((StripeJs) => (repliEnCours ? null : poserLeFormulaire(StripeJs, CLE_PUBLIABLE, secret)));

      const reponse = await Promise.race([session, pose.then(() => session)]);
      if (reponse.dejaAbonne) return quitter(offre.page, 'abonne');
      if (reponse.ailleurs) return quitter(reponse.ailleurs, 'devise');
      if (!reponse.clientSecret || !reponse.publishableKey) throw erreurNommee('SessionIllisible', 'Invalid session payload');
      if (maison) proposerLAdresse(reponse.adresse);

      let formulaire = await pose;
      if (reponse.publishableKey === CLE_PUBLIABLE) {
        confier(reponse.clientSecret);
      } else {
        report('cle-publiable', erreurNommee('ClePubliableDifferente', 'Publishable key differs from the server'));
        retirerLesChamps();
        retirerLIban();
        formulaire = poserLeFormulaire(await stripe, reponse.publishableKey, reponse.clientSecret);
      }

      const charge = await avantDelai(formulaire.checkout.loadActions(), ELEMENTS_TIMEOUT_MS, 'loadActions');
      if (charge.type !== 'success') {
        throw erreurNommee('SessionIllisible', (charge.error && charge.error.message) || 'loadActions failed');
      }
      const actions = charge.actions;
      const annonce = maison && sessionConnue() ? montantsAffiches() : null;
      afficher(actions.getSession());
      sessionLue = true;
      const ecart = !!annonce && annonce !== montantsAffiches();
      if (ecart) {
        report('montants', erreurNommee('MontantsDifferents', annonce + ' // ' + montantsAffiches()));
      }

      const carteProposee = offre.mode === 'carte';
      montrer('titre-iban', !carteProposee);
      montrer('titre-moyens', carteProposee);

      const validation = preparerValidation(actions, reponse.sessionId, formulaire.stripe);

      await attendreLesChamps(formulaire.champs);
      if (!maison) deplierLesChamps();
      auClic = validation.valider;
      bouton('pret');
      etape('formulaire_affiche');
      // Ici seulement : avant, un repli signalerait le même panier une seconde fois.
      try {
        signalerPanier(client, reponse);
      } catch (err) {
        report('panier', err);
      }
      track({ event: 'stripe_signup_click', checkoutSessionId: reponse.sessionId });
      if (!clicEnAttente) return;
      clicEnAttente = false;
      // Le membre a cliqué en lisant d'autres montants : il lit les nouveaux et valide à nouveau.
      if (!ecart) return void validation.valider();
      etape('bouton_clique');
      etape('erreur', { type_erreur: 'champ', code_erreur: 'montant_change' });
      afficherErreur('Le prix affiché a changé. Vérifiez-le, puis validez à nouveau.');
    } catch (err) {
      report(contexte, err, contexte === 'stripe-js' || (contexte === 'session' && err.name !== 'SessionRefused'));
      return repli(client, err.name, contexte);
    }
  }

  offre = lireOffre();
  maison = !!offre && offre.mode !== 'carte' && champsDeLaPage();
  soignerLesTextes();
  // Avant ce script, la page dessine ses propres barres et retient les clics dans les champs
  // (style de la page, dans Webflow) : à partir d'ici, tout vient du script.
  racine.setAttribute('data-paie-script', '');
  if (maison) {
    poserNosChamps();
    annoncer();
  } else {
    laisserLaPlaceAStripe();
    dessinerLAttente();
  }
  brancherAide();
  brancherBouton('btn', () => { if (auClic) auClic(); });

  // Retour arrière du navigateur : l'écran revient figé, avec une session dépassée.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) window.location.reload();
  });

  demarrer().catch((err) => {
    report('demarrage', err);
    quitter(offre ? offre.page : OFFERS_URL, 'demarrage');
  });
  // Lu par paiement/garde.js : arrivé ici, l'écran sait se débrouiller seul.
  racine.setAttribute('data-paie-script', 'pret');
})();
