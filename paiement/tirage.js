/*
 * Ouverture progressive du paiement sur Ordotype pour les deux offres praticien.
 *
 * Ce fichier n'est pas chargé : il est recopié dans les pages Webflow qui mènent au paiement,
 * juste après `window.PAIEMENT_POURCENT = <0 à 100>`. Le pourcentage est ainsi lu à chaque
 * ouverture de page, sans fichier gardé par le navigateur : le mettre à 0 arrête tout.
 *
 * window.OrdoPaiementTirage(offre) rend null quand l'offre n'est pas concernée, sinon
 * { groupe: 'integre' | 'temoin', raison: 'seau' | 'force', deposer() }.
 *
 * Le groupe dépend du membre seul (même calcul que account/loader.js) : il ne change pas d'une
 * page à l'autre, et monter le pourcentage garde ceux qui y sont déjà.
 * `?paiement=integre` force l'un, `?paiement=stripe` l'autre, pour les essais et les replis.
 */
(function () {
  'use strict';

  var RETOUR = /\/inscription-non-terminee\/(praticien|rempla)-sepa$/;
  var NOMS = { praticien: 'Ordotype Praticien', rempla: 'Ordotype Remplaçant' };
  var CLE = 'ordo-paiement-offre';

  function membre() {
    try {
      var id = JSON.parse(localStorage.getItem('_ms-mem')).id;
      return typeof id === 'string' ? id : '';
    } catch (e) {
      return '';
    }
  }

  function seau(id) {
    var h = 0x811c9dc5;
    for (var i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return (h >>> 0) % 100;
  }

  function deposer(type, offre) {
    var slug = type + '-sepa';
    var origine = window.location.origin;
    try {
      sessionStorage.setItem(CLE, JSON.stringify({
        v: 1,
        mode: 'integre',
        nom: NOMS[type],
        option: type,
        priceId: offre.priceId,
        couponId: offre.couponId || null,
        successUrl: origine + '/membership/mes-informations-praticien',
        cancelUrl: origine + '/inscription-non-terminee/' + slug,
        paymentMethods: ['sepa_debit'],
        // `page` : la page de paiement de Stripe, pour cette offre. `retour` : en cas d'abandon.
        page: '/inscription-en-cours/' + slug + '?paiement=stripe',
        retour: '/inscription-non-terminee/' + slug
      }));
      return sessionStorage.getItem(CLE) !== null;
    } catch (e) {
      return false;
    }
  }

  window.OrdoPaiementTirage = function (offre) {
    try {
      var pourcent = window.PAIEMENT_POURCENT;
      var trouve = RETOUR.exec(String(offre.cancelUrl));
      var id = membre();
      if (typeof pourcent !== 'number' || !trouve || !offre.priceId || !id) return null;
      if (String(offre.paymentMethods) !== 'sepa_debit') return null;
      if (offre.devise && offre.devise !== 'eur') return null;
      var demande = new URLSearchParams(window.location.search).get('paiement');
      var force = demande === 'integre' || demande === 'stripe';
      var integre = force ? demande === 'integre' : seau(id) < pourcent;
      return {
        groupe: integre ? 'integre' : 'temoin',
        raison: force ? 'force' : 'seau',
        deposer: function () { return integre && deposer(trouve[1], offre); }
      };
    } catch (e) {
      return null;
    }
  };
})();
