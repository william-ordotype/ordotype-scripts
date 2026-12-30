/**
 * Ordotype Paiement - Garde de la page /souscription
 *
 * Ce fichier n'est PAS chargé par jsDelivr : son contenu est recopié tel quel, entre
 * deux balises <script>, dans le code d'en-tête de la page Webflow. Il doit marcher
 * quand cdn.jsdelivr.net est bloqué (proxys d'établissements) ou que l'écran de
 * paiement plante au démarrage : sans lui, le membre reste devant des barres grises et
 * personne n'est prévenu.
 *
 * - À l'arrivée : compte l'affichage (balise anonyme, sans rien écrire sur l'appareil).
 * - Script bloqué, en erreur, ou absent au bout de 12 s : prévient, puis ouvre la même
 *   offre sur la page de paiement de Stripe. À défaut, la page de l'offre.
 *
 * Preuve que l'écran a démarré : attribut data-paie-script sur [data-paie="ecran"],
 * posé par paiement/paiement.js, égal à « pret » quand le démarrage est allé au bout.
 *
 * ES5, sans dépendance. Essais : test/paiement-garde.js.
 */
(function() {
  'use strict';

  var BALISE_URL = 'https://webhooks.ordotype.fr/.netlify/functions/client-beacon';
  var SESSION_URL = 'https://checkout.ordotype.fr/.netlify/functions/create-checkout-session';
  var DELAI_MS = 12000;
  var REPONSE_MS = 10000;
  var enMain = false;

  // Un numéro au hasard par affichage, repris par paiement.js : il relie les étapes d'un
  // même écran, pas les visites d'une personne.
  var affichage = Math.random().toString(36).slice(2, 12) || '0';
  window.OrdoPaiementAffichage = affichage;

  function lireOffre() {
    try {
      var o = JSON.parse(sessionStorage.getItem('ordo-paiement-offre'));
      return o && o.v === 1 && o.priceId && /^\/(?!\/)/.test(o.page) ? o : null;
    } catch (e) {
      return null;
    }
  }

  function clientStripe() {
    try {
      return JSON.parse(localStorage.getItem('_ms-mem')).stripeCustomerId || null;
    } catch (e) {
      return null;
    }
  }

  function signaler(type, detail) {
    try {
      var o = lireOffre();
      var ctx = { page: location.pathname, affichage: affichage };
      if (o) ctx.offre = o.page.split(/[?#]/)[0].split('/').pop();
      for (var k in detail) ctx[k] = detail[k];
      navigator.sendBeacon(BALISE_URL, JSON.stringify({ type: type, ctx: ctx }));
    } catch (e) { /* prévenir ne doit jamais gêner la suite */ }
  }

  function preuve() {
    var ecran = document.querySelector('[data-paie="ecran"]');
    return ecran ? ecran.getAttribute('data-paie-script') : null;
  }

  function montrer(nom, visible) {
    var el = document.querySelector('[data-paie="' + nom + '"]');
    if (!el) return;
    if (visible) el.removeAttribute('hidden');
    else el.setAttribute('hidden', 'hidden');
  }

  // Même demande que le repli de paiement.js : le serveur n'exige pas de jeton pour une
  // session ordinaire. `suite` reçoit une adresse, ou null si le serveur ne répond pas.
  function demanderSession(o, client, suite) {
    var x = new XMLHttpRequest();
    var dit = false;
    function dire(adresse) {
      if (dit) return;
      dit = true;
      suite(adresse);
    }
    x.onload = function() {
      var d = null;
      try { d = JSON.parse(x.responseText); } catch (e) { /* traité comme un échec */ }
      if (x.status === 409) return dire(o.page);
      if (x.status !== 200 || !d) return dire(null);
      if (d.reason === 'currency_mismatch' && /^https:\/\/www\.ordotype\.fr\//.test(d.redirectUrl)) return dire(d.redirectUrl);
      dire(/^https:\/\//.test(d.url) ? d.url : null);
    };
    x.onerror = x.ontimeout = x.onabort = function() { dire(null); };
    x.open('POST', SESSION_URL);
    x.timeout = REPONSE_MS;
    x.setRequestHeader('Content-Type', 'application/json');
    x.send(JSON.stringify({
      stripeCustomerId: client,
      priceId: o.priceId,
      couponId: o.couponId,
      successUrl: o.successUrl,
      cancelUrl: o.cancelUrl,
      payment_method_types: o.paymentMethods
    }));
  }

  function prendreLaMain(cause) {
    if (enMain) return;
    enMain = true;
    // Un script de l'écran qui arriverait maintenant s'arrête de lui-même.
    window.OrdoPaiement = true;
    signaler('PaiementEnPanne', { cause: cause });

    var o = lireOffre();
    if (!o) return location.replace('/nos-offres');
    var client = clientStripe();
    if (!client) return location.replace(o.page);
    montrer('attente', false);
    montrer('attente-repli', true);
    demanderSession(o, client, function(adresse) {
      var etape = !adresse ? 'echec' : (adresse === o.page ? 'renvoi' : 'repli');
      signaler('PaiementEtape', { etape: etape, cause: cause });
      if (adresse) location.href = adresse;
      else location.replace(o.page);
    });
  }

  if (lireOffre()) signaler('PaiementEtape', { etape: 'arrivee' });

  // En capture : une balise <script> qui ne se charge pas n'émet son erreur que là.
  window.addEventListener('error', function(e) {
    var balise = e.target && e.target.tagName === 'SCRIPT';
    var adresse = (balise ? e.target.src : e.filename) || '';
    if (!/\/paiement\/(loader|paiement)\.js/.test(adresse) || preuve() === 'pret') return;
    prendreLaMain(balise ? 'script_bloque' : 'script_erreur');
  }, true);

  setTimeout(function() {
    if (preuve() === null) prendreLaMain('script_lent');
  }, DELAI_MS);

  // Retour arrière depuis la page de Stripe : la page revient figée, on la recharge.
  window.addEventListener('pageshow', function(e) {
    if (e.persisted && enMain) location.reload();
  });
})();
