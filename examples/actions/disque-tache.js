// Exemple d'action : le côté serveur d'un bouton. À copier dans ~/.brief/actions/.
// Appelée par la carte « Disque » avec ctx.act('disque-tache') → POST /api/act/disque-tache. Aucun modèle n'est lancé :
// l'action crée une tâche, et c'est la personne qui décide de lancer un agent dessus.
module.exports = {
  label: 'Créer une tâche de ménage du disque',
  async run(ctx) {
    const d = ctx.data('disque'); // dernières données du réflexe « disque »
    if (!d) return { created: false, why: 'pas encore de relevé' };
    const t = ctx.addTask({ title: `Faire de la place sur le disque (${d.freeGo} Go libres)`, urgency: 3,
      prompt: 'Liste les 10 plus gros dossiers de mon dossier personnel et propose quoi supprimer. Ne supprime rien sans mon accord.' });
    ctx.log(`tâche ${t.id}`);
    return { created: true, task: t.id };
  },
};
