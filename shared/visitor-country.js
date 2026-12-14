/* Ordotype - Visitor Country. Test: node test/visitor-country.js */
(function() {
  'use strict';

  if (window.__ordoVisitorCountry) return;
  window.__ordoVisitorCountry = true;

  var FIELD_ID = 'user_country';
  var FRANCE = 'France';
  var PARIS = 'Europe/Paris';
  var GL_URL = 'https://g792337341.co/geolocation?privacy&id=-P234oQIZlygUwMR-CIg';
  var reported = false;

  function report(err) {
    if (reported) return;
    reported = true;
    if (window.OrdoErrorReporter && typeof window.OrdoErrorReporter.report === 'function') {
      window.OrdoErrorReporter.report('VisitorCountry', err);
    }
  }

  function timeZone() {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (err) {
      return '';
    }
  }

  function loadGeoTargetly() {
    var y = document.createElement('script');
    y.async = true;
    y.src = GL_URL + '&refurl=' + document.referrer + '&winurl=' + encodeURIComponent(window.location);
    var t = document.getElementsByTagName('script')[0];
    if (t && t.parentNode) t.parentNode.insertBefore(y, t);
    else (document.head || document.documentElement).appendChild(y);
  }

  function onSubmit(event) {
    var form = event.target;
    if (!form || typeof form.querySelector !== 'function') return;
    try {
      var el = form.querySelector('#' + FIELD_ID);
      if (el) el.value = FRANCE;
    } catch (err) {
      report(err);
    }
  }

  function start() {
    var el = document.getElementById(FIELD_ID);
    if (!el) return;
    if (timeZone() !== PARIS) {
      loadGeoTargetly();
      return;
    }
    el.value = FRANCE;
    document.addEventListener('submit', onSubmit, true);
  }

  function run() {
    try {
      start();
    } catch (err) {
      report(err);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
})();
