/**
 * Auto Checkout for Inscription En Cours
 * Creates Stripe checkout session and redirects immediately
 * Falls back to showing button if session creation fails
 *
 * Reads config from window.CMS_CHECKOUT_CONFIG (set by Webflow)
 * Falls back to localStorage values if CMS values are empty
 * Without a CMS priceId, payment methods come from localStorage first
 *
 * With `paiement=integre` (or `carte`) in the URL, set by offer pages paid on
 * ordotype.fr, no session is created here: the offer goes to /souscription.
 *
 * Usage in Webflow:
 * <script>
 * window.CMS_CHECKOUT_CONFIG = {
 *     priceId: "{{wf priceid}}",
 *     couponId: "{{wf couponid}}",
 *     successUrl: "{{wf successurl}}",
 *     cancelUrl: "{{wf cancelurl}}",
 *     paymentMethods: "{{wf payment-method-types}}".split(','),
 *     option: "{{wf option}}"
 * };
 * </script>
 * <script defer src=".../inscription-en-cours/auto-checkout.js"></script>
 */
(async function() {
    const PREFIX = '[AutoCheckout]';
    console.log(PREFIX, 'Initializing...');

    // GA4: the checkout session could not be created, so the user never reaches
    // Stripe. Pairs with stripe_signup_click, which only fires once a session
    // exists — without this event a broken checkout leaves no trace in analytics.
    function checkoutFailureReason(err) {
        const msg = (err && err.message) || '';
        const status = /Session API error:?\s*\(?(\d{3})/.exec(msg);
        if (status) return 'api_' + status[1];
        if (/Invalid (session payload|checkout session response)/.test(msg)) return 'invalid_payload';
        // Only a genuine fetch failure. A TypeError raised while reading a
        // property off a malformed response is a server problem, not a
        // connectivity one, and must not be filed as 'network'.
        if (err && err.name === 'TypeError' && /fetch|network|load failed|connection/i.test(msg)) {
            return 'network';
        }
        return 'other';
    }

    // The single source of `option` for this file. stripe_signup_click and
    // checkout_failed must report the same value or the failure rate per offer
    // divides one dimension value by another.
    function resolveOption() {
        const cfg = window.CMS_CHECKOUT_CONFIG || {};
        try {
            return cfg.option || localStorage.getItem('signup-option') || 'inscription-en-cours';
        } catch (e) {
            return cfg.option || 'inscription-en-cours';
        }
    }

    // Ce script est chargé directement par Webflow, sans passer par un loader :
    // shared/error-reporter.js n'est donc pas garanti présent. On délègue quand
    // il est là, sinon repli minimal.
    function reportSideEffect(err) {
        try {
            if (window.OrdoErrorReporter && window.OrdoErrorReporter.reportSideEffect) {
                window.OrdoErrorReporter.reportSideEffect('AutoCheckout', err);
                return;
            }
            var e = err instanceof Error ? err : new Error(String(err));
            window.dispatchEvent(new ErrorEvent('error', { message: e.message, error: e }));
        } catch (ignored) {}
    }

    // Visites de test : `override` quand localStorage.ordo_rollout est posé,
    // comme sur Mon compte, `open` sinon.
    function trafficReason() {
        try {
            return window.localStorage.getItem('ordo_rollout') ? 'override' : 'open';
        } catch (err) {
            return 'open';
        }
    }

    function track(payload) {
        try {
            payload.rollout_reason = trafficReason();
            if (window.OrdoErrorReporter && window.OrdoErrorReporter.track) {
                window.OrdoErrorReporter.track(payload);
                return;
            }
            window.dataLayer = window.dataLayer || [];
            window.dataLayer.push(payload);
        } catch (err) {
            reportSideEffect(err);
        }
    }

    // Lecture de Memberstack. Reproduit la MÊME normalisation que
    // shared/memberstack-utils.js (`userId` en repli d'`id`, `email` à plat en
    // repli d'`auth.email`) : toute divergence ferait partir le webhook
    // abandon-cart sans identifiant ni e-mail.
    function readMemberstack() {
        var ms = window.OrdoMemberstack;
        if (ms && ms.stripeCustomerId) return ms;
        try {
            var raw = localStorage.getItem('_ms-mem');
            var parsed = raw ? JSON.parse(raw) : {};
            return {
                stripeCustomerId: parsed.stripeCustomerId || null,
                memberId: parsed.id || parsed.userId || null,
                email: (parsed.auth && parsed.auth.email) || parsed.email || null
            };
        } catch (e) {
            return ms || {};
        }
    }

    // Délègue à shared/memberstack-utils.js quand il est là, sinon sonde
    // localement. Court-circuite si le stockage est inutilisable : la réponse
    // ne changera pas, inutile de sonder pendant 2 s en navigation privée.
    async function waitForStripeCustomer(timeoutMs) {
        if (window.OrdoMemberstack && window.OrdoMemberstack.waitFor) {
            return window.OrdoMemberstack.waitFor('stripeCustomerId', timeoutMs);
        }
        var storageUsable = true;
        try { localStorage.getItem('_ms-mem'); } catch (e) { storageUsable = false; }

        var ms = readMemberstack();
        if (ms.stripeCustomerId || !storageUsable) return ms;

        var deadline = Date.now() + timeoutMs;
        while (!ms.stripeCustomerId && Date.now() < deadline) {
            await new Promise(function(r) { setTimeout(r, 50); });
            ms = readMemberstack();
        }
        return ms;
    }

    // Same signature in every emitter, so the block can be copied between files
    // without silently changing what lands in `failure_reason`.
    function trackCheckoutFailure(reason, option) {
        track({
            event: 'checkout_failed',
            checkout_source: 'inscription-en-cours',
            failure_reason: reason,
            option: option || resolveOption()
        });
    }

    // 409 attendu (déjà abonné, paiement en attente) : direction le compte, ce
    // n'est pas un échec.
    function trackCurrentOffer(reason) {
        track({
            event: 'checkout_current_offer',
            checkout_source: 'inscription-en-cours',
            reason: reason,
            option: resolveOption()
        });
    }

    // Wait for DOM if needed
    if (document.readyState === 'loading') {
        await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve));
    }

    // On arrive ici quelques secondes après la création du compte : le SDK
    // Memberstack peut n'avoir pas encore écrit `stripeCustomerId` dans
    // `_ms-mem`. Sans attente, le script abandonnait et l'inscription ne
    // démarrait jamais.
    //
    // ⚠️ Cette page N'EMBARQUE PAS shared/memberstack-utils.js : elle charge
    // seulement global-utils.js et ce fichier. L'attente ne peut donc pas se
    // contenter de déléguer, elle doit exister ici aussi — sinon le correctif
    // ne s'exécute jamais sur la seule page qui en a besoin.
    const MS_WAIT_TIMEOUT_MS = 2000;
    var ms = await waitForStripeCustomer(MS_WAIT_TIMEOUT_MS);
    var stripeCustomerId = ms.stripeCustomerId;

    // Get config from CMS or localStorage fallback
    const config = window.CMS_CHECKOUT_CONFIG || {};

    function readStored(key) {
        try { return localStorage.getItem(key); } catch (e) { return null; }
    }

    function referrerPath() {
        try {
            var ref = new URL(document.referrer);
            return ref.origin === window.location.origin ? ref.pathname : ref.origin;
        } catch (e) {
            return '';
        }
    }

    // Page d'offre à rejoindre, marquée pour ne la renvoyer qu'une fois : si elle
    // échoue encore à passer l'offre, on ne boucle pas.
    const OFFER_RETRY_PARAM = 'reprise-paiement';
    const OFFER_PATH = '/inscription-offre-speciale/';
    function markedOfferPage(url) {
        try {
            var ref = new URL(document.referrer);
            if (ref.origin === window.location.origin && ref.pathname.indexOf(OFFER_PATH) === 0
                && ref.searchParams.has(OFFER_RETRY_PARAM)) return null;
        } catch (e) { /* pas de provenance lisible : pas encore renvoyé */ }
        try {
            var target = new URL(url, window.location.origin);
            target.searchParams.set(OFFER_RETRY_PARAM, '1');
            return target.toString();
        } catch (e) {
            return null;
        }
    }
    function offerPageFromReferrer() {
        try {
            var ref = new URL(document.referrer);
            if (ref.origin !== window.location.origin) return null;
            if (ref.pathname.indexOf(OFFER_PATH) !== 0) return null;
            return markedOfferPage(ref.toString());
        } catch (e) {
            return null;
        }
    }

    // L'offre portée par l'adresse de cette page. La page de l'offre la pose sur
    // son formulaire d'inscription, qui y renvoie le membre : elle arrive ici même
    // quand le stockage du navigateur n'a rien gardé. Le slug seul désigne la page.
    function readUrlOffer() {
        try {
            var q = new URLSearchParams(window.location.search);
            var slug = q.get('offre');
            if (!slug || !/^[a-z0-9-]+$/.test(slug)) return null;
            return {
                slug: slug,
                priceId: q.get('prix') || '',
                couponId: q.get('coupon') || '',
                paymentMethods: q.get('moyens') || '',
                page: window.location.origin + OFFER_PATH + slug
            };
        } catch (e) {
            return null;
        }
    }

    // Offre payée sur Ordotype : sa page a mis `paiement` dans l'adresse. L'offre passe à
    // /souscription, qui crée la session et affiche le formulaire. La page de l'offre l'a
    // déjà déposée dans cet onglet ; à défaut, le dépôt est refait depuis l'adresse, au même
    // format (inscription-offre-speciale/paiement-integre.js). false : parcours habituel.
    const SOUSCRIPTION = '/souscription';
    const SOUSCRIPTION_KEY = 'ordo-paiement-offre';
    function offreDeposee(slug) {
        try {
            var lue = JSON.parse(sessionStorage.getItem(SOUSCRIPTION_KEY));
            return !!(lue && lue.v === 1 && lue.priceId && String(lue.page).split('?')[0] === OFFER_PATH + slug);
        } catch (e) {
            return false;
        }
    }
    function passerASouscription() {
        try {
            var mode = new URLSearchParams(window.location.search).get('paiement');
            var offre = (mode === 'integre' || mode === 'carte') && !config.priceId ? readUrlOffer() : null;
            if (!offre || !offre.priceId) return false;
            if (!offreDeposee(offre.slug)) {
                sessionStorage.setItem(SOUSCRIPTION_KEY, JSON.stringify({
                    v: 1,
                    mode: mode,
                    nom: '',
                    option: 'offre-speciale',
                    priceId: offre.priceId,
                    couponId: offre.couponId,
                    successUrl: window.location.origin + '/membership/mes-informations',
                    cancelUrl: offre.page,
                    paymentMethods: offre.paymentMethods.split(',').filter(Boolean),
                    page: OFFER_PATH + offre.slug + '?paiement=stripe',
                    retour: OFFER_PATH + offre.slug
                }));
            }
            return offreDeposee(offre.slug);
        } catch (e) {
            return false;
        }
    }

    // Page de l'offre que le membre payait sur Ordotype, retrouvée par le serveur dans sa
    // dernière session Stripe : seul moyen quand il change d'appareil. Lecture seule, et
    // jamais plus de 3 s d'attente. Même fonction dans paiement/paiement.js.
    const REPRISE_URL = 'https://checkout.ordotype.fr/.netlify/functions/reprise-paiement';
    const REPRISE_MAX_MS = 3000;
    function pageDeReprise() {
        var fin = Date.now() + REPRISE_MAX_MS;
        var limite = new Promise(function(resolve) { setTimeout(resolve, REPRISE_MAX_MS, null); });
        async function chercher() {
            while (!window.$memberstackDom) {
                if (Date.now() > fin) return null;
                await new Promise(function(r) { setTimeout(r, 100); });
            }
            var jeton = await window.$memberstackDom.getMemberCookie();
            if (!jeton) return null;
            var rep = await fetch(REPRISE_URL, { headers: { Authorization: 'Bearer ' + jeton } });
            var data = rep.ok ? await rep.json() : null;
            var page = data && data.page;
            return typeof page === 'string' && /^\/inscription-offre-speciale\/[a-z0-9-]+$/.test(page) ? page : null;
        }
        return Promise.race([chercher().catch(function() { return null; }), limite]);
    }

    // Les clés de la page de l'offre n'ont pas survécu : la fiche ne fixe ni prix
    // ni retour, et `signup-cancel-url` est absent (pas seulement vide).
    const keysLost = !config.priceId && !config.cancelUrl && readStored('signup-cancel-url') === null;
    const urlOffer = keysLost ? readUrlOffer() : null;

    // Helper to replace ${window.location.origin} placeholder with actual origin
    const resolveUrl = (url) => {
        if (!url) return url;
        return url.replace(/\$\{window\.location\.origin\}/g, window.location.origin);
    };

    // L'offre de l'adresse ne remplace les clés que si elle porte sa remise. Sans
    // coupon (remise accordée par le serveur, ou offre sans coupon), c'est sa page
    // qui sait la faire valoir : on y retourne plus bas.
    const fromUrl = urlOffer && urlOffer.priceId && urlOffer.couponId ? urlOffer : null;
    const priceId = config.priceId || (fromUrl ? fromUrl.priceId : localStorage.getItem('signup-price-id')) || '';
    const couponId = config.couponId || (fromUrl ? fromUrl.couponId : localStorage.getItem('signup-coupon-id')) || '';
    const successUrl = resolveUrl(config.successUrl) || localStorage.getItem('signup-success-url') || `${window.location.origin}/membership/mes-informations`;
    const cancelUrl = resolveUrl(config.cancelUrl) || (fromUrl ? fromUrl.page : localStorage.getItem('signup-cancel-url')) || window.location.href;
    const parsePaymentMethods = (value) => (Array.isArray(value) ? value : String(value || '').split(','))
        .map((v) => String(v).trim())
        .filter(Boolean);
    const cmsPaymentMethods = parsePaymentMethods(config.paymentMethods);
    const storedPaymentMethods = parsePaymentMethods(fromUrl ? fromUrl.paymentMethods : localStorage.getItem('signup-payment-methods'));
    const paymentMethods = (!config.priceId && storedPaymentMethods.length) ? storedPaymentMethods
        : cmsPaymentMethods.length ? cmsPaymentMethods
        : storedPaymentMethods.length ? storedPaymentMethods
        : ['card', 'sepa_debit'];
    const option = resolveOption();

    // Offre dont la remise est accordée par le serveur (et non par un coupon) : la
    // page de l'offre laisse dans `signup-server-offer` l'offre et le code à
    // présenter, liés à sa propre adresse. Ils ne valent que pour une inscription
    // partie de cette page : dès qu'une autre offre a écrit son `signup-cancel-url`,
    // ils sont ignorés.
    var serverOffer = null;
    try {
        var handoff = JSON.parse(localStorage.getItem('signup-server-offer') || 'null');
        if (handoff && handoff.offer && handoff.promotionCode && handoff.page === cancelUrl) serverOffer = handoff;
    } catch (e) {
        serverOffer = null;
    }

    console.log(PREFIX, 'Config:', { priceId, hasCoupon: !!couponId, option, paymentMethods, serverOffer: serverOffer ? serverOffer.offer : null });

    // Clés perdues, mais l'adresse porte l'offre et sa remise : le paiement part
    // avec elles. Mesuré, pour savoir combien d'inscriptions le stockage perd.
    if (fromUrl) {
        console.warn(PREFIX, 'Offre reprise de l’adresse, clés absentes:', fromUrl.slug);
        track({ event: 'offer_from_url', option: option, offer: fromUrl.slug });
    }

    // Offres praticien : une part des membres paie sur Ordotype. Le tirage est écrit dans la
    // page (paiement/tirage.js) ; sans lui, ou si le dépôt échoue, parcours habituel.
    function tireePourOrdotype() {
        var tirage = window.OrdoPaiementTirage
            ? window.OrdoPaiementTirage({ priceId: config.priceId, couponId: config.couponId, cancelUrl: cancelUrl, paymentMethods: paymentMethods })
            : null;
        // Pas de mesure ici : la page part avant l'arrivée de GTM. Chaque groupe ouvre une session
        // de Stripe par visite, c'est elle qui se compte.
        return !!tirage && tirage.deposer();
    }

    // Offre payée sur Ordotype. Sans laisser cette page dans l'historique : un « retour » y
    // relancerait le paiement.
    if (stripeCustomerId && !serverOffer && (passerASouscription() || tireePourOrdotype())) {
        // Session de Stripe déjà demandée par la page : inutile, sans rejet non traité.
        if (window.__checkoutSessionPromise) window.__checkoutSessionPromise.catch(function() {});
        console.log(PREFIX, 'Paiement sur Ordotype:', SOUSCRIPTION);
        window.location.replace(SOUSCRIPTION);
        return;
    }

    // Offre perdue en route, et l'adresse ne suffit pas à la payer. Le serveur
    // appliquerait son prix par défaut sans coupon : le plein tarif, sur une
    // inscription partie d'une page qui promettait une remise. Retour à la page
    // de l'offre, une seule fois : elle porte l'offre dans sa propre configuration
    // et la fait valoir pour le membre, désormais connecté.
    function reportLostOffer(detail) {
        var lost = new Error('Offre perdue avant le paiement, ' + detail);
        lost.name = 'OfferLostBeforeCheckout';
        console.error(PREFIX, lost.message);
        reportSideEffect(lost);
    }
    // Sans page d'offre, la perte n'est signalée qu'une fois la session au prix
    // par défaut réellement créée : un membre déjà abonné renvoyé ici par sa
    // connexion est refusé par le serveur (409), il n'a rien perdu.
    var lostWithoutOfferPage = null;
    if (keysLost && !fromUrl && !serverOffer) {
        var offerPage = urlOffer ? markedOfferPage(urlOffer.page) : offerPageFromReferrer();
        if (offerPage) {
            reportLostOffer('retour à ' + new URL(offerPage).pathname);
            trackCheckoutFailure('offer_lost');
            backToOffer(offerPage);
            return;
        }
        // Offre payée sur Ordotype, commencée sur un autre appareil : le serveur la
        // retrouve. Changer d'appareil est normal : mesuré, sans alerte.
        var reprise = urlOffer ? null : await pageDeReprise();
        var pageReprise = reprise && markedOfferPage(reprise);
        if (pageReprise) {
            console.warn(PREFIX, 'Offre retrouvée par le serveur:', reprise);
            track({ event: 'offer_from_server', option: option, offer: reprise.slice(OFFER_PATH.length) });
            backToOffer(pageReprise);
            return;
        }
        lostWithoutOfferPage = 'pas de page d’offre à rejoindre (' + (referrerPath() || 'sans provenance') + ')';
    }

    // Sans client Stripe après l'attente, l'inscription ne peut pas partir, sauf
    // pour une offre serveur : le serveur retrouve alors le client depuis le membre.
    if (!stripeCustomerId && !(serverOffer && ms.memberId)) {
        // Après l'attente, l'absence est un vrai échec et non une course :
        // `no_customer_id` redevient un chiffre exploitable. Le bouton de repli
        // reste VISIBLE : c'est le seul chemin qu'il reste à l'utilisateur.
        console.error(PREFIX, 'No Stripe customer ID after ' + MS_WAIT_TIMEOUT_MS + 'ms');
        reportSideEffect(new Error('No Stripe customer ID after ' + MS_WAIT_TIMEOUT_MS + 'ms'));
        trackCheckoutFailure('no_customer_id');
        return;
    }

    console.log(PREFIX, stripeCustomerId ? 'Stripe customer found' : 'Server offer: customer resolved by the server from the member');

    // Masqué seulement maintenant : on sait qu'on va prendre la main dessus.
    const btn = document.getElementById('checkoutStripe');
    if (btn) btn.style.display = 'none';

    const customerEmail = ms.email;
    const userId = ms.memberId;

    // Retour vers la page de l'offre, sans laisser `/inscription-en-cours` dans
    // l'historique : un « retour » du navigateur y relancerait le paiement.
    function backToOffer(url) {
        window.location.replace(url);
    }

    function withParam(url, key, value) {
        try {
            var u = new URL(url, window.location.origin);
            u.searchParams.set(key, value);
            return u.toString();
        } catch (e) {
            return url;
        }
    }

    const fnUrl = 'https://checkout.ordotype.fr/.netlify/functions/create-checkout-session';

    let sessionId, checkoutUrl;
    try {
        // Reuse in-flight fetch from the footer inline kicker if present, else fire one now.
        // Le pré-vol de la page ne connaît pas l'offre serveur : on ne le réutilise
        // jamais dans ce cas, la session partirait au plein tarif.
        let resp;
        if (window.__checkoutSessionPromise && !serverOffer) {
            console.log(PREFIX, 'Using pre-flight session');
            resp = await window.__checkoutSessionPromise;
        } else {
            // Un pré-vol abandonné ne doit pas finir en rejet non traité.
            if (window.__checkoutSessionPromise) window.__checkoutSessionPromise.catch(function() {});
            var payload = {
                stripeCustomerId: stripeCustomerId || null,
                priceId: priceId,
                successUrl: successUrl,
                cancelUrl: cancelUrl,
                payment_method_types: paymentMethods
            };
            if (serverOffer) {
                payload.offer = serverOffer.offer;
                payload.promotionCode = serverOffer.promotionCode;
                payload.memberId = userId || null;
            } else {
                payload.couponId = couponId;
            }
            resp = await fetch(fnUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
        }

        // Offre serveur refusée (code déjà utilisé, périmé, compte non éligible) :
        // pas de repli au plein tarif. Retour à la page de l'offre avec la raison,
        // pour qu'elle affiche le refus sans redemander au serveur. Un 403 sans
        // verdict (CDN, pare-feu) n'est pas un refus : c'est une panne.
        if (serverOffer && resp.status === 403) {
            var refus = await resp.json().catch(function() { return null; });
            if (!refus || refus.eligible !== false) throw new Error('Session API error: 403 without verdict');
            var reason = refus.reason || 'unknown';
            track({ event: 'offer_refused', option: option, offer: serverOffer.offer, reason: reason });
            try { localStorage.removeItem('signup-server-offer'); } catch (e) { /* stockage indisponible */ }
            backToOffer(withParam(cancelUrl, 'refus', reason));
            return;
        }

        // Membre déjà abonné à cette famille d'offres, ou paiement en attente : le
        // serveur refuse un second abonnement. Rien à payer ici : direction
        // « Mon compte », comme les pages d'offre, sans laisser cette page dans
        // l'historique. Le bouton de repli ne mène nulle part. Tout autre 409
        // reste une erreur ordinaire.
        if (resp.status === 409) {
            var refusal = null;
            try { refusal = await resp.json(); } catch (e) { /* corps illisible : erreur ordinaire */ }
            var refusalReason = refusal && refusal.error;
            if (refusalReason === 'already-subscribed' || refusalReason === 'payment-pending') {
                trackCurrentOffer(refusalReason === 'payment-pending' ? 'payment_pending' : 'already_subscribed');
                window.location.replace(new URL('/membership/compte', window.location.origin).toString());
                return;
            }
        }

        if (!resp.ok) {
            const text = await resp.text().catch(() => '(no body)');
            console.error(PREFIX, `Session API error (${resp.status}):`, text);
            throw new Error(`Session API error: ${resp.status}`);
        }

        const data = await resp.json();

        // Billing currency of the member differs from the page: go to the country offers page.
        if (data && data.reason === 'currency_mismatch' && typeof data.redirectUrl === 'string'
            && data.redirectUrl.indexOf('https://www.ordotype.fr/') === 0) {
            console.log(PREFIX, 'Currency mismatch, redirecting to the country page');
            try {
                trackCheckoutFailure('currency_mismatch');
            } catch (err) {
                reportSideEffect(err);
            } finally {
                window.location.replace(data.redirectUrl);
            }
            return;
        }

        if (!data.sessionId || !data.url) {
            console.error(PREFIX, 'Invalid response:', data);
            throw new Error('Invalid session payload');
        }

        sessionId = data.sessionId;
        checkoutUrl = data.url;
        // Use server-resolved values (includes env var fallback)
        var resolvedPriceId = data.priceId || priceId;
        var resolvedCouponId = data.couponId || couponId;
        console.log(PREFIX, 'Checkout session ready');
        if (lostWithoutOfferPage) reportLostOffer(lostWithoutOfferPage + ', session créée au prix par défaut');

    } catch (err) {
        console.error(PREFIX, 'Error creating session:', err);
        if (serverOffer) {
            // Le bouton de repli de cette page ne connaît ni l'offre ni le code :
            // retour à la page de l'offre, où le membre, désormais connecté,
            // relance le paiement avec son code.
            reportSideEffect(err);
            trackCheckoutFailure(checkoutFailureReason(err));
            backToOffer(cancelUrl);
            return;
        }
        if (window.OrdoErrorReporter) OrdoErrorReporter.report('AutoCheckout', err);
        // Restore the fallback button first: the user must never wait on a tag
        // callback, and dataLayer.push runs GTM's callbacks synchronously.
        if (btn) btn.style.display = 'flex';
        trackCheckoutFailure(checkoutFailureReason(err));
        return;
    }

    // Helper to send abandon-cart webhook via proxy
    function notifyAbandonCart() {
        const payload = {
            type: 'abandon-cart',
            timestamp: new Date().toISOString(),
            checkoutSessionId: sessionId,
            url: checkoutUrl,
            stripeCustomerId,
            memberstackUserId: userId,
            Email: customerEmail,
            priceId: resolvedPriceId,
            couponId: resolvedCouponId,
            option,
            successUrl,
            cancelUrl,
            originPage: window.location.href,
            offer: serverOffer ? serverOffer.offer : undefined,
            promotionCode: serverOffer ? serverOffer.promotionCode : undefined,
            paymentMethods
        };

        var url = 'https://pricing.ordotype.fr/.netlify/functions/notify-webhook';
        var data = JSON.stringify(payload);
        if (navigator.sendBeacon) {
            navigator.sendBeacon(url, new Blob([data], { type: 'text/plain' }));
        } else {
            fetch(url, { method: 'POST', keepalive: true, body: data }).catch(() => {});
        }
    }

    // If the cancelUrl points at a comeback page (/inscription-non-terminee/<slug>),
    // stash the Stripe session URL under the SAME key the comeback page reads
    // (ordo-pending-checkout-<slug>) so it re-opens THIS session instead of
    // creating a fresh one. The key is the comeback slug, not `option` — the CMS
    // `option` here is just 'praticien'/'rempla', while the comeback page uses the
    // full slug (e.g. praticien-sepa). Deriving it from cancelUrl keeps them in sync.
    function stashCheckoutSessionForComeback() {
        try {
            var m = /\/inscription-non-terminee\/([^/?#]+)/.exec(cancelUrl || '');
            if (!m) return; // cancelUrl isn't a comeback page — nothing to stash
            localStorage.setItem('ordo-pending-checkout-' + m[1], JSON.stringify({
                url: checkoutUrl,
                sessionId: sessionId,
                timestamp: Date.now()
            }));
        } catch (e) {
            // localStorage unavailable (private mode / quota) — non-fatal
            console.warn(PREFIX, 'Could not stash checkout session:', e);
        }
    }

    // Webhook et stash d'abord, mesure ensuite : la mesure est la moins
    // critique des trois, elle passe donc en dernier. Le push reste malgré tout
    // avant la navigation, sinon sendBeacon n'aurait pas le temps de partir.
    // Le tout est accessoire : la redirection part du finally, donc aucun de
    // ces trois appels ne peut retenir l'utilisateur sur la page.
    try {
        notifyAbandonCart();
        stashCheckoutSessionForComeback();
        track({
            event: 'stripe_signup_click',
            option,
            priceId: resolvedPriceId,
            coupon: resolvedCouponId,
            offer: serverOffer ? serverOffer.offer : undefined,
            checkoutSessionId: sessionId
        });
    } catch (err) {
        reportSideEffect(err);
    } finally {
        window.location.href = checkoutUrl;
    }

    // Show button after delay as fallback if redirect doesn't work
    setTimeout(() => {
        if (btn) btn.style.display = 'flex';
    }, 500);

    // Add click handler for fallback button
    if (btn) {
        btn.addEventListener('click', e => {
            e.preventDefault();
            notifyAbandonCart();
            stashCheckoutSessionForComeback();
            window.location.href = checkoutUrl;
        });
    }
})();
