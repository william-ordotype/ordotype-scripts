#!/usr/bin/env node
/**
 * Mêmes cas que test/paiement-ecran.js, sur une page où nos champs sont affichés avant
 * l'arrivée du script. À retirer quand la fixture sera cette page-là.
 */
process.argv[2] = 'visible';
require('./paiement-ecran.js');
