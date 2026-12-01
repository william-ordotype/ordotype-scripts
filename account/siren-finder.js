/**
 * Ordotype Account - SIREN Finder
 * Collecte en self-service du SIREN/SIRET du membre pour la facturation
 * électronique (le SIREN du client est l'adresse de routage de la facture
 * dans l'annuaire des plateformes agréées, obligation d'émission PME au
 * 01/09/2027). Trois chemins : « Rechercher mon entreprise » (SIRENE par nom
 * et département), « J'ai mon numéro » (SIREN 9 ou SIRET 14 chiffres, vérifié
 * dans SIRENE) et une suggestion à confirmer. Rien n'est enregistré sans un
 * clic du membre ; l'écriture passe par le serveur (siren-select), jamais par
 * le navigateur.
 *
 * Depends on: core.js (window.OrdoAccount), shared/error-reporter.js,
 *             Memberstack DOM SDK ($memberstackDom, pour le cookie membre)
 * Expected DOM (Webflow): input#SIRET[data-ms-member="siret"] dans le
 *             formulaire profil (bloc « Professionnel » de /membership/compte),
 *             select#mon-statut-2 (statut, pour masquer le bloc aux internes).
 *             L'input reste dans le DOM (masqué) et porte toujours la valeur
 *             enregistrée : le formulaire profil Memberstack continue de la
 *             sauvegarder telle quelle.
 *
 * Backend : webhooks.ordotype.fr (repo ordotype-webhooks, siren-search /
 *           siren-select). Jamais *.netlify.app (bloqué par les bloqueurs).
 * Spec : ~/Documents/Scripts/siren-calibration/SPEC.md (v1.1).
 */
(function() {
  'use strict';

  var PREFIX = '[SirenFinder]';
  var API_BASE = 'https://webhooks.ordotype.fr/.netlify/functions';
  var SEARCH_URL = API_BASE + '/siren-search';
  var SELECT_URL = API_BASE + '/siren-select';
  var DECLINE_KEY = 'ordo_siren_suggestion_declined_at';
  var DECLINE_DAYS = 30;
  // Suggestion demandée sans résultat : pas redemandée pour le même nom et le même département
  // pendant ce délai (12/11/2026 : elle repartait à chaque visite et à chaque pause de frappe).
  var SUGGEST_NONE_KEY = 'ordo_siren_suggestion_none';
  var SUGGEST_NONE_DAYS = 7;
  // Recherche AUTOMATIQUE (au chargement, sans geste) revenue vide : pas refaite pour le même nom
  // et la même zone pendant ce délai. Remise en service le 19/11/2026 (décision William, avec
  // l'idée « garder en mémoire la recherche auto d'un client pour éviter de la refaire tout le
  // temps ») : ~100 recherches vides par jour avant le 12/11, refaites à chaque visite.
  var AUTO_NONE_KEY = 'ordo_siren_auto_none';
  var AUTO_NONE_DAYS = 7;
  // Médecins déclarés salariés (champ « Mode d'exercice ») : pas de SIREN à donner, la carte leur
  // est masquée tant qu'aucun numéro n'est enregistré (décision William 19/11/2026). « Mixte »
  // (salarié + libéral) garde la carte.
  var SALARIE_MODES = ['salarie', 'salarie client', 'ssa', 'hospitalier'];
  var MS_MAX_ATTEMPTS = 50; // 50 x 200 ms = 10 s
  var DEBOUNCE_MS = 600;
  // Champ Memberstack réel = `zip-code` (« Code postal », rempli sur ~2 000 membres) ;
  // les autres clés sont des variantes défensives.
  var POSTAL_FIELDS = ['zip-code', 'code-postal', 'codepostal', 'cp', 'zip', 'postal-code'];

  var account = window.OrdoAccount;
  var member = account && account.member;
  if (!member || !member.id) return;

  var input = document.getElementById('SIRET');
  if (!input) {
    console.log(PREFIX, 'No #SIRET input on this page');
    return;
  }

  var customFields = member.customFields || {};
  var state = {
    statut: customFields.statut || '',
    mode: String(customFields['mode-dexercice'] || ''),
    // Seul champ membre : `siret` (9 ou 14 chiffres). Le SIREN en est dérivé,
    // il n'existe pas de customField `siren` (reporting).
    siret: String(customFields.siret || ''),
    siren: '',
    nom: String(customFields.nom || ''),
    prenom: String(customFields.prnom || ''),
    suggestionShown: false
  };

  // ---------------------------------------------------------------------------
  // Helpers purs
  // ---------------------------------------------------------------------------

  function digits(s) {
    return String(s == null ? '' : s).replace(/\D/g, '');
  }

  function luhnOk(s) {
    if (!s || !/^\d+$/.test(s)) return false;
    var total = 0;
    for (var i = 0; i < s.length; i++) {
      var d = Number(s.charAt(s.length - 1 - i));
      if (i % 2 === 1) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      total += d;
    }
    return total % 10 === 0;
  }

  // Même règle que le serveur : 9 ou 14 chiffres, Luhn sur les deux niveaux.
  function normalizeNumber(raw) {
    var d = digits(raw);
    if (d.length === 9) return luhnOk(d) ? { siren: d, siret: null } : null;
    if (d.length === 14) {
      var siren = d.slice(0, 9);
      return luhnOk(d) && luhnOk(siren) ? { siren: siren, siret: d } : null;
    }
    return null;
  }

  function formatSiren(siren) {
    var d = digits(siren);
    return d.length === 9 ? d.slice(0, 3) + ' ' + d.slice(3, 6) + ' ' + d.slice(6) : d;
  }

  // Même liste que le serveur (_shared/siren.js DEPARTEMENT_RE) : ce qui passe
  // ici passe là-bas et inversement, pour que l'erreur affichée soit la nôtre
  // (« 20 », « 96 », « 98000 »… étaient acceptés ici et refusés en 400 là-bas).
  var DEPARTEMENT_RE = /^(0[1-9]|1[0-9]|2[1-9]|[3-8][0-9]|9[0-5]|2A|2B|97[1-8]|984|98[6-9])$/;

  function departementFromInput(value) {
    var s = String(value || '').trim().toUpperCase();
    var d = digits(s);
    var code = '';
    if (d.length === 5 && d === s) {
      if (d.indexOf('97') === 0 || d.indexOf('98') === 0) code = d.slice(0, 3);
      else if (d.indexOf('20') === 0) code = (d.indexOf('200') === 0 || d.indexOf('201') === 0) ? '2A' : '2B';
      else code = d.slice(0, 2);
    } else if (/^(2A|2B|\d{2,3})$/.test(s)) {
      code = s;
    }
    return DEPARTEMENT_RE.test(code) ? code : '';
  }

  /**
   * Localisation de la recherche : { valid, cp, dep, scope }. Vide = nationale ;
   * 5 chiffres = filtre code postal exact (cp) ; sinon département. `scope`
   * est envoyé à siren-select pour tracer la portée du choix.
   */
  function locationFromInput(value) {
    var s = String(value || '').trim().toUpperCase();
    if (!s) return { valid: true, cp: '', dep: '', scope: 'national' };
    var dep = departementFromInput(s);
    if (!dep) return { valid: false, cp: '', dep: '', scope: '' };
    var d = digits(s);
    if (d.length === 5 && d === s) return { valid: true, cp: d, dep: dep, scope: 'cp:' + d };
    return { valid: true, cp: '', dep: dep, scope: 'dep:' + dep };
  }

  function memberPostalCode() {
    for (var i = 0; i < POSTAL_FIELDS.length; i++) {
      var v = customFields[POSTAL_FIELDS[i]];
      if (v && digits(v).length === 5) return digits(v);
    }
    return '';
  }

  /**
   * Code postal de l'adresse de facturation Stripe, publié par subscriptions-overview.js
   * (onglet Facturation) dès qu'il l'a lue (12/11/2026). Sert seulement quand le profil n'a
   * pas de code postal : 1 241 médecins sans SIREN sur 14 010 en avaient un, la suggestion
   * (département de facturation, règle T4) ne partait donc presque jamais. France seulement.
   */
  function billingPostalCode() {
    var b = account && account.billingPostal;
    if (!b || (b.country && String(b.country).toUpperCase() !== 'FR')) return '';
    var d = digits(b.postalCode || '');
    return d.length === 5 ? d : '';
  }

  function safeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function safeSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* private mode */ }
  }

  /**
   * Met à jour le snapshot Memberstack `_ms-mem` (celui que lisent
   * shared/memberstack-utils.js puis core.js au chargement). L'écriture du SIREN
   * se fait côté serveur (Admin API) : sans cette mise à jour, un rechargement
   * relit l'ancien snapshot et le widget « oublie » le SIREN jusqu'à ce que le
   * SDK Memberstack l'ait rafraîchi. Le SDK réécrit ensuite le même contenu.
   */
  function patchSnapshot(fields, meta) {
    try {
      var raw = localStorage.getItem('_ms-mem');
      if (!raw) return;
      var snap = JSON.parse(raw);
      if (!snap || typeof snap !== 'object') return;
      snap.customFields = snap.customFields || {};
      for (var k in fields) {
        if (Object.prototype.hasOwnProperty.call(fields, k)) snap.customFields[k] = fields[k];
      }
      if (meta) {
        snap.metaData = snap.metaData || {};
        for (var m in meta) {
          if (Object.prototype.hasOwnProperty.call(meta, m)) snap.metaData[m] = meta[m];
        }
      }
      localStorage.setItem('_ms-mem', JSON.stringify(snap));
    } catch (e) { /* no-op */ }
  }

  function track(eventName, params) {
    if (!window.dataLayer || typeof window.dataLayer.push !== 'function') return;
    var payload = { event: eventName };
    // Cohorte du déploiement progressif (account/loader.js) : permet de
    // comparer les membres exposés au reste dans GA4.
    var rollout = window.OrdoRollout && window.OrdoRollout['siren-finder.js'];
    if (rollout) {
      payload.rollout_percent = rollout.percent;
      payload.rollout_bucket = rollout.bucket;
      payload.rollout_reason = rollout.reason; // 'bucket' = cohorte réelle ; 'override' = testeur
    }
    // Onglet où se trouve le bloc au moment de l'événement : la carte SIREN est dans « Mon profil » ET
    // dans « Abonnements et facturation » (06/11/2026), pour comparer les deux emplacements.
    payload.onglet = ongletCourant();
    if (params) {
      for (var k in params) {
        if (Object.prototype.hasOwnProperty.call(params, k)) payload[k] = params[k];
      }
    }
    try { window.dataLayer.push(payload); } catch (e) { /* no-op */ }
  }

  // « chargement » : le bloc n'est pas encore dans une carte (profile-overview le place après ce script) ;
  // la recherche lancée d'office au chargement ne doit pas compter pour un onglet.
  var ONGLETS = { information: 'profil', billing: 'facturation' };
  function ongletCourant() {
    var carte = typeof root !== 'undefined' && root && root.closest ? root.closest('[data-ordo-siren-slot]') : null;
    if (!carte) return 'chargement';
    var pane = carte.closest('[data-w-tab]');
    var nom = pane && pane.getAttribute('data-w-tab');
    return (nom && ONGLETS[nom]) || 'autre';
  }

  /**
   * « Carte vue » : le bloc à remplir (SIREN absent) entre à l'écran, une fois par onglet et par page.
   * C'est le dénominateur de la comparaison Profil / Facturation (saisies ÷ cartes vues). Un bloc
   * caché (interne, onglet fermé) n'entre jamais à l'écran.
   */
  var cartesVues = {};
  function suivreCarteVue() {
    if (typeof window.IntersectionObserver !== 'function') return;
    var io = new window.IntersectionObserver(function(entries) {
      for (var i = 0; i < entries.length; i++) {
        if (!entries[i].isIntersecting) continue;
        var onglet = ongletCourant();
        if (cartesVues[onglet] || root.hidden || normalizeNumber(state.siret || state.siren)) continue;
        cartesVues[onglet] = true;
        track('siren_carte_vue');
      }
    }, { threshold: 0.5 });
    io.observe(root);
  }

  function debounce(fn, wait) {
    var timer = null;
    return function() {
      var args = arguments;
      if (timer) clearTimeout(timer);
      timer = setTimeout(function() {
        timer = null;
        fn.apply(null, args);
      }, wait);
    };
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function candidateLabel(c) {
    var parts = [];
    if (c.nom) parts.push(c.nom);
    if (c.siren) parts.push('SIREN ' + formatSiren(c.siren));
    if (c.libelle_activite) parts.push(c.libelle_activite);
    var lieu = [c.code_postal, c.commune].filter(Boolean).join(' ');
    if (lieu) parts.push(lieu);
    return parts.join(', ');
  }

  // ---------------------------------------------------------------------------
  // Memberstack : cookie membre pour authentifier l'écriture
  // ---------------------------------------------------------------------------

  function waitForMemberstack() {
    return new Promise(function(resolve) {
      var attempts = 0;
      (function poll() {
        if (window.$memberstackDom) return resolve(window.$memberstackDom);
        if (attempts >= MS_MAX_ATTEMPTS) return resolve(null);
        attempts++;
        setTimeout(poll, 200);
      })();
    });
  }

  function memberToken() {
    return waitForMemberstack().then(function(ms) {
      if (!ms || typeof ms.getMemberCookie !== 'function') return '';
      return Promise.resolve(ms.getMemberCookie()).then(function(t) { return t ? String(t) : ''; });
    });
  }

  // ---------------------------------------------------------------------------
  // Appels réseau
  // ---------------------------------------------------------------------------

  /**
   * Recherche SIRENE. POST, paramètres dans un corps JSON envoyé en text/plain : le prénom et le
   * nom du membre (prenom, nom, et q qu'ils préremplissent) ne passent jamais dans une URL, donc
   * jamais dans les fils d'Ariane ni les spans que Sentry garde du navigateur. text/plain garde
   * une requête simple : aucun préflight CORS, donc aucun appel serveur de plus.
   * Un échec SANS réponse HTTP (réseau, page quittée en vol) est marqué `network`.
   */
  function apiSearch(params) {
    var body = {};
    for (var k in params) {
      if (Object.prototype.hasOwnProperty.call(params, k) && params[k] !== '' && params[k] != null) {
        body[k] = String(params[k]);
      }
    }
    return fetch(SEARCH_URL, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify(body)
    }).then(function(res) {
      return res.json().catch(function() { return {}; }).then(function(body) {
        if (!res.ok) {
          var err = new Error('siren-search ' + res.status + ' ' + (body && body.error ? body.error : ''));
          err.status = res.status;
          err.code = body && body.error;
          throw err;
        }
        return body;
      });
    }, function(e) {
      var err = e instanceof Error ? e : new Error(String(e));
      err.network = true;
      throw err;
    });
  }

  function apiSelect(mode, siren, siret, scope) {
    return memberToken().then(function(token) {
      if (!token) {
        var e = new Error('no member token');
        e.status = 401;
        throw e;
      }
      return fetch(SELECT_URL, {
        method: 'POST',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ mode: mode, siren: siren, siret: siret || null, scope: scope || undefined })
      });
    }).then(function(res) {
      return res.json().catch(function() { return {}; }).then(function(body) {
        if (!res.ok) {
          var err = new Error('siren-select ' + res.status + ' ' + (body && body.error ? body.error : ''));
          err.status = res.status;
          err.code = body && body.error;
          err.body = body;
          // Lisible cross-origin depuis que le serveur expose l'en-tête (webhooks #19).
          err.retryAfter = Number(res.headers && res.headers.get ? res.headers.get('Retry-After') : 0) || 0;
          throw err;
        }
        return body;
      });
    });
  }

  // ---------------------------------------------------------------------------
  // UI
  // ---------------------------------------------------------------------------

  // Boutons = classes Webflow du site (bouton principal en bleu plein = button no-full-width, comme
  // les gabarits finder-bouton et finder-confirmer ; « Annuler » = button is-grey) : ordo-siren-btn ne
  // porte que l'état disabled.
  var BTN_PRIMARY = 'button no-full-width w-button ordo-siren-btn';
  var BTN_SECONDARY = 'button is-grey w-button ordo-siren-btn';
  var BTN_SMALL = 'button is-grey is-small w-button ordo-siren-btn';

  // Présentation d'origine : classes propres au script et leur feuille de style injectée.
  var ORIGINE = {
    'finder': 'ordo-siren',
    'finder-bandeau': 'ordo-siren-banner',
    'finder-titre': '',
    'finder-note': 'ordo-siren-muted',
    'finder-note-haut': 'ordo-siren-muted ordo-siren-alt',
    'finder-note-bas': 'ordo-siren-muted',
    'finder-lien': 'ordo-siren-link',
    'finder-ligne': 'ordo-siren-row',
    'finder-ligne-haut': 'ordo-siren-row',
    'finder-champ': 'form-input w-input',
    'finder-champ-cp': 'form-input w-input ordo-siren-cp',
    'finder-bouton': BTN_PRIMARY,
    'finder-bouton-secondaire': BTN_SECONDARY,
    'finder-choix': BTN_SMALL,
    'finder-confirmer': BTN_PRIMARY,
    'finder-liste': 'ordo-siren-list',
    'finder-item': '',
    'finder-libelle': '',
    'finder-direct': 'ordo-siren-direct',
    'finder-carte': 'ordo-siren-card',
    'finder-alerte': 'ordo-siren-warn',
    'finder-erreur': 'ordo-siren-error',
    'finder-fait': 'ordo-siren-done'
  };
  // Classe de base que Webflow pose sur ses champs et ses boutons : le gabarit (un bloc) ne l'a pas.
  var BASE_WEBFLOW = {
    'finder-champ': 'w-input', 'finder-champ-cp': 'w-input',
    'finder-bouton': 'w-button', 'finder-bouton-secondaire': 'w-button', 'finder-choix': 'w-button', 'finder-confirmer': 'w-button'
  };

  /**
   * Présentation dessinée dans le Designer : chaque morceau prend les classes de son gabarit dans le
   * bloc « GABARITS · Recherche RPPS et SIREN » de Mon profil ([data-ordo-gabarit="finder-…"]).
   * Changer le dessin d'un gabarit dans le Designer change celui de la recherche ; les textes restent
   * écrits ici. Sans ce bloc (page pas encore republiée) : présentation d'origine. Bloc incomplet :
   * présentation d'origine aussi, signalée.
   */
  function classesDuDesigner() {
    var box = document.querySelector('[data-ordo-gabarits="profil"]');
    if (!box || !box.querySelector('[data-ordo-gabarit="finder"]')) return null;
    var out = {};
    var manque = [];
    Object.keys(ORIGINE).forEach(function(name) {
      var g = box.querySelector('[data-ordo-gabarit="' + name + '"]');
      var cls = g && typeof g.className === 'string' ? g.className.trim() : '';
      if (!cls) {
        manque.push(name);
        return;
      }
      var base = BASE_WEBFLOW[name];
      out[name] = base && !g.classList.contains(base) ? cls + ' ' + base : cls;
    });
    if (manque.length) {
      console.warn(PREFIX, 'Gabarits incomplets, présentation d’origine :', manque.join(', '));
      if (window.OrdoErrorReporter) window.OrdoErrorReporter.report('SirenFinder.designer', new Error('Gabarits incomplets : ' + manque.join(', ')));
      return null;
    }
    return out;
  }

  var DESSIN = classesDuDesigner();
  var C = DESSIN || ORIGINE;

  var root = el('div', C.finder);
  root.setAttribute('data-ordo-finder', 'siren');
  if (DESSIN) root.setAttribute('data-ordo-dessin', 'designer');
  root.setAttribute('aria-live', 'polite');

  /** Montre ou cache le bloc. Sur le site, `[hidden]` ne l'emporte pas sur une classe qui fixe `display`. */
  function showRoot(visible) {
    root.hidden = !visible;
    root.style.display = visible ? '' : 'none';
  }
  var css = [
    '.ordo-siren{margin:8px 0 16px;font-size:15px;line-height:1.45;max-width:48rem}',
    '.ordo-siren[hidden]{display:none}',
    // La cellule Webflow qui porte le champ SIRET (.form-field-wrapper.is-short) est
    // plafonnée à 16.75rem dans une grille à deux colonnes : le finder y était écrasé.
    // On lui fait prendre toute la ligne ; le champ TVA passe dessous. !important
    // car la règle Webflow (.form-field-wrapper.is-short) est plus spécifique.
    '.ordo-siren-host{max-width:none!important;min-width:0!important;grid-column:1/-1}',
    '.ordo-siren-banner{background:var(--neutral-100, #f7f7fb);border:1px solid var(--base-200, #0c0e1633);border-radius:4px;padding:12px 14px;margin-bottom:10px}',
    '.ordo-siren-banner strong{display:block;margin-bottom:2px}',
    '.ordo-siren-alt{margin-top:6px}',
    '.ordo-siren-direct{margin-top:14px;padding-top:12px;border-top:1px solid var(--base-100, #0c0e161a)}',
    '.ordo-siren-direct>.ordo-siren-muted:first-child{margin-bottom:6px}',
    '.ordo-siren-row{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}',
    '.ordo-siren-row input{flex:1 1 160px;min-width:0}',
    '.ordo-siren-row .ordo-siren-cp{flex:0 1 240px}',
    // Mobile (point de rupture Webflow) : un champ par ligne, pleine largeur,
    // comme les autres champs du formulaire.
    '@media (max-width:479px){.ordo-siren-row input,.ordo-siren-row .ordo-siren-cp{flex-basis:100%}}',
    '.ordo-siren-btn[disabled]{opacity:.5;cursor:default}',
    '.ordo-siren-list{list-style:none;margin:0;padding:0;border:1px solid var(--base-200, #0c0e1633);border-radius:4px;overflow:hidden}',
    '.ordo-siren-list li{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-top:1px solid var(--base-100, #0c0e161a)}',
    '.ordo-siren-list li .ordo-siren-btn{flex:0 0 auto;white-space:nowrap}',
    '.ordo-siren-list li:first-child{border-top:0}',
    '.ordo-siren-list li:hover{background:var(--neutral-100, #f7f7fb)}',
    '.ordo-siren-muted{color:var(--neutral-500, #47505c);font-size:13px}',
    '.ordo-siren-error{color:var(--error-700, #ba1b1b);margin-top:6px}',
    '.ordo-siren-warn{color:var(--warning-800, #864e0e);margin-top:6px}',
    '.ordo-siren-card{border:1px solid var(--base-200, #0c0e1633);border-radius:4px;padding:12px 14px;margin-top:8px}',
    '.ordo-siren-link{background:none;border:0;padding:0;color:var(--primary-500, #3454f6);text-decoration:underline;cursor:pointer;font:inherit}',
    '.ordo-siren-done{background:var(--success-50, #f2fdf5);border:1px solid var(--success-200, #bbf7d0);border-radius:4px;padding:12px 14px}'
  ].join('');

  function injectStyles() {
    if (document.getElementById('ordo-siren-styles')) return;
    var style = el('style');
    style.id = 'ordo-siren-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  /** Message (alerte ou erreur), marqué pour être retrouvé quelle que soit la présentation. */
  function notice(text, kind) {
    var node = el('div', kind === 'warn' ? C['finder-alerte'] : C['finder-erreur'], text);
    node.setAttribute('data-ordo-message', kind === 'warn' ? 'alerte' : 'erreur');
    return node;
  }

  function setError(container, message, kind) {
    var old = container.querySelector('[data-ordo-message]');
    if (old) old.parentNode.removeChild(old);
    if (!message) return;
    container.appendChild(notice(message, kind));
  }

  function messageFor(err) {
    var status = err && err.status;
    var code = err && err.code;
    if (status === 401) return 'Votre session a expiré : reconnectez-vous puis réessayez.';
    if (code === 'interne') return 'Les internes n\'ont pas besoin de renseigner de SIREN.';
    if (code === 'unknown_siren') return 'Ce numéro est inconnu du répertoire SIRENE. Vérifiez les chiffres.';
    if (code === 'closed') return 'Cette entreprise apparaît fermée dans le répertoire SIRENE. Vérifiez votre numéro.';
    if (code === 'invalid_number') return 'Numéro invalide : 9 chiffres (SIREN) ou 14 chiffres (SIRET).';
    if (code === 'upstream_rejected' || code === 'invalid_query' || code === 'invalid_departement') return 'Recherche impossible avec ces critères : essayez un autre nom ou département, ou saisissez votre numéro.';
    if (status === 429 || status === 503) return 'Service momentanément indisponible, réessayez dans quelques secondes.';
    if (status === 0 || !status) return 'Connexion impossible. Vérifiez votre réseau puis réessayez.';
    return 'Une erreur est survenue. Réessayez, ou saisissez votre numéro directement.';
  }

  function reportIfActionable(context, err) {
    var status = err && err.status;
    if (status === 401) {
      console.warn(PREFIX, 'Session expired (401)');
      return;
    }
    if (status === 400 || status === 404 || status === 409 || status === 429 || status === 503) return;
    if (window.OrdoErrorReporter) window.OrdoErrorReporter.report(context, err);
  }

  /**
   * Échec d'une recherche (apiSearch). Sans réponse HTTP (`network`) : jamais signalé sur la
   * recherche AUTOMATIQUE, que le membre n'a pas demandée et qui meurt presque toujours avec la
   * page quittée en vol (du 19/11 au 01/12/2026, 23 des 27 signalements, tous sans statut, sans
   * aucune saisie avant) ; sur un geste du membre, par reportNetwork, qui écarte la requête
   * morte avec sa page. Le reste (5xx, réponse illisible, bug) suit reportIfActionable.
   */
  function reportSearchFailure(context, err, auto) {
    if (err && err.network) {
      if (auto) return;
      var reporter = window.OrdoErrorReporter;
      if (reporter && typeof reporter.reportNetwork === 'function') {
        reporter.reportNetwork(context, err);
        return;
      }
    }
    reportIfActionable(context, err);
  }

  // --- État « Renseigné » ------------------------------------------------------

  function renderDone(info) {
    clear(root);
    var box = el('div', C['finder-fait']);
    var who = [info.name, info.commune].filter(Boolean).join(', ');
    box.appendChild(el('div', null, 'Vos factures électroniques seront adressées au SIREN ' + formatSiren(info.siren) + (who ? ' (' + who + ')' : '') + '.'));
    if (info.etat === 'C') {
      box.appendChild(notice('Cette entreprise apparaît fermée dans le répertoire SIRENE, merci de vérifier.', 'warn'));
    }
    if (info.siretNote) {
      box.appendChild(el('div', C['finder-note'], 'L\'établissement saisi est introuvable ou fermé dans le répertoire SIRENE : seul le SIREN a été enregistré, ce qui suffit pour vos factures.'));
    }
    var edit = el('button', C['finder-lien'], 'Modifier');
    edit.type = 'button';
    edit.addEventListener('click', function() {
      track('siren_finder_open', { from: 'done' });
      renderEmpty();
    });
    box.appendChild(el('div', C['finder-note'])).appendChild(edit);
    root.appendChild(box);
    marquerEtat(true);
  }

  /**
   * État lu par profile-overview.js (carte remontée et badge « À compléter » tant que le SIREN manque) :
   * « renseigne » à l'état « Renseigné » et quand le membre rouvre le formulaire par « Modifier » (un SIRET
   * refusé par la clé n'efface pas un SIREN valide), « vide » sinon.
   */
  function marquerEtat(renseigne) {
    var ok = renseigne || !!(normalizeNumber(state.siret) || normalizeNumber(state.siren));
    root.setAttribute('data-ordo-siren-etat', ok ? 'renseigne' : 'vide');
  }

  // --- État « Vide » : bandeau + onglets ------------------------------------------

  var activeTab = 'search';

  function renderEmpty() {
    clear(root);
    var banner = el('div', C['finder-bandeau']);
    banner.setAttribute('data-ordo-finder-bandeau', '1');
    banner.appendChild(el('strong', C['finder-titre'], 'Vos factures électroniques ont besoin de votre SIREN'));
    banner.appendChild(el('span', C['finder-note'], 'Le SIREN correspond aux 9 premiers chiffres de votre SIRET. Il sert uniquement à adresser vos factures électroniques à votre plateforme de facturation.'));
    // Dans la carte de Mon profil, le texte de la carte dit déjà tout : pas de bandeau (présentation
    // d'origine : masqué par profile-overview.js).
    if (!(DESSIN && root.closest('[data-ordo-v2]'))) root.appendChild(banner);

    // Un seul bouton d'action par mode : le mode alternatif est un lien texte
    // (altLink) sous le formulaire, pas un second bouton « Rechercher ».
    var panel = el('div', DESSIN ? '' : 'ordo-siren-panel');
    root.appendChild(panel);
    if (activeTab === 'search') renderSearch(panel); else renderNumber(panel);
    marquerEtat();
  }

  function switchMode(mode) {
    activeTab = mode;
    renderEmpty();
  }

  function altLink(text, label, onClick) {
    var line = el('div', C['finder-note-haut'], text + ' ');
    var link = el('button', C['finder-lien'], label);
    link.type = 'button';
    link.addEventListener('click', onClick);
    line.appendChild(link);
    return line;
  }

  // --- Onglet recherche ------------------------------------------------------------

  function renderSearch(panel) {
    var row = el('div', C['finder-ligne']);
    var nameInput = el('input', C['finder-champ']);
    nameInput.type = 'text';
    nameInput.placeholder = 'Nom et prénom, ou raison sociale';
    nameInput.value = (state.prenom + ' ' + state.nom).trim();
    nameInput.setAttribute('aria-label', 'Nom de l\'entreprise ou du praticien');
    nameInput.maxLength = 80;
    var cpInput = el('input', C['finder-champ-cp']);
    cpInput.type = 'text';
    cpInput.placeholder = 'CP ou département (facultatif)';
    cpInput.value = memberPostalCode() || billingPostalCode();
    cpInput.setAttribute('aria-label', 'Code postal ou département (facultatif)');
    cpInput.maxLength = 5;
    var btn = el('button', C['finder-bouton'], 'Rechercher');
    btn.type = 'button';
    row.appendChild(nameInput);
    row.appendChild(cpInput);
    row.appendChild(btn);
    panel.appendChild(row);

    var results = el('div');
    panel.appendChild(results);

    // La saisie directe reste visible sous la recherche au lieu d'être un lien
    // vers un autre panneau : 3 des 4 premiers enregistrements en production
    // sont venus de ce chemin, et une recherche vide ne doit pas obliger le
    // membre à comprendre qu'une autre porte existe ailleurs.
    var direct = el('div', C['finder-direct']);
    direct.appendChild(el('div', C['finder-note-bas'], 'Ou, si vous le connaissez, saisissez directement votre numéro :'));
    renderNumber(direct, { altLink: false });
    panel.appendChild(direct);

    var lastKey = '';
    var withoutActivity = false;
    var searchedOnce = false;
    var pausedUntil = 0; // après un 429/503 : plus de recherche automatique jusque-là
    var suggestPending = null; // { k, p } : une seule demande de suggestion en vol par nom et département

    function canSuggest(dep) {
      return !state.suggestionShown && !withoutActivity && !suggestionDeclined() && !!state.nom && !!state.prenom
        && !!dep && !suggestionKnownNone(dep);
    }

    // La suggestion d'un département, partagée entre la recherche automatique et celle du membre
    // si les deux se croisent. « Rien » est retenu (SUGGEST_NONE_DAYS) ; un échec ne l'est pas.
    function fetchSuggest(dep) {
      var k = suggestKey(dep);
      if (suggestPending && suggestPending.k === k) return suggestPending.p;
      var p = apiSearch({ mode: 'suggest', prenom: state.prenom, nom: state.nom, dep: dep }).then(function(sug) {
        var list = (sug && sug.results) || [];
        if (list.length !== 1) rememberSuggestionNone(dep);
        return { results: list.length === 1 ? list : [] };
      });
      suggestPending = { k: k, p: p };
      var done = function() { if (suggestPending && suggestPending.p === p) suggestPending = null; };
      p.then(done, done);
      return p;
    }

    function showSuggestion(s, dep) {
      state.suggestionShown = true;
      track('siren_suggestion_shown');
      s.scope = 'dep:' + dep; // la suggestion est toujours départementale (T4)
      renderSuggestion(results, s, function() {
        // « Non » → recherche classique
        safeSet(DECLINE_KEY, String(Date.now()));
        track('siren_suggestion_declined');
        lastKey = '';
        run(true);
      });
    }

    // Une chaîne est vivante si elle est la dernière lancée ET si le panneau
    // n'a pas été remplacé (changement d'onglet : le minuteur du debounce et
    // les requêtes en vol survivent aux inputs détachés).
    function alive(key) {
      return key === lastKey && nameInput.isConnected;
    }

    function whereLabel(loc) {
      return loc.cp ? ' pour ce code postal' : (loc.dep ? ' dans ce département' : '');
    }

    /**
     * Échelle d'une recherche demandée (clic ou Entrée) : [zone saisie, santé]
     * → [département, santé] si un code postal ne donne rien (cabinet dans un
     * autre arrondissement que le domicile) → [même zone, toutes activités]
     * (SEL, sociétés, pharmacies…). Une frappe au clavier s'arrête au premier
     * barreau : pas de copie « non-diffusion » ni de rafale sur un nom incomplet.
     */
    function ladder(loc, full) {
      if (withoutActivity) return [{ loc: loc, act: '0', note: '' }];
      var steps = [{ loc: loc, act: '1', note: '' }];
      if (!full) return steps;
      // C'est le filtre « santé » qui bloque en pratique, pas la localisation :
      // sur les 14 premiers jours en production, 17 recherches « santé + code
      // postal » sur 19 sont revenues vides, alors que les 4 recherches lancées
      // sans filtre d'activité ont toutes trouvé quelque chose. Une SELARL, une
      // SCI ou une holding au nom du praticien n'a pas de code NAF de santé, et
      // l'API indexe déjà les dirigeants : elle est trouvable, le filtre
      // l'écarte. On élargit donc l'activité AVANT la zone, ce qui garde la
      // liste courte et locale (moins d'homonymes qu'un département entier).
      steps.push({ loc: loc, act: '0', note: 'Aucun cabinet médical ou paramédical à ce nom' + whereLabel(loc) + ' ; voici toutes les entreprises correspondantes :' });
      if (loc.cp) {
        var dep = { valid: true, cp: '', dep: loc.dep, scope: 'dep:' + loc.dep };
        steps.push({ loc: dep, act: '0', note: 'Rien à ce code postal ; voici tout le département :' });
      }
      return steps;
    }

    /**
     * `auto` : recherche AUTOMATIQUE, sans geste du membre (chargement avec un code postal,
     * arrivée de l'adresse de facturation) : suggestion puis recherche par nom, échelle complète,
     * comme avant le 12/11/2026. Revenue vide, elle est retenue (AUTO_NONE_DAYS) pour ce nom et
     * cette zone et n'est pas refaite aux visites suivantes ; le geste du membre, lui, cherche
     * toujours. Entre le 12/11 et le 19/11 seule la suggestion partait sans geste : les saisies
     * par nom sont tombées de 17 à 12 par semaine.
     */
    function run(force, auto) {
      if (!nameInput.isConnected) return; // minuteur périmé d'un panneau remplacé
      if (!force && Date.now() < pausedUntil) return;
      var q = nameInput.value.replace(/\s+/g, ' ').trim();
      // Localisation facultative : code postal (filtre exact) ou département,
      // sinon recherche nationale (10 premiers résultats). Fournie mais invalide
      // (même liste que le serveur) = refusée ici, avec notre message.
      var loc = locationFromInput(cpInput.value);
      if (q.length < 3 || !loc.valid) {
        if (force) setError(panel, q.length < 3 ? 'Indiquez au moins 3 caractères.' : 'Code postal (5 chiffres) ou département invalide.');
        return;
      }
      var key = q + '|' + loc.scope + '|' + (withoutActivity ? 0 : 1);
      if (auto && autoKnownNone(key)) return;
      if (!force && key === lastKey) return;
      lastKey = key;
      // Échelle complète sur une recherche demandée (clic, Entrée) ET sur la
      // toute première du membre (premier focus, avec le nom et le code postal
      // préremplis) : c'est elle qui le laissait devant une liste vide. Les
      // frappes suivantes restent au premier barreau pour ne pas multiplier les
      // appels SIRENE à chaque pause de saisie.
      var full = force || !searchedOnce;
      searchedOnce = true;
      setError(panel, '');
      clear(results);
      results.appendChild(el('div', C['finder-note'], 'Recherche en cours…'));
      btn.disabled = true;

      var first = canSuggest(loc.dep) ? fetchSuggest(loc.dep) : Promise.resolve({ results: [] });
      var steps = ladder(loc, full);

      function step(i) {
        var s = steps[i];
        track('siren_search', { mode: 'name', act: s.act === '1' ? 1 : 0, scope: s.loc.scope, step: i });
        return apiSearch({ mode: 'name', q: q, cp: s.loc.cp, dep: s.loc.cp ? '' : s.loc.dep, act: s.act }).then(function(body) {
          if (!alive(key)) return;
          var list = body.results || [];
          if (list.length || i === steps.length - 1) {
            // Toute l'échelle automatique est revenue vide : pas refaite avant AUTO_NONE_DAYS.
            // Un échec (barreau en panne, 429/503) n'est jamais retenu.
            if (auto && !list.length) rememberAutoNone(key);
            renderResults(results, list, body.total || 0, s.loc, s.act === '0', s.note);
            return;
          }
          return step(i + 1);
        }, function(err) {
          if (!alive(key)) return;
          if (i === 0) throw err; // première requête : traitée par le catch général
          // Un barreau de repli a échoué (429, 503…) : on garde l'état honnête du
          // barreau précédent (« aucun résultat »), avec le lien pour élargir à la main.
          reportSearchFailure('SirenFinder.search.fallback', err, auto);
          renderResults(results, [], 0, steps[i - 1].loc, steps[i - 1].act === '0', '');
        });
      }

      first.catch(function() { return { results: [] }; }).then(function(sug) {
        if (!alive(key)) return;
        if (sug && sug.results && sug.results.length === 1) {
          showSuggestion(sug.results[0], loc.dep);
          btn.disabled = false;
          return;
        }
        return step(0);
      }).catch(function(err) {
        if (!alive(key)) return;
        clear(results);
        if (err && (err.status === 429 || err.status === 503)) {
          // Repos local : plus de recherche automatique pendant quelques secondes
          // (Retry-After n'est pas lisible cross-origin ; la fenêtre IP est de 60 s).
          pausedUntil = Date.now() + (err.status === 429 ? 20000 : 10000);
          lastKey = '';
          if (!force) {
            results.appendChild(el('div', C['finder-note'], err.status === 429
              ? 'Trop de recherches d\'affilée : cliquez sur Rechercher dans quelques secondes.'
              : 'Le répertoire SIRENE ne répond pas pour le moment : cliquez sur Rechercher dans un instant.'));
            return;
          }
        }
        setError(panel, messageFor(err));
        reportSearchFailure('SirenFinder.search', err, auto);
      }).then(function() {
        // Ne pas réactiver le bouton depuis une chaîne périmée (double recherche).
        if (key === lastKey || lastKey === '') btn.disabled = false;
      });
    }

    function renderResults(container, list, total, loc, unfilteredStep, note) {
      clear(container);
      var unfiltered = withoutActivity || unfilteredStep;
      var where = whereLabel(loc);
      if (!list.length) {
        container.appendChild(el('div', C['finder-note'], unfiltered
          // Près de 4 praticiens sur 10 ont demandé la non-diffusion à l'INSEE
          // (mesuré à la calibration) : aucune recherche par nom ne les trouvera
          // jamais. Le dire, et pointer le champ numéro juste en dessous.
          ? 'Aucune entreprise à ce nom' + where + '. Beaucoup de praticiens ont demandé la non-diffusion de leurs données à l\'INSEE : leur entreprise n\'apparaît alors dans aucune recherche par nom. Saisissez votre numéro ci-dessous, il reste vérifié auprès du répertoire.'
          : 'Aucun résultat avec ce nom' + where + ' : cliquez sur Rechercher pour élargir à toutes les activités.'));
      } else {
        if (note) container.appendChild(el('div', C['finder-note'], note));
        var ul = el('ul', C['finder-liste']);
        list.forEach(function(c) {
          c.scope = loc.scope; // portée réelle de la liste d'où vient ce choix
          var li = el('li', C['finder-item']);
          li.appendChild(el('span', C['finder-libelle'], candidateLabel(c)));
          var pick = el('button', C['finder-choix'], 'C\'est moi');
          pick.type = 'button';
          pick.addEventListener('click', function() { confirmCandidate(c, 'search', li); });
          li.appendChild(pick);
          ul.appendChild(li);
        });
        container.appendChild(ul);
        if (total > list.length) {
          container.appendChild(el('div', C['finder-note'], total + ' résultats, seuls les ' + list.length + ' premiers sont affichés : précisez le nom' + (loc.cp ? '' : (loc.dep ? ' ou indiquez votre code postal' : ' ou ajoutez un code postal')) + '.'));
        }
      }
      // Quand la liste est déjà élargie à toutes les activités, il n'y a plus
      // rien à proposer ici : le champ numéro est juste en dessous du panneau.
      if (!unfiltered) {
        var more = el('div', C['finder-note']);
        var link = el('button', C['finder-lien'], 'Je ne trouve pas mon entreprise');
        link.type = 'button';
        link.addEventListener('click', function() {
          withoutActivity = true;
          run(true);
        });
        more.appendChild(link);
        container.appendChild(more);
      }
    }

    var debounced = debounce(function() { run(false); }, DEBOUNCE_MS);
    nameInput.addEventListener('input', debounced);
    cpInput.addEventListener('input', debounced);
    nameInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); run(true); } });
    cpInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); run(true); } });
    btn.addEventListener('click', function() { run(true); });

    // La recherche du membre part à son premier geste (focus d'un champ), échelle complète.
    // Une suggestion déjà à l'écran reste : la frappe relancera la recherche.
    var once = function() {
      nameInput.removeEventListener('focus', once);
      cpInput.removeEventListener('focus', once);
      if (!state.suggestionShown) run(false);
    };
    nameInput.addEventListener('focus', once);
    cpInput.addEventListener('focus', once);
    // Sans geste, la recherche automatique (run(false, true)), quand le département est connu :
    // au chargement par le code postal du profil, sinon à l'arrivée de l'adresse de facturation.
    // Jamais quand la carte est masquée (interne, salarié sans SIREN) : pas de requête SIRENE
    // sans intention.
    if (!carteMasquee() && nameInput.value.length >= 3 && locationFromInput(cpInput.value).dep) {
      run(false, true);
    } else {
      // L'adresse de facturation arrive après coup (ouverture de l'onglet Facturation) : son
      // code postal sert, une seule fois, si le membre n'a encore rien fait.
      var surAdresse = function() {
        if (!panel.isConnected || searchedOnce) {
          document.removeEventListener('ordo:adresse-facturation', surAdresse);
          return;
        }
        var cp = billingPostalCode();
        if (!cp || cpInput.value || carteMasquee() || nameInput.value.length < 3) return;
        document.removeEventListener('ordo:adresse-facturation', surAdresse);
        cpInput.value = cp;
        run(false, true);
      };
      document.addEventListener('ordo:adresse-facturation', surAdresse);
    }
  }

  function suggestionDeclined() {
    var at = Number(safeGet(DECLINE_KEY) || 0);
    return at > 0 && (Date.now() - at) < DECLINE_DAYS * 86400000;
  }

  /** Clé d'une suggestion : elle ne dépend que du nom, du prénom et du département. */
  function suggestKey(dep) {
    return [state.nom, state.prenom, dep].join('|').toLowerCase();
  }

  function suggestionKnownNone(dep) {
    try {
      var v = JSON.parse(safeGet(SUGGEST_NONE_KEY) || 'null');
      return !!v && v.k === suggestKey(dep) && (Date.now() - Number(v.at || 0)) < SUGGEST_NONE_DAYS * 86400000;
    } catch (e) {
      return false;
    }
  }

  function rememberSuggestionNone(dep) {
    safeSet(SUGGEST_NONE_KEY, JSON.stringify({ k: suggestKey(dep), at: Date.now() }));
  }

  /** Recherche automatique revenue vide : clé = nom cherché, zone, filtre d'activité. */
  function autoKnownNone(key) {
    try {
      var v = JSON.parse(safeGet(AUTO_NONE_KEY) || 'null');
      return !!v && v.k === String(key).toLowerCase() && (Date.now() - Number(v.at || 0)) < AUTO_NONE_DAYS * 86400000;
    } catch (e) {
      return false;
    }
  }

  function rememberAutoNone(key) {
    safeSet(AUTO_NONE_KEY, JSON.stringify({ k: String(key).toLowerCase(), at: Date.now() }));
  }

  // --- Suggestion (« Est-ce votre entreprise ? ») ----------------------------------------

  function renderSuggestion(container, c, onDecline) {
    clear(container);
    var card = el('div', C['finder-carte']);
    card.appendChild(el('strong', DESSIN ? C['finder-titre'] : null, 'Est-ce votre entreprise ?'));
    card.appendChild(el('div', null, candidateLabel(c)));
    card.appendChild(el('div', C['finder-note'], 'Proposition issue du répertoire SIRENE de l\'INSEE à partir de votre nom et de votre département. Rien n\'est enregistré sans votre confirmation.'));
    var row = el('div', C['finder-ligne-haut']);
    if (!DESSIN) row.style.marginTop = '10px';
    var yes = el('button', C['finder-bouton'], 'Oui, c\'est moi');
    yes.type = 'button';
    var no = el('button', C['finder-bouton-secondaire'], 'Non');
    no.type = 'button';
    yes.addEventListener('click', function() {
      track('siren_suggestion_confirmed');
      confirmCandidate(c, 'suggestion', card);
    });
    no.addEventListener('click', onDecline);
    row.appendChild(yes);
    row.appendChild(no);
    card.appendChild(row);
    container.appendChild(card);
  }

  // --- Onglet numéro ---------------------------------------------------------------------

  function renderNumber(panel, opts) {
    opts = opts || {};
    var row = el('div', C['finder-ligne']);
    var numInput = el('input', C['finder-champ']);
    numInput.type = 'text';
    numInput.inputMode = 'numeric';
    numInput.placeholder = 'SIREN ou SIRET';
    numInput.setAttribute('aria-label', 'SIREN ou SIRET');
    numInput.maxLength = 20;
    var btn = el('button', C['finder-bouton'], 'Vérifier');
    btn.type = 'button';
    btn.disabled = true;
    row.appendChild(numInput);
    row.appendChild(btn);
    panel.appendChild(row);
    var out = el('div');
    panel.appendChild(out);
    // Pas de renvoi vers la recherche quand ce bloc est déjà sous elle.
    if (opts.altLink !== false) {
      panel.appendChild(altLink('Vous ne connaissez pas votre numéro ?', 'Rechercher par nom', function() { switchMode('search'); }));
    }

    numInput.addEventListener('input', function() {
      var d = digits(numInput.value);
      var ok = normalizeNumber(d);
      btn.disabled = !ok;
      if (d.length === 9 || d.length === 14) {
        setError(panel, ok ? '' : 'Ce numéro ne passe pas le contrôle de validité : vérifiez les chiffres.');
      } else {
        setError(panel, '');
      }
    });

    function verify() {
      var num = normalizeNumber(numInput.value);
      if (!num) return;
      clear(out);
      out.appendChild(el('div', C['finder-note'], 'Vérification dans le répertoire SIRENE…'));
      btn.disabled = true;
      track('siren_search', { mode: 'number' });
      apiSearch({ mode: 'number', n: num.siret || num.siren }).then(function(body) {
        clear(out);
        var c = body.results && body.results[0];
        if (!c) {
          setError(panel, 'Ce numéro est inconnu du répertoire SIRENE. Vérifiez les chiffres.');
          return;
        }
        var card = el('div', C['finder-carte']);
        card.appendChild(el('div', null, candidateLabel(c) + (c.etat === 'C' ? ' (fermée)' : ' (active)')));
        if (c.diffusion === 'P') {
          card.appendChild(el('div', C['finder-note'], 'Entreprise non diffusible : le nom n\'est pas affiché, vérifiez la commune et l\'activité.'));
        } else if (state.nom && !nameMatches(state.nom, c.nom)) {
          card.appendChild(notice('Ce numéro correspond à « ' + c.nom + ' ». Est-ce bien votre structure ?', 'warn'));
        }
        if (num.siret && c.siret_known === false) {
          card.appendChild(notice('Cet établissement (14 chiffres) est introuvable dans le répertoire : seul le SIREN sera enregistré. Vérifiez les 5 derniers chiffres si vous tenez au SIRET.', 'warn'));
        } else if (num.siret && c.siret_etat === 'F') {
          card.appendChild(notice('Cet établissement est fermé dans le répertoire : seul le SIREN sera enregistré.', 'warn'));
        }
        if (c.etat === 'C') {
          card.appendChild(notice('Cette entreprise est fermée dans le répertoire SIRENE : elle ne peut pas recevoir vos factures. Vérifiez votre numéro.'));
        } else {
          var confirm = el('button', C['finder-confirmer'], 'Confirmer');
          confirm.type = 'button';
          if (!DESSIN) confirm.style.marginTop = '10px';
          confirm.addEventListener('click', function() {
            c.siret_chosen = num.siret;
            confirmCandidate(c, 'number', card);
          });
          card.appendChild(confirm);
        }
        out.appendChild(card);
      }).catch(function(err) {
        clear(out);
        setError(panel, messageFor(err));
        reportSearchFailure('SirenFinder.number', err, false);
      }).then(function() {
        btn.disabled = !normalizeNumber(numInput.value);
      });
    }

    btn.addEventListener('click', verify);
    numInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); verify(); } });
  }

  // Garde-fou de plausibilité côté affichage (le serveur trace la même chose).
  function nameMatches(nom, nomComplet) {
    var norm = function(s) {
      return String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s'-]/g, ' ').split(/[\s'-]+/).filter(Boolean);
    };
    var wanted = norm(nom).filter(function(t) { return t.length > 2; });
    var have = norm(nomComplet);
    if (!wanted.length) return true;
    return wanted.every(function(t) { return have.indexOf(t) !== -1; });
  }

  // --- Enregistrement ------------------------------------------------------------------------

  function confirmCandidate(c, mode, sourceNode) {
    var buttons = sourceNode ? sourceNode.querySelectorAll('button') : [];
    for (var i = 0; i < buttons.length; i++) buttons[i].disabled = true;
    // Établissement qui a fait correspondre la recherche (sinon le siège) ; le serveur
    // ne conserve le SIRET que s'il le retrouve dans SIRENE.
    var siret = c.siret_chosen || c.siret || c.siret_siege || null;
    setError(root, '');
    // Portée de la recherche qui a produit ce choix, portée par le candidat lui-même
    // (un homonyme pris dans une liste nationale est le cas que la réconciliation
    // vérifie en priorité ; « number » = numéro saisi par le membre).
    var scope = c.scope || (mode === 'number' ? 'number' : '');

    function attempt(retried) {
      return apiSelect(mode, c.siren, siret, scope).then(function(body) {
        state.siren = body.siren;
        state.siret = body.siret || body.siren;
        input.value = state.siret;
        if (window.OrdoMemberstack && window.OrdoMemberstack.customFields) {
          window.OrdoMemberstack.customFields.siret = state.siret;
        }
        patchSnapshot({ siret: state.siret }, { 'siren-name': body.name || '', 'siren-etat': 'A' });
        track('siren_selected', { mode: mode, source: body.source, name_match: body.name_match, stripe: body.stripe });
        if (body.stripe === 'failed') {
          // Memberstack est la source de vérité : enregistré côté membre, la projection Stripe sera rattrapée.
          console.warn(PREFIX, 'Saved in Memberstack, Stripe projection deferred (reconciliation)');
        }
        console.log(PREFIX, 'Saved', body.siren, 'source=' + body.source, 'match=' + body.name_match, 'stripe=' + body.stripe);
        renderDone({
          siren: body.siren,
          name: body.name,
          commune: body.commune,
          etat: 'A',
          siretNote: body.siret_status === 'unknown' || body.siret_status === 'closed'
        });
      }).catch(function(err) {
        if (!retried && err && (err.status === 503 || err.status === 429)) {
          // Le répertoire SIRENE freine (IP de sortie Netlify partagée) : le serveur
          // répond vite avec un Retry-After, et c'est ici, sans la limite des 10 s
          // d'une fonction, qu'on attend avant UN nouvel essai. Boutons désactivés
          // pendant l'attente : le membre ne doit pas devenir la boucle de relance.
          var delay = Math.min(Math.max(Number(err.retryAfter) || 3, 2), 15);
          setError(root, 'Le répertoire SIRENE est saturé : nouvel essai automatique dans ' + delay + ' s…', 'warn');
          track('siren_select_retry', { status: err.status, delay: delay });
          return new Promise(function(resolve) { setTimeout(resolve, delay * 1000); }).then(function() { return attempt(true); });
        }
        for (var j = 0; j < buttons.length; j++) buttons[j].disabled = false;
        if (err && err.code === 'interne') {
          hideAll();
          return;
        }
        setError(root, messageFor(err));
        reportIfActionable('SirenFinder.select', err);
      });
    }

    attempt(false);
  }

  // --- Visibilité (internes) ------------------------------------------------------------------

  /**
   * Le libellé « SIREN ou SIRET » est un frère de l'input, dans le même
   * .form-field-wrapper que le widget. Masquer seulement le widget et l'input
   * laissait donc le libellé seul au-dessus d'un trou. On masque la cellule
   * entière, en style inline pour passer devant la grille Webflow.
   */
  function fieldCell() {
    return input.parentNode;
  }

  function hideAll() {
    showRoot(false);
    input.style.display = 'none';
    var cell = fieldCell();
    if (cell && cell.style) cell.style.display = 'none';
  }

  function showAll() {
    showRoot(true);
    var cell = fieldCell();
    if (cell && cell.style) cell.style.display = '';
  }

  /**
   * Même règle que le serveur (siren-select isInterne) : le statut DÉCLARÉ fait
   * foi. Le plan interne ne compte plus : mesuré sur l'export du 2026-09-03,
   * 16 membres payants portent un vieux plan interne tout en ayant déclaré
   * Médecin ou Résident. Ils facturent, donc le bloc doit leur être visible ;
   * il leur était masqué ici et le serveur les refusait par 409. Ce miroir doit
   * rester aligné sur siren-select : sinon le membre voit le bloc, cherche,
   * puis se fait refuser au clic.
   */
  function isInterneMember() {
    return String(state.statut).trim().toLowerCase() === 'interne';
  }

  function plain(v) {
    return String(v == null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  }

  /** Salarié déclaré (« Salarie », « Salarié », SSA…) sans SIREN enregistré : rien à lui demander. */
  function isSalarieSansSiren() {
    return SALARIE_MODES.indexOf(plain(state.mode)) !== -1 && !normalizeNumber(state.siret || state.siren);
  }

  function carteMasquee() {
    return isInterneMember() || isSalarieSansSiren();
  }

  function applyVisibility() {
    if (carteMasquee()) hideAll(); else showAll();
  }

  function applyStatut(statut) {
    state.statut = statut || '';
    applyVisibility();
  }

  function applyMode(mode) {
    state.mode = mode || '';
    applyVisibility();
  }

  // --- Init ------------------------------------------------------------------------------------

  function init() {
    if (!DESSIN) injectStyles();
    input.style.display = 'none';
    input.setAttribute('aria-hidden', 'true');
    input.tabIndex = -1;
    var host = input.parentNode;
    if (host) {
      host.insertBefore(root, input.nextSibling);
      // Voir .ordo-siren-host : la cellule de grille du champ SIRET prend toute la ligne. Présentation
      // du Designer : la cellule porte la combo is-pleine-largeur, posée dans le Designer.
      if (!DESSIN) host.classList.add('ordo-siren-host');
    }

    var current = normalizeNumber(state.siret || state.siren);
    if (current) {
      state.siren = current.siren;
      renderDone({ siren: current.siren, name: (member.metaData && member.metaData['siren-name']) || '', commune: '', etat: (member.metaData && member.metaData['siren-etat']) || 'A' });
    } else {
      if (state.siret) {
        // Valeur héritée invalide (saisie libre d'avant le finder)
        renderEmpty();
        setError(root, 'Le numéro enregistré (' + state.siret + ') est invalide, merci de le corriger.');
      } else {
        renderEmpty();
      }
    }

    applyStatut(state.statut);
    // Impression réelle : un interne est dans la cohorte et charge le script,
    // mais applyStatut vient de masquer le bloc — il n'a rien vu. Suivre
    // l'ouverture AVANT ce masquage gonflerait l'étape « widget vu » de
    // l'entonnoir GA4 (cf. dimension rollout_enabled).
    if (!current && !root.hidden) track('siren_finder_open', { from: 'empty' });
    suivreCarteVue();
    var statutSelector = document.getElementById('mon-statut-2');
    if (statutSelector) {
      statutSelector.addEventListener('change', function(e) { applyStatut(e.target.value); });
    }
    // Le mode d'exercice change dans le formulaire (salarié, ou plus salarié) : la carte suit.
    var modeSelector = document.querySelector('select[data-ms-member="mode-dexercice"]');
    if (modeSelector) {
      modeSelector.addEventListener('change', function(e) { applyMode(e.target.value); });
    }
    console.log(PREFIX, 'Initialized', current ? '(siren set)' : '(empty)', 'statut=' + (state.statut || '?'), 'mode=' + (state.mode || '?'));
    if (!current) refreshFromMemberstack();
  }

  /**
   * Le snapshot `_ms-mem` peut être en retard sur le serveur (SIREN enregistré
   * depuis un autre appareil ou un autre onglet, snapshot réécrit par le SDK
   * avant notre patch…) : on relit le membre à la source, et si un SIREN
   * valide y est déjà, l'état « Renseigné » remplace le formulaire.
   */
  function refreshFromMemberstack() {
    waitForMemberstack().then(function(ms) {
      if (!ms || typeof ms.getCurrentMember !== 'function') return null;
      return Promise.resolve(ms.getCurrentMember({ useCache: false })).then(function(res) {
        var data = res && res.data;
        return data && data.customFields ? data : null;
      });
    }).then(function(fresh) {
      if (!fresh || normalizeNumber(state.siret)) return;
      var cur = normalizeNumber(fresh.customFields.siret || '');
      if (!cur) return;
      var meta = fresh.metaData || {};
      state.siret = String(fresh.customFields.siret);
      state.siren = cur.siren;
      input.value = state.siret;
      customFields.siret = state.siret;
      patchSnapshot({ siret: state.siret }, { 'siren-name': meta['siren-name'] || '', 'siren-etat': meta['siren-etat'] || 'A' });
      renderDone({ siren: cur.siren, name: meta['siren-name'] || '', commune: '', etat: meta['siren-etat'] || 'A' });
      applyVisibility(); // un salarié qui a bien un SIREN le revoit
      console.log(PREFIX, 'Snapshot was stale: SIREN loaded from Memberstack');
    }).catch(function(err) {
      console.warn(PREFIX, 'Member refresh failed (best effort):', err && err.message);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
