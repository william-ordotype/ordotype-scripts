/**
 * Ordotype Offre Annulation - Loader
 * Loads all scripts in correct order for the cancellation retention offer page.
 *
 * Usage in Webflow footer:
 * <script defer src="https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@main/offre-annulation/loader.js"></script>
 */
(function() {
    'use strict';

    const PREFIX = '[OrdoOffreAnnulation]';

    // Auto-detect loader's own commit/ref so sub-scripts load from the same
    // pinned version (sidesteps stale jsDelivr @main caches).
    function detectVersion() {
        const list = document.getElementsByTagName('script');
        for (let i = 0; i < list.length; i++) {
            const src = list[i].src || '';
            if (src.indexOf('/offre-annulation/loader.js') === -1) continue;
            const m = src.match(/ordotype-scripts@([^\/]+)\//);
            if (m) return m[1];
        }
        return 'main';
    }
    const VERSION = detectVersion();
    const BASE = 'https://cdn.jsdelivr.net/gh/william-ordotype/ordotype-scripts@' + VERSION;

    // The reason popup gates the offer grid, so it must not queue behind the
    // rest: it is started first and in parallel, and it reads Memberstack from
    // localStorage itself rather than waiting for memberstack-utils.js.
    const FIRST = 'offre-annulation/cancel-reason-modal.js';

    // The offer block waits on a server answer: started in parallel too, so the
    // request leaves without queuing behind the scripts below.
    const OFFER_SCRIPT = 'offre-annulation/current-offer.js';

    // Scripts to load in order
    // Note: tracking-churn-offers.js is injected site-wide by shared/global-utils.js
    // (path-guarded to cancel URLs) so it lives on every cancel page from one source.
    const scripts = [
        'shared/opacity-reveal.js',
        'shared/countdown.js',
        'offre-annulation/session-stats.js',
        'offre-annulation/pause-form.js',
        'shared/redeem-cancel-forms.js'
    ];

    // Les formulaires que branche chaque script : s'il ne se charge pas, ses formulaires affichent leur erreur.
    const FORM_SCRIPTS = {
        'offre-annulation/pause-form.js': ['pause-form'],
        'shared/redeem-cancel-forms.js': ['redeem-form', 'cancel-form']
    };

    // Bloc de l'offre -50 % : masqué (sa place gardée) jusqu'à ce que current-offer.js dise s'il reste
    // (attribut `data-ordo-offer`). Réaffiché si ce script ne se charge pas ou ne décide pas à temps
    // (il attend lui-même le serveur 6 s au plus).
    const OFFER_WAIT = 10000;
    const redeemForm = document.getElementById('redeem-form');
    const offerBlock = redeemForm && redeemForm.closest ? redeemForm.closest('.inscr-p_actions') : null;
    function revealOffer() {
        if (offerBlock && !offerBlock.hasAttribute('data-ordo-offer')) offerBlock.style.visibility = '';
    }
    if (offerBlock) {
        offerBlock.style.visibility = 'hidden';
        setTimeout(revealOffer, OFFER_WAIT);
    }

    // --------------------------------------------------------------------
    // Bloc « Mettre en pause ». Le serveur (member-forms, action `pause`) n'accepte la pause que sur un
    // abonnement Stripe Médecine générale non résilié : un interne cliquait et recevait un 409
    // `abonnement_absent` (Sentry ORDOTYPE-FRONTEND-1NW). Le bloc entier (titre, texte, bouton, messages)
    // et le séparateur qui le précède sont donc retirés quand TOUS les abonnements payants du membre
    // sont des plans connus hors MG. La décision se prend d'abord sur le localStorage : ici, au même
    // moment que le masquage de l'offre ci-dessus, et pas dans pause-form.js qui n'arrive qu'après
    // cinq autres scripts chargés l'un après l'autre (la page sauterait sous les yeux du membre).
    // Si le localStorage ne montre aucun abonnement payant à juger (absent, illisible, incomplet), le
    // membre est relu en direct auprès de Memberstack, la place du bloc gardée pendant LIVE_WAIT au plus.
    // Un plan inconnu, une erreur, un délai dépassé : le bloc s'affiche, le 409 et son message
    // (pause-form.js) restent le filet. Une fois affiché, il n'est plus jamais retiré.
    // Masquage voulu : pas de rapport Sentry, un log suffit. La raison d'un affichage est gardée dans
    // window.OrdoPauseDecision, que pause-form.js joint à son rapport en cas de 409.

    // Plans connus hors MG. Copie de shared/memberstack-utils.js (ALLOWED_INTERN_PLAN_IDS, puis
    // PAID_MODULE_PLAN_IDS) plus le compte interne AIMGL : ce chargeur passe avant memberstack-utils.js
    // et ne peut pas lire window.OrdoMemberstack. test/offre-annulation-pause-masquee.js vérifie que la
    // copie suit l'original. Ne jamais y mettre un plan MG France : la pause serait cachée à un
    // praticien. Seule exception, les offres hors MG France listées en bas : la pause (serveur
    // member-forms, scénarios Make de pause et de reprise) ne traite que le produit MG France, ces
    // membres recevaient un 409 `abonnement_absent` (Sentry ORDOTYPE-FRONTEND-1NW).
    const PLANS_SANS_PAUSE = [
        // Internes
        'pln_brique-google-internes-paris-i31as0w8p',
        'pln_compte-interne-img-nl410oxc',
        'pln_compte-interne-sy4j0oft',
        'pln_interne-m-decine-g-n-rale-adh-rent--4a4t0o95',
        'pln_compte-interne-derni-re-ann-e-9f4o0oyy',
        'pln_sau-interne-811d0aht',
        'pln_compte-interne-aimgl-qb4h0oj3',
        // Modules payants
        'pln_module-rhumatologie-kei40zul',
        'pln_soins-palliatifs-paid-plan-6tc60az6',
        'pln_udr-paid-plan-dt380ts4',
        // Autres offres hors MG France (pause non gérée)
        'pln_praticien-belgique-2p70qka', // Module Médecine Générale (BE)
        'pln_compte-ide-1gq10bkx' // Profession paramédicale
    ];
    // Texte d'intro avec la pause -> sans elle : celui de la page, puis celui de current-offer.js, qui a
    // pu passer avant la fin de la relecture.
    const INTROS = [
        ['Avant de confirmer la résiliation, voici deux autres possibilités.',
            'Avant de confirmer la résiliation, voici une autre possibilité.'],
        ['Avant de confirmer la résiliation, voici votre offre en cours et une autre possibilité.',
            'Avant de confirmer la résiliation, voici votre offre en cours.']
    ];
    const LIVE_WAIT = 3000;
    const LIVE_POLL = 100;

    // Ce que le chargeur a vu et décidé, sans aucune identité : plans, statuts, présence d'un abonnement.
    const pauseDecision = { shown: true, reason: '', memory: '', live: 'not read' };

    // Les plans du membre tels que Memberstack les garde (`_ms-mem`), null si rien n'est lisible.
    function memberPlans() {
        try {
            const raw = localStorage.getItem('_ms-mem');
            const member = raw ? JSON.parse(raw) : null;
            const known = member && typeof member === 'object';
            pauseDecision.memory = known ? plansSummary(member.planConnections) : 'absent';
            return known ? member.planConnections : null;
        } catch (e) {
            pauseDecision.memory = 'unreadable';
            return null;
        }
    }

    // « pln_xxx ACTIVE stripe, pln_yyy CANCELED free » : jamais d'identifiant de membre ni d'abonnement.
    function plansSummary(plans) {
        if (!Array.isArray(plans)) return 'no plan list';
        if (!plans.length) return 'no plan';
        return plans.slice(0, 6).map((c) => (c
            ? c.planId + ' ' + c.status + (c.payment && c.payment.stripeSubscriptionId ? ' stripe' : ' free')
            : 'empty')).join(', ') + (plans.length > 6 ? ', +' + (plans.length - 6) : '');
    }

    // Les abonnements payants non résiliés.
    function paidPlans(plans) {
        return Array.isArray(plans)
            ? plans.filter((c) => c && c.status !== 'CANCELED' && c.payment && c.payment.stripeSubscriptionId)
            : [];
    }

    // Vrai seulement si le membre a au moins un abonnement payant ACTIVE ou TRIALING et que tous ses
    // abonnements payants non résiliés sont dans PLANS_SANS_PAUSE. Un abonnement impayé (PAST_DUE,
    // REQUIRES_PAYMENT…) compte comme les autres : le serveur accepte la pause sur un abonnement MG
    // non résilié, il ne faut pas la cacher à ce praticien.
    function pauseNotApplicable(plans) {
        const paid = paidPlans(plans);
        return paid.some((c) => c.status === 'ACTIVE' || c.status === 'TRIALING') && !paid.some(outsideList);
    }

    function outsideList(c) {
        return PLANS_SANS_PAUSE.indexOf(c.planId) === -1;
    }

    // Le bloc `.inscr-p_actions` de la pause s'il ne contient qu'elle, sinon null.
    function pauseBlock(form) {
        const block = form.closest ? form.closest('.inscr-p_actions') : null;
        return block && !block.querySelector('#redeem-form, #cancel-form') ? block : null;
    }

    // Retire le bloc de la pause, ou le formulaire et ses messages seuls s'il partage son bloc.
    // Le marqueur `data-ordo-pause` est lu par current-offer.js pour son texte d'intro.
    function hidePause(form) {
        const block = pauseBlock(form);
        if (block) {
            const sep = block.previousElementSibling;
            if (sep && sep.classList.contains('inscr-p_sep')) sep.style.display = 'none';
            block.style.display = 'none';
            block.setAttribute('data-ordo-pause', 'masquee');
        } else {
            ['pause-form', 'waiting-message-pause', 'success-message-pause', 'error-message-pause'].forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });
            form.setAttribute('data-ordo-pause', 'masquee');
        }
        const intro = document.querySelector('.inscr-p_head .inscr-p_note:not([id])');
        const texts = intro ? INTROS.filter((t) => t[0] === intro.textContent.trim())[0] : null;
        if (texts) intro.textContent = texts[1];
        pauseDecision.shown = false;
        console.log(PREFIX, 'Pause masquée : aucun abonnement Médecine générale à mettre en pause');
    }

    // Relit le membre en direct, la place du bloc gardée : `visibility` et non `display`, rien ne bouge.
    // Une réponse arrivée après LIVE_WAIT ne change plus l'affichage, elle est seulement notée.
    function recheckPause(form) {
        const target = pauseBlock(form) || form;
        let settled = false;
        function settle(hide, reason) {
            if (settled) return;
            settled = true;
            pauseDecision.reason = reason;
            try {
                if (hide) hidePause(form);
            } finally {
                target.style.visibility = '';
            }
        }
        function poll() {
            const ms = window.$memberstackDom;
            if (!ms || typeof ms.getCurrentMember !== 'function') {
                if (!settled) setTimeout(poll, LIVE_POLL);
                return;
            }
            pauseDecision.live = 'asked';
            Promise.resolve().then(() => ms.getCurrentMember({ useCache: false })).then((r) => {
                const member = r && r.data;
                const plans = member ? member.planConnections : null;
                pauseDecision.live = (settled ? 'late: ' : '') + (member ? plansSummary(plans) : 'no member');
                const hide = pauseNotApplicable(plans);
                settle(hide, hide ? 'ruled out by the live read' : 'live read does not rule it out');
            }).catch((err) => {
                pauseDecision.live = 'error ' + ((err && err.name) || 'unknown');
                settle(false, 'live read failed');
            });
        }
        target.style.visibility = 'hidden';
        setTimeout(() => settle(false, 'no live answer in ' + LIVE_WAIT + ' ms'), LIVE_WAIT);
        poll();
    }

    try {
        window.OrdoPauseDecision = pauseDecision;
        const pauseForm = document.getElementById('pause-form');
        if (pauseForm) {
            const plans = memberPlans();
            if (pauseNotApplicable(plans)) hidePause(pauseForm);
            else if (paidPlans(plans).some(outsideList)) pauseDecision.reason = 'paid plan outside the list';
            else recheckPause(pauseForm);
        }
    } catch (e) {
        // la pause reste affichée, le serveur décide comme avant
    }

    // --------------------------------------------------------------------
    // Garde des formulaires. Un formulaire sans son écouteur part en envoi
    // natif du navigateur vers member-forms, qui répond par une page brute
    // {"error":"invalid_json"} (vu le 15/10/2026). Un clic arrivé avant que le
    // formulaire soit branché (attribut `data-ordo-bound`, posé par
    // pause-form.js et redeem-cancel-forms.js) est retenu, puis rejoué dès qu'il
    // l'est ; « annuler » attend aussi la fenêtre du motif, sinon la question
    // serait sautée. Si le script échoue ou si rien ne vient en 15 s, le message
    // d'erreur du formulaire s'affiche. Un envoi natif n'est jamais laissé partir.
    const GUARDED = { 'redeem-form': 'redeem', 'pause-form': 'pause', 'cancel-form': 'cancel' };
    const HOLD_TIMEOUT = 15000;
    const failedForms = {};
    let reasonSettled = false;
    let held = null;
    let holdTimer = null;

    function report(name, detail) {
        try {
            const err = new Error(detail);
            err.name = name;
            if (window.OrdoErrorReporter) window.OrdoErrorReporter.report('OffreAnnulationLoader', err);
            else console.error(PREFIX, name, detail);
        } catch (e) {
            // ne jamais lever depuis le chemin de report
        }
    }

    function showMessage(form, kind, visible) {
        const el = document.getElementById(kind + '-message-' + GUARDED[form.id]);
        if (el) el.style.display = visible ? 'block' : 'none';
    }

    function formReady(form) {
        if (!form.hasAttribute('data-ordo-bound')) return false;
        return form.id !== 'cancel-form' || reasonSettled;
    }

    function failHeld() {
        clearTimeout(holdTimer);
        if (!held) return;
        showMessage(held, 'waiting', false);
        showMessage(held, 'error', true);
        held = null;
    }

    function releaseHeld() {
        if (!held || !formReady(held)) return;
        const form = held;
        held = null;
        clearTimeout(holdTimer);
        showMessage(form, 'waiting', false);
        if (typeof form.requestSubmit === 'function') form.requestSubmit();
        else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    }

    document.addEventListener('submit', (event) => {
        const form = event.target;
        if (!form || !GUARDED[form.id] || formReady(form)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (failedForms[form.id]) {
            showMessage(form, 'error', true);
            return;
        }
        held = form;
        showMessage(form, 'waiting', true);
        clearTimeout(holdTimer);
        holdTimer = setTimeout(() => {
            report('FormsNotReady', 'submit held ' + HOLD_TIMEOUT + ' ms on ' + form.id);
            failHeld();
        }, HOLD_TIMEOUT);
    }, true);

    // Rejoue le clic retenu dès que son formulaire est branché.
    if (typeof MutationObserver === 'function') {
        const watcher = new MutationObserver(releaseHeld);
        Object.keys(GUARDED).forEach((id) => {
            const form = document.getElementById(id);
            if (form) watcher.observe(form, { attributes: true, attributeFilter: ['data-ordo-bound'] });
        });
    }

    function loadScript(url) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.crossOrigin = 'anonymous';
            script.src = url;
            script.onload = resolve;
            script.onerror = () => reject(new Error(`Failed to load: ${url}`));
            document.head.appendChild(script);
        });
    }

    async function init() {
        console.log(PREFIX, 'Loading scripts...');

        // Set countdown storage key (preserve existing key for this page)
        window.COUNTDOWN_CONFIG = { storageKey: 'countdownDateTime' };

        // Fired before the awaits below, never awaited inline: a rejection here
        // must not skip the rest, and the grid must not wait on the queue.
        const reasonModal = loadScript(`${BASE}/${FIRST}`).catch((err) => {
            console.error(PREFIX, 'Load error:', err);
        }).then(() => {
            // Loaded or not, the cancel form no longer waits on it.
            reasonSettled = true;
            releaseHeld();
        });
        loadScript(`${BASE}/${OFFER_SCRIPT}`).catch((err) => {
            console.error(PREFIX, 'Load error:', err);
            revealOffer();
        });

        // Each file on its own: a failing one is skipped, the next still loads,
        // so a broken countdown no longer leaves the forms without their scripts.
        let failed = 0;
        for (const file of ['shared/memberstack-utils.js', 'shared/error-reporter.js'].concat(scripts)) {
            try {
                await loadScript(`${BASE}/${file}`);
            } catch (err) {
                failed += 1;
                console.error(PREFIX, 'Load error:', err);
                (FORM_SCRIPTS[file] || []).forEach((id) => { failedForms[id] = true; });
                if (FORM_SCRIPTS[file]) report('FormScriptsFailed', file + ' did not load');
                if (held && failedForms[held.id]) failHeld();
            }
        }
        releaseHeld();
        await reasonModal;
        console.log(PREFIX, failed ? 'Scripts loaded with ' + failed + ' error(s)' : 'All scripts loaded');
    }

    // Wait for DOMContentLoaded
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
