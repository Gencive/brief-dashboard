# Brief — to be read by any agent opening this repository

A personal dashboard where a Claude agent picks up each task. Everyone installs it on their machine and adapts
it to their job (dev, support, design, finance…). Overview: `README.md`.

**Just given the link of this repository and told "install the Brief for me"?** Run `./setup.sh` (or
`curl -fsSL https://raw.githubusercontent.com/Gencive/brief-dashboard/main/setup.sh | bash` if the repository is not
cloned yet): it uses the clone it runs from, or clones into `~/Documents/brief-dashboard` (`BRIEF_DIR=<folder>` to choose),
and installs Node and Claude Code without sudo. Its `BRIEF_DIR=` line says where the code is. Then follow
`.claude/skills/brief-onboarding/SKILL.md` in that folder from start to finish. Nothing else to guess.

## Three layers: who may change what

| Layer | Where | Who changes it | Update |
|---|---|---|---|
| 1. Core | this repository (`runner/`) | the maintainer, through the main repository | "Update" button |
| 2. Personal | `~/.brief` (`BRIEF_HOME`) | the person and their agents, freely | never touched |
| 3. Local changes to the core | local commits in this repository | the person, when layer 2 is not enough | merged at each update |

**Layer 2 first.** Before touching `runner/`, check whether the need fits in `~/.brief`:
- `config.json`: identity, language (`lang`), task scopes, collectors (`jobs`) and their prompts, extra rules for agents
  (`agentRules`), menu (`ui.menu` = entries shown and their order, `ui.home` = landing view). All settings and their
  defaults: `runner/config.js`.
- `reflexes/*.js`: their monitoring without a model (`{ every, run(ctx) → { data, alert, task } }`), see `runner/reflexes.js`.
- `views/*.js`: everything they see. A file can declare a screen `Brief.view({ id, label, render(el, ctx) })`,
  a number tile for the home `Brief.stat({ id, label, go, value(ctx) → { n, sub } })` and a home card
  `Brief.card({ id, label, side, render(el, ctx) })`. `ctx`: `data` (Brief data), `me(reflex)`, `act(action, input)`,
  `go(view)`, `h` (element factory), `api`.
- `actions/*.js`: the server side of their buttons (`{ label, run(ctx, input) }`), see `runner/actions.js`.
- **The home is composed in `config.json`**: `ui.stats` (tiles, in order: core `board`, `agents`, `prs`, `android`, or their
  `Brief.stat`) and `ui.today` (blocks, in order: core `inbox`, `focus`, `digest`, `agenda`, or their `Brief.card`).
  A developer's home and a support person's home do not have to look alike.
- `locales/<lang>.json`: interface translations added for them (a language the core does not ship, or their own wording).

A complete feature (monitoring + screen + tile + card + button) therefore fits entirely in `~/.brief`: end-to-end example
in `examples/` (`reflexes/disk.js`, `views/disk.js`, `actions/disk-task.js`). **Nothing in `~/.brief` is touched by an
update**; the trial run before restart even checks that these files still load with the new version.
- `memory/`: `profile.md`, `tone.md`, `triage.md`, `playbooks/`.

**Layer 3 if needed.** The person may modify the core on their machine (a core screen to redo, a behavior to change).
In that case:
- make a clear local commit, **never push** to the main repository;
- add a dated line in `~/.brief/core/ADAPTATIONS.md`: what changes and why. The update agent uses it to keep the intent
  when the main repository changes the same files;
- run `node runner/update.js smoke` before restarting the service;
- if the idea could help others, propose a PR to the main repository instead (or an extension point in layer 2).

**What is not changed locally** (protected core, only the maintainer changes it, through a reviewed PR): the agents'
safety rules and blocked tools (`server.js`: `DISALLOWED`, validation before any message is sent), `backup.js`,
`update.js`, `config.js`, `store.js`. If these files conflict, the main repository's version wins.

## Backup and update (without a model first)

- `runner/backup.js`: every night, commit of `~/.brief` into the person's private data repository, with, in
  `~/.brief/core/`, the patch of their local core changes (`local.patch`) and the base commit (`upstream.json`).
- `runner/update.js`: compares with the main repository; the page shows an "Update" banner when something is new. On
  click: backup → merge → trial run of the server on a copy of the data → restart. Conflict or failed trial run: back to
  the previous state, and an agent that knows the person takes over the merge (task created in their Brief).
- Other machine: clone this repository, `git clone <data repository> ~/.brief`, `node runner/update.js restore`, `runner/install.sh`.

## Rules for an agent working here

- Nothing personal in this repository (name, address, token, data): everything goes in `~/.brief`. Secrets go in the
  macOS keychain, never in a file.
- Code, comments, docs and prompts are in English. Every user-visible string goes through `t('English text')` (see
  `runner/i18n.js`). Run `node runner/tools/i18n.js check` before committing, and add the fr/de/pt translations in
  `runner/locales/`. A visible change is proven by a screenshot.
- Try things without triggering anything: `BRIEF_HOME=/tmp/trial BRIEF_NO_JOBS=1 BRIEF_NO_REFLEXES=1 BRIEF_NO_BACKUP=1
  BRIEF_NO_UPDATE=1 CLAUDE_BIN=/usr/bin/false BRIEF_HOST=127.0.0.1 BRIEF_PORT=8799 node runner/server.js`.
- Details of the internals: `runner/README.md` (written for the original Brief, being rewritten).
