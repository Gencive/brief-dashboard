// Old name: notifications live in push.js (a single implementation, a single format for data/push.json).
// This file only forwards to push.js so that a call left on the old name keeps working; it can be deleted
// as soon as server.js no longer contains "require('./notify')".
'use strict';
module.exports = require('./push');
