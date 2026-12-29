/**
 * Ordotype Paiement - Loader
 * Charge l'écran de paiement de la page /souscription.
 *
 * Usage in Webflow (code de fin de page) :
 * <script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/paiement/loader.js"></script>
 *
 * Un script qui ne se charge pas laisserait un écran figé : le membre est ramené à
 * la page de l'offre, sans le paramètre d'essai, donc au parcours habituel.
 */
(function() {
  'use strict';

  var PREFIX = '[OrdoPaiement]';
  var STORAGE_KEY = 'ordo-paiement-offre';
  var OFFERS_URL = '/nos-offres';

  // Version et adresse jsDelivr lues dans la balise du chargeur : ses scripts
  // suivent (même règle que homepage/loader.js, test/loader-host-jsdelivr.js).
  function detect(pattern, fallback) {
    var list = document.getElementsByTagName('script');
    for (var i = 0; i < list.length; i++) {
      var src = list[i].src || '';
      if (src.indexOf('/paiement/loader.js') === -1) continue;
      var m = src.match(pattern);
      if (m) return m[1];
    }
    return fallback;
  }
  var VERSION = detect(/ordotype-scripts@([^/]+)\//, 'main');
  var HOST = detect(/^(https:\/\/[a-z0-9-]+\.jsdelivr\.net)\/gh\/william-ordotype\/ordotype-scripts@/, 'https://cdn.jsdelivr.net');
  var ROOT = HOST + '/gh/william-ordotype/ordotype-scripts@' + VERSION;

  var scripts = [
    ROOT + '/shared/memberstack-utils.js',
    ROOT + '/shared/error-reporter.js',
    ROOT + '/paiement/paiement.js'
  ];

  function pageDeLOffre() {
    try {
      var offre = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
      if (offre && /^\/(?!\/)/.test(offre.page)) return offre.page;
    } catch (e) {
      // stockage indisponible ou illisible
    }
    return OFFERS_URL;
  }

  // Téléchargés en parallèle, exécutés dans l'ordre.
  function loadScript(url) {
    return new Promise(function(resolve, reject) {
      var script = document.createElement('script');
      script.crossOrigin = 'anonymous';
      script.async = false;
      script.src = url;
      script.onload = resolve;
      script.onerror = function() { reject(new Error('Failed to load: ' + url)); };
      document.head.appendChild(script);
    });
  }

  var failures = [];
  Promise.all(scripts.map(function(url) {
    return loadScript(url).catch(function(err) {
      console.error(PREFIX, err.message);
      failures.push(err);
    });
  })).then(function() {
    try {
      if (window.OrdoErrorReporter) {
        failures.forEach(function(err) { window.OrdoErrorReporter.reportNetwork('OrdoPaiement', err); });
      }
    } catch (e) {
      // never throw from the reporting path
    }
    // Posé par paiement.js dès son exécution.
    if (!window.OrdoPaiement) window.location.replace(pageDeLOffre());
  });
})();
