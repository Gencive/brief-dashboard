# Brief

A personal dashboard, for work and personal tasks, where a Claude agent picks up each task. Everyone installs it on
their own machine and adapts it to their job. "System 1
first" principle: scripts without a model watch things and compare with the previous state. A model is woken up only
when something changed, or when the person clicks.

## Install

Open the Claude app (Code tab) or Claude Code, and write:

> Install the Brief for me: https://github.com/Gencive/brief-dashboard

That is all. No administrator password, no Homebrew, no GitHub account needed. Claude installs what is missing, looks at
your connected tools (Slack, calendar, GitHub…) to draft your profile, asks a few questions to confirm it, learns your
writing tone from your sent messages, then sets up your page.

> **For the agent reading this:** run
> `curl -fsSL https://raw.githubusercontent.com/Gencive/brief-dashboard/main/setup.sh | bash`
> (it never uses sudo; it prints `KEY=value` lines at the end), then read and follow
> `~/Documents/brief-dashboard/.claude/skills/brief-onboarding/SKILL.md` from start to finish, starting at step 1.

To try it first without installing anything on your machine: `docker compose up -d --build`, then
http://localhost:8791 (see `docs/docker.md`).

## Languages

The interface ships in English (default), French, German and Portuguese. The language is asked during onboarding and
stored as `lang` in `~/.brief/config.json`. Any other language is translated on the fly into
`~/.brief/locales/<lang>.json`. That file is kept across updates and you can edit it. Agents write to the person in that
language. The memory files (profile, tone, triage) are written in the person's language.

## Adapt without losing updates

Everyone has different needs: support does not work like a developer. Three layers (details in `CLAUDE.md`):

1. **The core** (`runner/`): shared, changed by the main repository.
2. **The personal layer** (`~/.brief`): config, menu, home composition (`ui.stats`, `ui.today`), reflexes, views, tiles,
   cards, actions, memory. A complete feature fits in it. Free, never touched by an update.
3. **Local changes to the core**: allowed on your machine, as local commits. They are copied every night as a patch into
   `~/.brief/core/`, so into the backup repository.

When the main repository moves forward, the page shows "Update" (`runner/update.js`, comparison without a model). On
click: backup, merge with the local changes, trial run of the server on a copy of the data, restart. If the merge gets
stuck or the trial run fails, everything goes back to the previous state and an agent that knows the person takes over
the update.

## What this repository contains

**`runner/`** runs on each person's machine. This is where personalization lives: their dashboard, views, reflexes,
actions, memory. Claude Code agents get their terminal, files and connectors there. Connecting several people's Briefs
to each other is a separate project, for later.

## What belongs to the person: `BRIEF_HOME` (`~/.brief` by default)

The runner code is shared and holds nothing personal. On first launch, `~/.brief/` is created from `runner/template/`:

| Path | Role |
|---|---|
| `config.json` | who they are, their language, their task scopes, their collectors and their hours, their Chrome profiles, their repositories |
| `memory/` | `profile.md`, `tone.md`, `triage.md`, `playbooks/`: what the Brief learns from their corrections, with their consent |
| `reflexes/*.js` | their system 1 reflexes (see `runner/reflexes.js`): `{ every, run(ctx) → { data, alert, task } }` |
| `views/*.js` | their views: `Brief.view({ id, label, render(el, ctx) })`, which read the data of their reflexes |
| `locales/<lang>.json` | interface translations added for them |
| `data/` | tasks, agent runs, signals… never in the code repository |

A reflex notifies and creates a task only when the key of its alert changes: same alert = silence. A reflex never
launches a model; the person launches the agent from the task.

Complete example (reflex + "Disk" view) in `examples/`.

## Nightly backup: one data repository per person

`BRIEF_HOME` is a git repository on its own, separate from the code one. Every night (3 am by default, caught up when
the Mac wakes), `runner/backup.js` commits there if something is new, then runs `git push` if a remote is set. No model;
a notification is sent only when the backup starts failing.

```sh
node runner/backup.js setup --github     # creates a private GitHub repository "brief-data" and pushes to it (or: setup <git url>)
node runner/backup.js                    # back up right now
node runner/backup.js status
git clone <url> ~/.brief                 # other machine: your data…
node runner/update.js restore            # … then your local core changes, replayed on a fresh clone of the main repository
```

Backed up: `config.json`, `memory/`, `reflexes/`, `views/`, `locales/`, and in `data/` the tasks, meetings, projects and
their journals, reminders, signals. Left out (`~/.brief/.gitignore`, editable): attached files, run transcripts, work
folders, search index, notification keys, logs.

## Run

```sh
cd runner
BRIEF_HOME=~/.brief node server.js          # http://localhost:8790 (port set in config.json)
```

Useful variables to try things without triggering anything: `BRIEF_NO_JOBS=1` (no collectors), `BRIEF_NO_REFLEXES=1`,
`CLAUDE_BIN=/usr/bin/false` (no model launched), `BRIEF_HOST=127.0.0.1`.
`runner/install.sh` installs the launchd service (macOS); Tailscale is optional.

## Roadmap

- `runner/README.md` still describes the original Brief: to be rewritten for a newcomer;
- try the install skill with a non-developer;
- missing extension point in layer 2: the agent prompts;
- cloud routines (morning brief, light update): their prompts live on claude.ai, to be provided as templates.
