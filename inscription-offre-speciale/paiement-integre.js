/**
 * Ordotype Inscription Offre Speciale - Paiement sur Ordotype
 *
 * Chargé par loader.js à la place de shared/stripe-checkout.js, quand la fiche de
 * l'offre l'allume (window.PAIEMENT_INTEGRE) ou, sur les pages à l'essai, avec
 * `?paiement=integre` (ou `carte`) dans l'adresse. Sinon, et toujours avec
 * `?paiement=stripe`, la page garde son parcours habituel.
 *
 * Le bouton de l'offre dépose l'offre dans sessionStorage puis ouvre /souscription, où
 * paiement/paiement.js demande la session Stripe et affiche le formulaire. Rien de
 * secret ne passe par ce dépôt, et le serveur refait tous ses contrôles.
 *
 * Membre sans client Stripe en cache, bouton absent ou stockage indisponible :
 * shared/stripe-checkout.js est chargé et la page se comporte comme d'habitude.
 *
 * Required DOM elements (gabarit d'offre) :
 * - #signup-rempla-from-decouverte - bouton Memberstack natif, masqué ici
 * - #signup-rempla-stripe-customer - bouton de l'offre
 * - .inscr-p_title - nom de l'offre, repris en tête de /souscription
 *
 * ES2019 max (cf. eslint.config.js).
 */
(function() {
    'use strict';

    var PREFIX = '[PaiementIntegre]';
    var BASE = 'https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main';
    var PAGE_PAIEMENT = '/souscription';
    var STORAGE_KEY = 'ordo-paiement-offre';
    var STRIPE_JS = 'https://js.stripe.com/clover/stripe.js';
    // Clé publique, la même que dans paiement/paiement.js.
    var CLE_PUBLIABLE = 'pk_live_51K2AysKEPftl7d7ikrHBvUaOugdnljtnLiepcpyYAEleyKPHTwKYeN6sYZx87W2YD8f1U0czoAqpinOUsbUzZLdu00enzfCHba';
    var REDIRECT_LABEL = 'Patientez…';
    // Cette page, parcours habituel : le paramètre l'emporte sur l'interrupteur de l'offre.
    var PAGE_HABITUELLE = window.location.pathname + '?paiement=stripe';

    var config = window.STRIPE_CHECKOUT_CONFIG || {};
    var inscriptionPreparee = false;
    var btnMemberstack = document.getElementById(config.btnNoStripeId || 'signup-rempla-from-decouverte');
    var btnStripe = document.getElementById(config.btnStripeId || 'signup-rempla-stripe-customer');

    function report(err) {
        try {
            if (window.OrdoErrorReporter) window.OrdoErrorReporter.report('PaiementIntegre', err);
        } catch (e) {
            // never throw from the reporting path
        }
    }

    function parcoursHabituel(raison) {
        console.log(PREFIX, 'Parcours habituel :', raison);
        var script = document.createElement('script');
        script.crossOrigin = 'anonymous';
        script.src = BASE + '/shared/stripe-checkout.js';
        script.onerror = function() { report(new Error('Failed to load: ' + script.src)); };
        document.head.appendChild(script);
    }

    function mode() {
        try {
            return new URLSearchParams(window.location.search).get('paiement') === 'carte' ? 'carte' : 'integre';
        } catch (e) {
            return 'integre';
        }
    }

    function nomDeLOffre() {
        var titre = document.querySelector('.inscr-p_title');
        return titre ? titre.textContent.replace(/\s+/g, ' ').trim() : '';
    }

    function deposer() {
        var offre = {
            v: 1,
            mode: mode(),
            nom: nomDeLOffre(),
            option: config.option || 'offre-speciale',
            priceId: config.priceId,
            couponId: config.couponId,
            successUrl: config.successUrl,
            cancelUrl: config.cancelUrl,
            paymentMethods: config.paymentMethods,
            // `page` : parcours habituel. `retour` : la page telle qu'elle a été ouverte.
            page: PAGE_HABITUELLE,
            retour: window.location.pathname + window.location.search
        };
        try {
            sessionStorage.setItem(STORAGE_KEY, JSON.stringify(offre));
            return sessionStorage.getItem(STORAGE_KEY) !== null;
        } catch (e) {
            return false;
        }
    }

    function labelElement(btn) {
        var node = btn;
        while (node.children && node.children.length === 1) node = node.children[0];
        return (node.children && node.children.length === 0) ? node : null;
    }

    // Le navigateur garde les fichiers de Stripe pour la page suivante.
    function preparerStripe() {
        if (mode() === 'integre') {
            if (document.readyState === 'complete') preparerLIban();
            else window.addEventListener('load', preparerLIban);
            return;
        }
        var link = document.createElement('link');
        link.rel = 'prefetch';
        link.as = 'script';
        link.href = STRIPE_JS;
        document.head.appendChild(link);
    }

    // Un champ IBAN vide est posé hors de vue, puis retiré dès qu'il est chargé : celui de
    // /souscription s'affiche alors sans attendre ses fichiers. Un échec ici est sans effet
    // pour le membre, /souscription recharge ce qui manque.
    function preparerLIban() {
        var script = document.createElement('script');
        script.src = STRIPE_JS;
        script.onload = function() {
            try {
                var bloc = document.createElement('div');
                bloc.hidden = true;
                document.body.appendChild(bloc);
                var element = window.Stripe(CLE_PUBLIABLE, { locale: 'fr' }).elements({ locale: 'fr' })
                    .create('iban', { supportedCountries: ['SEPA'] });
                element.on('ready', function() {
                    element.destroy();
                    bloc.remove();
                });
                element.mount(bloc);
            } catch (e) {
                console.warn(PREFIX, 'Champ IBAN non préparé', e && e.name);
            }
        };
        document.head.appendChild(script);
    }

    function brancher() {
        var label = labelElement(btnStripe);
        var texte = label ? label.textContent : '';

        if (btnMemberstack) btnMemberstack.style.display = 'none';
        btnStripe.classList.remove('hidden');
        btnStripe.style.display = 'flex';

        btnStripe.addEventListener('click', function(e) {
            e.preventDefault();
            // Nouveau dépôt au clic : une autre offre a pu être ouverte entre-temps.
            if (!deposer()) {
                window.location.href = PAGE_HABITUELLE;
                return;
            }
            if (label) label.textContent = REDIRECT_LABEL;
            window.location.href = PAGE_PAIEMENT;
        });

        // Retour arrière du navigateur : la page revient telle qu'elle a été quittée.
        window.addEventListener('pageshow', function(e) {
            if (e.persisted && label) label.textContent = texte;
        });

        preparerStripe();
        console.log(PREFIX, 'Le bouton de l\'offre ouvre', PAGE_PAIEMENT);
    }

    // Nouvel inscrit : il part vers le paiement dès son compte créé, sans revenir ici. Le
    // champ se prépare pendant qu'il remplit le formulaire, pas pour un simple visiteur.
    function preparerALInscription() {
        document.querySelectorAll('form[data-ordo-signup-redirect]').forEach(function(form) {
            form.addEventListener('focusin', function() {
                if (inscriptionPreparee) return;
                inscriptionPreparee = true;
                preparerStripe();
            });
        });
    }

    function clientStripe() {
        var ms = window.OrdoMemberstack;
        if (!ms) return Promise.resolve(null);
        if (ms.stripeCustomerId || typeof ms.waitFor !== 'function') return Promise.resolve(ms.stripeCustomerId || null);
        return ms.waitFor('stripeCustomerId').then(function(api) {
            return (api && api.stripeCustomerId) || null;
        });
    }

    if (!btnStripe) {
        parcoursHabituel('bouton de l\'offre absent');
    } else if (!config.priceId || !deposer()) {
        parcoursHabituel('offre incomplète ou stockage indisponible');
    } else {
        clientStripe().then(function(client) {
            if (client) brancher();
            else {
                preparerALInscription();
                parcoursHabituel('membre sans client Stripe');
            }
        }).catch(function(err) {
            report(err);
            parcoursHabituel('client Stripe illisible');
        });
    }
})();
