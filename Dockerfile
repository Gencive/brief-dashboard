# Brief dans un conteneur : pour l'essayer sur une machine vierge (Linux), sans rien installer sur la sienne.
# Voir docs/docker.md. Le dépôt est copié dans /app avec son historique git ; tout ce qui est à la personne
# (~/.brief, connexion Claude) vit dans le volume monté sur /home/brief.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git gh curl ca-certificates zsh procps \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g @anthropic-ai/claude-code \
 && useradd -m -s /bin/bash brief
COPY --chown=brief:brief . /app
USER brief
WORKDIR /app
# BRIEF_ALLOW_PRIVATE : accepte la machine hôte, qui arrive par le réseau privé de Docker. docker-compose.yml ne publie
# le port que sur 127.0.0.1 : garde-le ainsi, la page n'a pas de mot de passe.
ENV BRIEF_HOME=/home/brief/.brief BRIEF_HOST=0.0.0.0 BRIEF_PORT=8790 BRIEF_RESTART=exit BRIEF_ALLOW_PRIVATE=1
EXPOSE 8790
# Pas de launchd ici : le conteneur lance le serveur, et Docker le relance après une mise à jour (restart: unless-stopped).
CMD ["node", "runner/server.js"]
