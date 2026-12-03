# Essayer le Brief dans Docker

Pour voir le Brief sur une machine vierge sans toucher à la sienne. Le conteneur est un Linux : pas de service
launchd, pas de Tailscale, pas de Chrome piloté. Le reste marche : page, tâches, réflexes, vues, actions, sauvegarde,
mise à jour, agents Claude une fois connecté.

```sh
docker compose up -d --build        # construit et lance ; page sur http://localhost:8791
docker compose logs -f brief        # journal du serveur
docker compose exec brief claude    # première fois : /login pour connecter Claude (lien à ouvrir dans ton navigateur)
```

## Jouer l'onboarding comme un nouvel utilisateur

```sh
docker compose exec brief claude    # dans /app, puis écris : installe-moi le Brief
```

Claude lit `CLAUDE.md`, puis déroule le skill `brief-onboarding` (entretien, config, accueil, vues). Dans le conteneur
il saute l'installation du service et le téléphone. Recharge http://localhost:8791 pour voir le résultat ; une
modification de `config.json` demande `docker compose restart brief`.

## Essayer sans connecter Claude

Copie l'exemple complet (réflexe + écran + tuile + carte + bouton), puis relance :

```sh
docker compose exec brief sh -c 'cp examples/reflexes/*.js ~/.brief/reflexes/ && cp examples/views/*.js ~/.brief/views/ && cp examples/actions/*.js ~/.brief/actions/'
docker compose restart brief
```

## Repartir de zéro

```sh
docker compose down -v              # supprime aussi le volume : données, config et connexion Claude du conteneur
```

Ce qui est à la personne vit dans le volume `brief-home` (`/home/brief`), le code dans `/app`. Reconstruire l'image
(`up -d --build`) met le code à jour sans toucher au volume.
