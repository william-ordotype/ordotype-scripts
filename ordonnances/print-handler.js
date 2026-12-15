/**
 * Ordotype Ordonnances - Print Handler
 * Handles printing of prescription content.
 *
 * - #print-button-cp prints the whole #printableArea.
 * - [data-cp-print="fallback"] prints the conseil of its card (same rank in both lists).
 */
(function() {
  'use strict';

  // Direct children only: each conseil holds a nested list.
  var CONSEIL_ITEMS = '#reco-to-be-copied > .w-dyn-list > .w-dyn-items > .w-dyn-item';
  var QR_WRAPPER = '.qr-code-fcp-div-block-wrapper';

  function init() {
    var printButton = document.getElementById("print-button-cp");
    var cardButtons = document.querySelectorAll('[data-cp-print="fallback"]');

    if (printButton) {
      printButton.addEventListener("click", function() {
        printContent("printableArea");
      });
    }

    // On the button itself: the loader replays the first click without bubbling.
    Array.prototype.forEach.call(cardButtons, function(btn) {
      btn.addEventListener("click", onCardPrint);
    });

    if (!printButton && cardButtons.length === 0) {
      console.log('[PrintHandler] Print button not found');
      return;
    }

    console.log('[PrintHandler] Initialized');
  }

  function printContent(printableAreaId) {
    var printableArea = document.getElementById(printableAreaId);

    if (!printableArea) {
      console.warn('[PrintHandler] Printable area not found');
      return;
    }

    var printWindow = window.open("", "", "height=400,width=800");
    printWindow.document.write("</head><body>");
    printWindow.document.write(printableArea.innerHTML);
    printWindow.document.write("</body></html>");
    printWindow.document.close();
    printWindow.print();
  }

  function onCardPrint(e) {
    e.preventDefault(); // href="#"
    var btn = e.currentTarget;
    var card = btn.closest('.cp-card');
    var cards = card && card.parentElement
      ? Array.prototype.filter.call(card.parentElement.children, function(el) {
          return el.classList.contains('cp-card');
        })
      : [];
    var index = cards.indexOf(card);
    var items = document.querySelectorAll(CONSEIL_ITEMS);

    if (index < 0 || cards.length !== items.length) {
      report('Carte ' + (index + 1) + ' sur ' + cards.length + ', mais ' + items.length +
        ' conseil(s) imprimable(s) dans la page : impression de tout le bloc à la place');
      printContent("printableArea");
      return;
    }

    var titleEl = card.querySelector('.cp-card_title:not(.w-condition-invisible)');
    var title = titleEl ? titleEl.textContent.trim() : '';
    printHtml(conseilHtml(items[index]), title);
  }

  // The conseil's rich text and its QR codes kept by qr-code-aggregator.js.
  function conseilHtml(item) {
    var copy = item.cloneNode(true);
    var kept = keptQrHrefs();

    Array.prototype.forEach.call(copy.children, function(child) {
      if (!child.classList.contains('w-dyn-list') || child.style.display !== 'none') return;
      child.style.display = '';
      if (!kept) return;
      Array.prototype.forEach.call(child.querySelectorAll('.qr-code-block'), function(block) {
        if (!kept[block.getAttribute('href')]) {
          // The copy is detached: this selector cannot match the conseil itself.
          var row = block.closest('.w-dyn-items > .w-dyn-item') || block;
          row.parentNode.removeChild(row);
        }
      });
    });

    return copy.innerHTML;
  }

  // Hrefs kept by the aggregator, or null when it did not run.
  function keptQrHrefs() {
    var wrapper = document.querySelector(QR_WRAPPER);
    if (!wrapper) return null;
    var kept = {};
    Array.prototype.forEach.call(wrapper.querySelectorAll('.qr-code-block'), function(block) {
      kept[block.getAttribute('href')] = true;
    });
    return kept;
  }

  function printHtml(html, title) {
    var head = '<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>';
    var foot = '</body></html>';
    var printWindow = window.open("", "", "height=400,width=800");

    if (printWindow) {
      printWindow.document.write(head + html + foot);
      printWindow.document.close();
      if (title) printWindow.document.title = title; // name suggested for « Save as PDF »
      printWindow.print();
      return;
    }

    // Pop-up blocked: print from a hidden frame.
    console.warn('[PrintHandler] Pop-up blocked, printing from a frame');
    var frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;';
    document.body.appendChild(frame);
    var doc = frame.contentWindow.document;
    doc.open();
    doc.write(head + html + foot);
    doc.close();
    if (title) doc.title = title;
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(function() { frame.parentNode && frame.parentNode.removeChild(frame); }, 60000);
  }

  function report(message) {
    console.error('[PrintHandler] ' + message);
    if (window.OrdoErrorReporter && typeof window.OrdoErrorReporter.report === 'function') {
      window.OrdoErrorReporter.report('PrintHandler', new Error(message));
    }
  }

  // Run init
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
