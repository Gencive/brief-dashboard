# Try the Brief in Docker

To see the Brief on a blank machine without touching yours. The container is Linux: no launchd service, no Tailscale,
no driven Chrome. The rest works: page, tasks, reflexes, views, actions, backup, update, Claude agents once connected.

```sh
docker compose up -d --build        # builds and starts; page on http://localhost:8791
docker compose logs -f brief        # server log
docker compose exec brief claude    # first time: /login to connect Claude (link to open in your browser)
```

## Play the onboarding as a new user

```sh
docker compose exec brief claude    # in /app, then write: install the Brief for me
```

Claude reads `CLAUDE.md`, then runs the `brief-onboarding` skill (interview, config, home, views). In the container it
skips the service installation and the phone setup. Reload http://localhost:8791 to see the result; a change to
`config.json` needs `docker compose restart brief`.

## Try without connecting Claude

Copy the complete example (reflex + screen + tile + card + button), then restart:

```sh
docker compose exec brief sh -c 'cp examples/reflexes/*.js ~/.brief/reflexes/ && cp examples/views/*.js ~/.brief/views/ && cp examples/actions/*.js ~/.brief/actions/'
docker compose restart brief
```

## Start from scratch

```sh
docker compose down -v              # also deletes the volume: data, config and the container's Claude login
```

What belongs to the person lives in the `brief-home` volume (`/home/brief`), the code in `/app`. Rebuilding the image
(`up -d --build`) updates the code without touching the volume.
