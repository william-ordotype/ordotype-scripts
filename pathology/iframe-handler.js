/**
 * Ordotype Pathology - Iframe Handler
 * Manages iframe loading for prescriptions/recommendations.
 * Depends on: jQuery, Webflow
 */
(function() {
  'use strict';

  function dispatchIframeLoadedEvent(data, iframe) {
    try {
      var iframeOrigin = new URL(iframe.src).origin;
      var myOrigin = window.location.origin;

      if (iframeOrigin === myOrigin) {
        iframe.contentWindow.postMessage(
          { type: "iframeLoaded", data: data },
          myOrigin
        );
        console.log("[IframeHandler] iframeLoaded event dispatched");
      } else {
        console.warn("[IframeHandler] Cross-origin iframe detected: " + iframeOrigin + " !== " + myOrigin);
      }
    } catch (err) {
      console.warn("[IframeHandler] postMessage failed:", err);
    }
  }

  var SANDBOX_HOST = 'sandbox-ordotype.webflow.io';

  // Items rendered without the hidden .iframe-meta embed still carry the slugs
  // on the item itself. As of this change, the sandbox site's Pathologies
  // template renders its rows this way; once every template has the embed,
  // the console warning in init() stops and this function can go.
  // Rebuild the embed from the item attributes so the handlers below see a
  // single shape. Must run before the paywall block in init(), which strips
  // those attributes from the item. An item with only one of the two
  // attributes gets an embed too, so a click reports the missing attribute
  // instead of a missing embed. Returns the fully rebuilt items.
  function addMissingIframeMeta() {
    var rebuilt = [];
    var items = document.querySelectorAll('.pathologies_tab .content-item[data-iframe-id], .pathologie_tabs .content-item[data-iframe-id]');
    Array.prototype.forEach.call(items, function(item) {
      if (item.querySelector('.iframe-meta')) return;
      var slug = item.getAttribute('data-iframe-slug');
      var collection = item.getAttribute('data-collection-slug');
      if (!slug && !collection) return;
      var meta = document.createElement('div');
      meta.className = 'iframe-meta';
      meta.style.display = 'none';
      meta.setAttribute('data-iframe-slug', slug || '');
      meta.setAttribute('data-collection-slug', collection || '');
      item.insertBefore(meta, item.firstChild);
      if (slug && collection) rebuilt.push(item);
    });
    return rebuilt;
  }

  // The ordonnance / conseil iframe takes the height of its content (same
  // origin, so its document is readable). With a fixed 600px the bottom of
  // the page (conseils patients, buttons) was cut off and had to be scrolled
  // INSIDE the iframe, with no visible scrollbar on macOS. 600px stays the
  // minimum, so short pages and the loading state look as before.
  var MIN_IFRAME_HEIGHT = 600;
  var MAX_IFRAME_ADJUSTMENTS = 20; // per loaded document: stops a feedback loop (content sized in vh)

  function fitIframeHeight(iframe) {
    var doc;
    try {
      doc = iframe.contentDocument;
    } catch (e) {
      return; // other origin: keep the fixed height
    }
    if (!doc || !doc.documentElement || !doc.body) return;

    var adjustments = 0;
    function apply() {
      var before = iframe.style.height;
      // A document is never shorter than its iframe: measure at the minimum
      // height, or a short ordonnance opened after a long one would keep the
      // long one's height (blank space below). Set, read and set again in the
      // same task: nothing is painted in between.
      iframe.style.height = MIN_IFRAME_HEIGHT + 'px';
      var h = Math.ceil(Math.max(doc.documentElement.scrollHeight, doc.body.scrollHeight));
      if (!h) {
        iframe.style.height = before; // document not laid out yet: leave it as it was
        return;
      }
      var target = Math.max(MIN_IFRAME_HEIGHT, h);
      iframe.style.height = target + 'px';
      if (Math.abs(target - (parseFloat(before) || 0)) < 2) return; // unchanged
      adjustments += 1;
      if (adjustments > MAX_IFRAME_ADJUSTMENTS && iframe._ordoFitObserver) {
        iframe._ordoFitObserver.disconnect();
      }
    }

    if (iframe._ordoFitObserver) iframe._ordoFitObserver.disconnect();
    iframe._ordoFitObserver = null;
    apply();
    // Content that changes size after load (images, the embedded app's
    // buttons, "Personnaliser") is followed with a ResizeObserver of the
    // iframe's own window.
    var RO = iframe.contentWindow && iframe.contentWindow.ResizeObserver;
    if (typeof RO === 'function') {
      iframe._ordoFitObserver = new RO(apply);
      iframe._ordoFitObserver.observe(doc.body);
    }
  }

  function init() {
    var paywallElem = $('.rappels-cliniques-content .rc_hidden_warning_wrapper, .rappels-cliniques_content .paywall_warning-wrapper');
    var spinnerSafetyTimeout = null;

    var rebuiltItems = addMissingIframeMeta();

    // Handle paywall visibility
    if ($(paywallElem).css('display') === 'block') {
      $('.pathology_tab-view-iframe').hide();
      $('.content-item').removeAttr('data-collection-slug').removeAttr('data-iframe-slug');
      // Force opacity:1 on the clone — the CSS rule `.rc_hidden_warning_wrapper
      // { opacity: 0 }` is cleared on the ORIGINAL by opacity-reveal.js inside
      // a 50ms setTimeout after DCL. If init runs before that timeout, the
      // original still has opacity:0 inline-empty and the clone inherits the
      // hidden state — .show() flips display but the clone stays invisible.
      $('.pathologies_tab_col-right, .pathologie_tab-col-right').append($(paywallElem).clone().css('opacity', '1').hide());
    }

    // A broken item (embed removed in the Designer, missing attributes)
    // must not become a dead click: skip preventDefault so the item's real
    // <a href> navigates to the page instead, and report once per page load
    // (Discord + Sentry via the shared reporter).
    var reportedBrokenItem = false;
    function brokenItemFallback(reason) {
      console.warn('[IframeHandler] ' + reason + ' — falling back to link navigation');
      if (!reportedBrokenItem && window.OrdoErrorReporter) {
        reportedBrokenItem = true;
        window.OrdoErrorReporter.report('IframeHandler', reason + ' (plain click fell back to link navigation)');
      }
    }

    // A rebuilt item works, but its template lost the embed (and usually the
    // <a href> too): report it once per page load, on the first click, like a
    // broken item. Not on the sandbox site, whose template is known to render
    // its rows this way.
    if (rebuiltItems.length) {
      console.warn('[IframeHandler] ' + rebuiltItems.length + ' item(s) without .iframe-meta, rebuilt from the item attributes');
      if (window.location.hostname !== SANDBOX_HOST) {
        var reportedRebuiltItem = false;
        rebuiltItems.forEach(function(item) {
          item.addEventListener('click', function() {
            if (reportedRebuiltItem || !window.OrdoErrorReporter) return;
            reportedRebuiltItem = true;
            window.OrdoErrorReporter.report('IframeHandler', '.iframe-meta missing, rebuilt from the item attributes');
          });
        });
      }
    }

    // Open corresponding iframe on collection item click
    $('.pathologies_tab .content-item[data-iframe-id], .pathologie_tabs .content-item[data-iframe-id]').click(function(ev) {
      // The item title is now a real <a href> to the ordonnance page (SEO:
      // crawlable internal links). Modified clicks (cmd/ctrl/shift/alt)
      // fall through so the browser opens a new tab/window; a plain click
      // keeps the iframe behavior via the preventDefault below.
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;

      var target = $(ev.currentTarget);
      var iframeMeta = target.find('.iframe-meta')[0];

      if (!iframeMeta) {
        brokenItemFallback('.iframe-meta not found inside content-item');
        return;
      }

      var slug = iframeMeta.getAttribute('data-iframe-slug');
      var collection = iframeMeta.getAttribute('data-collection-slug');

      if (!slug || !collection) {
        brokenItemFallback('Missing slug or collection on iframe-meta');
        return;
      }

      // Everything the iframe needs is present: cancel the link navigation
      // and keep today's behavior.
      ev.preventDefault();

      var host = window.location.origin;
      var url = host + '/' + collection + '/' + slug;
      var currentIframeId = ev.currentTarget.getAttribute('data-iframe-id');

      $('.content-item').removeClass('is-active');

      // Loading state — skip spinner if iframe is already loaded with this
      // URL (mousedown prefetch finished before click, or same item re-clicked);
      // otherwise show spinner + arm a 1s safety net in case the load event
      // never fires for this navigation.
      target.find('.tab_right-icon').hide();
      var isDesktop = window.innerWidth > 767;
      var openedIframe = isDesktop ? document.getElementById(currentIframeId) : null;
      var alreadyLoaded = openedIframe
        && openedIframe.getAttribute('src') === url
        && openedIframe.dataset.loaded === '1';

      if (alreadyLoaded) {
        target.find('.tab_right-icon').show();
      } else {
        target.find('.loading-spinner').show();
        if (spinnerSafetyTimeout) clearTimeout(spinnerSafetyTimeout);
        spinnerSafetyTimeout = setTimeout(function() {
          $('.pathologies_tab .loading-spinner, .pathologie_tabs .loading-spinner').hide();
          $('.pathologies_tab .tab_right-icon, .pathologie_tabs .tab_right-icon').show();
          spinnerSafetyTimeout = null;
        }, 1000);
      }

      // Desktop
      if (isDesktop) {
        target.addClass('is-active');

        if ($(paywallElem).css('display') === 'block') {
          // Users are not premium
          $('#' + currentIframeId).parent().find('.job-post-title-ordo-display').remove();
          // The item name goes in with .text(): concatenated into an HTML
          // string, a name containing markup would be parsed as HTML.
          $('#' + currentIframeId).next().show().prepend($('<h3 class="job-post-title-ordo-display">').text(target.find('.content-item_name').first().text()));
          target.find('.tab_right-icon').show();
          $('.pathologies_tab .loading-spinner, .pathologie_tabs .loading-spinner').hide();
          return;
        }

        // Mark embed via dataset (not URL) so Webflow-bundled URL parsers
        // (e.g. PersonalizedButton) don't pick up the marker in slugs.
        // embed-mode.js reads this via window.frameElement.dataset.embed.
        // Skip if mousedown handler already started this exact load — re-setting
        // src to the same URL causes Chrome to restart the load and discard
        // the head-start.
        if (openedIframe.getAttribute('src') !== url) {
          openedIframe.dataset.loaded = '';
          openedIframe.dataset.embed = '1';
          openedIframe.setAttribute('src', url);
        }
      } else {
        // Mobile
        target.addClass("is-active");

        if ($(paywallElem).css("display") === "block") {
          // Users are not premium
          var hasPaywallOpened = target.next(".rc_hidden_warning_wrapper, .paywall_warning-wrapper");
          $(".pathologies_tab .content-item, .pathologie_tabs .content-item").next().remove();
          target.find(".tab_right-icon").show();

          if (hasPaywallOpened.length) {
            // Remove paywall if already opened
            $(".pathologies_tab .loading-spinner, .pathologie_tabs .loading-spinner").hide();
            target.next().remove();
            target.removeClass("is-active");
            return;
          }

          // Force opacity:1 on the mobile clone for the same reason the
          // desktop init clone does — opacity-reveal.js races a 50ms timeout.
          var paywallMobile = $(paywallElem).clone().css('opacity', '1');
          target.after(
            // Name inserted as text, as on desktop.
            paywallMobile.prepend($('<h3 class="job-post-title-ordo-display">').text(target.find(".content-item_name").first().text()))
          );
          $(".pathologies_tab .loading-spinner, .pathologie_tabs .loading-spinner").hide();
          return;
        }

        var hasIframe = target.next("iframe");
        $(".mobile-iframe").remove(); // Remove any previously created iframe

        if (hasIframe.length) {
          // Act as toggle: if iframe exists, remove it
          $(".pathologies_tab .loading-spinner, .pathologie_tabs .loading-spinner").hide();
          $(".pathologies_tab .tab_right-icon, .pathologie_tabs .tab_right-icon").show();
          target.removeClass("is-active");
          return;
        }

        var iframe = document.createElement("iframe");
        iframe.className = "mobile-iframe";
        iframe.dataset.embed = '1';
        iframe.src = url;
        iframe.style.width = "100%";
        iframe.style.height = "600px";

        // Define the load event handler
        function iframeLoadHandler(event) {
          iframe.dataset.loaded = '1';
          fitIframeHeight(iframe);
          if (spinnerSafetyTimeout) {
            clearTimeout(spinnerSafetyTimeout);
            spinnerSafetyTimeout = null;
          }
          $('.pathologies_tab .loading-spinner, .pathologie_tabs .loading-spinner').hide();
          $('.pathologies_tab .tab_right-icon, .pathologie_tabs .tab_right-icon').show();
          if (window.pathologyId) {
            var prescriptionTypeFr = iframe.closest('[data-w-tab]').getAttribute('data-w-tab');
            var prescriptionType = prescriptionTypeFr === "Conseil patient" ? "recommendation" : "prescription";

            dispatchIframeLoadedEvent({
              pathologyId: window.pathologyId,
              prescriptionType: prescriptionType
            }, iframe);
          } else {
            console.warn('[IframeHandler] No pathology id found');
          }

          // Listener kept for the iframe's whole life: if the embedded SPA
          // reloads itself (stale-chunk auto-recovery in main.js), the next
          // load event must re-send iframeLoaded or the iframe comes back
          // without pathologyId. Same behavior as the desktop $('iframe')
          // handler below; re-dispatching on every load is idempotent.
        }

        iframe.addEventListener("load", iframeLoadHandler);
        target.after(iframe);
      }
    });

    // Prefetch on mousedown (desktop only): start the iframe load ~50-100ms
    // before the click event fires. No bandwidth waste — only the button
    // the user committed to pressing triggers a load.
    // Mobile creates iframes dynamically on click, so prefetch doesn't apply.
    $('.pathologies_tab .content-item[data-iframe-id], .pathologie_tabs .content-item[data-iframe-id]').on('mousedown', function(ev) {
      if (window.innerWidth <= 767) return;        // desktop only
      if (ev.button !== 0) return;                  // primary (left) button only
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return; // opening in a new tab: don't waste an iframe load
      if ($(paywallElem).css('display') === 'block') return; // skip when paywalled

      var meta = $(ev.currentTarget).find('.iframe-meta')[0];
      if (!meta) return;
      var slug = meta.getAttribute('data-iframe-slug');
      var collection = meta.getAttribute('data-collection-slug');
      if (!slug || !collection) return;

      var iframeId = ev.currentTarget.getAttribute('data-iframe-id');
      var iframe = document.getElementById(iframeId);
      if (!iframe) return;

      var url = window.location.origin + '/' + collection + '/' + slug;
      if (iframe.getAttribute('src') === url) return; // already loading/loaded

      iframe.dataset.embed = '1';
      iframe.setAttribute('src', url);
    });

    // Refresh iframe when switching subtab
    $('.tabs-menu-docs').on('click', function() {
      $('.pathologies_tab_col-left iframe, .pathologie_tab-col-left iframe').remove();
      $('.pathologies_tab_col-right iframe, .pathologie_tab-col-right iframe').attr('src', '');
      $('.pathologies_tab_col-right .rc_hidden_warning_wrapper, .pathologie_tab-col-right .paywall_warning-wrapper').hide();
      $('.pathologies_tab_col-left .rc_hidden_warning_wrapper, .pathologie_tab-col-left .paywall_warning-wrapper').remove();
      $('.content-item').removeClass('is-active');
    });

    // Hide loading state after iframe loads
    $('iframe').on('load', function(ev) {
      // Only iframes inside a tab pane are handled; others are ignored.
      var tab = ev.target.closest('[data-w-tab]');
      if (!tab) return;

      ev.target.dataset.loaded = '1';
      fitIframeHeight(ev.target);
      if (spinnerSafetyTimeout) {
        clearTimeout(spinnerSafetyTimeout);
        spinnerSafetyTimeout = null;
      }
      $('.pathologies_tab .loading-spinner, .pathologie_tabs .loading-spinner').hide();
      $('.pathologies_tab .tab_right-icon, .pathologie_tabs .tab_right-icon').show();

      if (window.pathologyId) {
        var prescriptionTypeFr = tab.getAttribute('data-w-tab');
        var prescriptionType = prescriptionTypeFr === "Conseil patient" ? "recommendation" : "prescription";

        dispatchIframeLoadedEvent({
          pathologyId: window.pathologyId,
          prescriptionType: prescriptionType
        }, ev.target);
      } else {
        console.warn('[IframeHandler] No pathology id found');
      }
    });

    // Show always first visible tab
    var Webflow = window.Webflow || [];
    Webflow.push(function() {
      var tabButtons = document.querySelectorAll('.pathologies_tab .career_tab-link, .pathologie_tabs .career_tab-link');
      var firstVisibleButton = Array.from(tabButtons).find(function(button) {
        return !button.classList.contains('w-condition-invisible');
      });

      if (firstVisibleButton) {
        firstVisibleButton.click();
      }
    });
    window.Webflow = Webflow;

    // Subnav toggle
    $('.subnav_header').on('click', function(ev) {
      $(ev.currentTarget).next('.sb_holder, .subnav_holder').slideToggle(300);
    });

    console.log('[IframeHandler] Initialized');
  }

  $(document).ready(init);
})();
