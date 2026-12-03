// Exemple de réflexe : surveille l'espace libre du disque, sans modèle.
// À copier dans ~/.brief/reflexes/. Alerte seulement quand on passe sous le seuil (et pas à chaque passage).
module.exports = {
  label: 'Disque',
  every: 30,
  async run(ctx) {
    const out = await ctx.sh('df', ['-k', '/']);
    const cols = out.trim().split('\n').pop().split(/\s+/);
    const freeGo = Math.round(Number(cols[3]) / 1024 / 1024), usedPct = parseInt(cols[4], 10);
    const data = { freeGo, usedPct, history: [...((ctx.prev && ctx.prev.history) || []), { at: new Date().toISOString(), freeGo }].slice(-48) };
    if (freeGo >= 20) return { data };
    return { data, alert: { key: 'bas', title: 'Disque presque plein', body: `${freeGo} Go libres` },
      task: { title: 'Faire de la place sur le disque', prompt: 'Trouve ce qui prend le plus de place sur ce Mac (caches, builds, simulateurs) et propose quoi supprimer. Ne supprime rien sans mon accord.' } };
  },
};
