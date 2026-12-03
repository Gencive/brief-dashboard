// Exemple de vue : affiche les données du réflexe « disque ». À copier dans ~/.brief/views/.
Brief.view({
  id: 'disque',
  label: 'Disque',
  async render(el, { me, h }) {
    const r = await me('disque');
    const d = (r && r.data) || null;
    el.replaceChildren(
      h('div', { class: 'head' }, h('div', {}, h('h1', {}, 'Disque'), h('p', {}, r ? `Relevé ${new Date(r.at).toLocaleString('fr-FR')}` : 'Pas encore de relevé.'))),
      h('div', { class: 'card' }, d ? h('div', { class: 'metrics big' },
        h('div', { class: 'stat' }, h('h3', {}, 'Libre'), h('b', {}, `${d.freeGo} Go`)),
        h('div', { class: 'stat' }, h('h3', {}, 'Utilisé'), h('b', {}, `${d.usedPct} %`))) : h('p', {}, '—')));
  },
});

// Sur l'accueil : une tuile de chiffre et une carte, nourries par le même réflexe. `ui.stats` et `ui.today` dans
// config.json choisissent lesquelles s'affichent et dans quel ordre, au milieu des blocs du cœur.
Brief.stat({
  id: 'disque',
  label: 'Disque libre',
  go: 'disque', // un clic ouvre la vue
  async value({ me }) { const r = await me('disque'); const d = r && r.data; return d ? { n: `${d.freeGo} Go`, sub: `${d.usedPct} % utilisé` } : { n: '—', sub: 'pas encore de relevé' }; },
});
Brief.card({
  id: 'disque-carte',
  label: 'Disque',
  side: true, // colonne étroite de droite ; sans `side` : colonne principale
  async render(el, { me, h, act }) {
    const r = await me('disque'); const d = r && r.data;
    el.replaceChildren(h('p', {}, d ? `${d.freeGo} Go libres (${d.usedPct} % utilisé).` : 'Pas encore de relevé.'),
      // Bouton → action côté serveur (examples/actions/disque-tache.js) : le serveur crée une tâche, aucun modèle lancé.
      h('button', { class: 'pill outline sm', onclick: async (e) => { e.target.disabled = true; const x = await act('disque-tache'); e.target.textContent = x.created ? 'Tâche créée' : 'Déjà dans tes tâches'; } }, 'Créer une tâche de ménage'));
  },
});
