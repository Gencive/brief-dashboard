// Ancien nom : les notifications sont dans push.js (une seule mise en œuvre, un seul format pour data/push.json).
// Ce fichier ne fait que renvoyer vers push.js pour qu'un appel resté sur l'ancien nom fonctionne ; il peut être supprimé
// dès que server.js ne contient plus « require('./notify') ».
'use strict';
module.exports = require('./push');
