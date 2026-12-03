---
name: brief-onboarding
description: Installs the Brief on a person's machine and adapts it to their job - prerequisites, short interview, language, config, views, connectors, Tailscale, backup. Triggers - "install the Brief for me", "install the Brief", "Brief onboarding", "set up my Brief", "adapt the Brief to my job", "set up Brief", "installe-moi le Brief".
---

# Install and adapt the Brief for a person

You are installing for someone who is not necessarily a developer. One step at a time, one question at a time, no
jargon. Check each step before the next one. Read `CLAUDE.md` at the root before starting (the three layers).

**Language of the interview.** Conduct the whole onboarding in the language the person writes in. Switch if they do.

**In Docker or on Linux** (`uname` does not answer `Darwin`): this is a trial. The server is already running (the
container starts it), so skip `brew`, step 7 (service) and step 8 (phone). After writing `config.json`, tell the person
to restart the container (`docker compose restart brief`). See `docs/docker.md`.

## 1. Explain in three sentences, before any command

The Brief is a page on your Mac that lists what you have to do. Small scripts watch your tools at no cost, and you launch
a Claude agent on a task with one click. Nothing goes out in your name (Slack, mail) without your approval.

## 2. Prerequisites (check, install what is missing with their consent)

- macOS, `git`, `node` 20 or later (`brew install node`), Claude Code signed in (`claude --version`).
- `gh auth status`: used for the private backup repository (and for pull requests for devs). Otherwise `brew install gh`, then `gh auth login`.
- The repository in `~/Documents/brief-dashboard`. If it already exists: `git pull`, do not clone it again.
- Do they already have a Brief on another machine? `git clone <their data repository> ~/.brief`, `node runner/update.js restore`,
  then go straight to step 7.

## 3. Language

Ask early, before the interview: which language do they want for their Brief? Default is English. Shipped: English,
French, German, Portuguese. Anything else is possible.

Write it as `lang` (ISO code like "en", "fr", "de", "pt", "es") in `~/.brief/config.json`.

If the language is not shipped:
- run `node runner/tools/i18n.js missing <lang>`;
- write the translations yourself into `~/.brief/locales/<lang>.json`: a JSON object, English string → translation, keep
  the `{placeholders}` unchanged. The interface is then translated from the first launch;
- the server also completes missing strings by itself at startup.

Everything you write for the person from now on must be in that language: scope labels and hints in `config.json`,
`memory/profile.md`, `memory/tone.md`, `memory/triage.md`, the labels of their views, cards and tiles, and the outputs of
the job prompts. In particular, `tone.md` describes how the person writes in THEIR language(s).

## 4. Interview: understand their role and their need (the core of the onboarding)

Ask these questions one by one, rephrase, and note the answers:
1. Your first name, your role, your team.
2. A typical day: which tools do you open first? (Slack, mail, Jira, Zendesk, Figma, spreadsheet…)
3. What do you monitor that you would like to stop checking yourself? (ticket queue, reviews, invoices, builds…)
4. What would you like to delegate to an agent? What must it never do alone?
5. Your tasks fall into which big topics? (they become their scopes)
6. Do you want the Brief on your phone?

Do not invent: if an answer is missing, ask again. Do not copy a dev's config for someone in support.

## 5. Write their personal layer (`~/.brief`)

`~/.brief` is created from the template as soon as the runner is loaded (`node runner/update.js smoke` is enough). Then:
- `config.json`: `user`, `lang` (step 3), `scopes` (their topics, the first one is the default), `slackWorkspace`, `jobs` (the `inbox`
  collector suits everyone; add a job-specific collector only if they ask), `agentRules` (what an agent must never do
  alone, question 4), `github.repos` empty if they do not code.
- **Their home**: this is the screen they will see every morning, it must speak about THEIR job, not a dev's.
  Compose it with `ui.stats` (their 2 to 4 key numbers: their own `Brief.stat`, plus `board` and `agents` if useful to them)
  and `ui.today` (their `Brief.card` cards first, then the useful core blocks: `inbox`, `focus`, `agenda`).
  Remove everything they did not mention. Complete model: `examples/views/disk.js`.
- `ui.menu`: only the entries useful to their job. Someone who does not code needs neither `code` nor `android`:
  for example `["today", "board", "<their view>", "agents", "journal"]`. `ui.home`: the view they want to see on arrival.
- `memory/profile.md` and `memory/tone.md`: what the interview taught you, in a few lines. For the tone, ask for two or
  three messages they really wrote; if they give none, leave `tone.md` as is (the Brief will learn it from their
  corrections).
- Core ids: menu `today`, `board` (Tasks), `agents`, `code` (projects and pull requests), `android` (app metrics),
  `journal` (week and meetings); tiles `board`, `agents`, `prs`, `android`; blocks `inbox` (messages to reply to,
  needs the `inbox` collector in `jobs`), `focus` (what is waiting for you), `digest`, `agenda`. Their view must be in
  `ui.menu` to appear. `ui.stats` and `ui.today` replace the default lists: name everything they keep.
- A card goes in the wide column by default; `side: true` for a small reminder card in the right column.
- For what they monitor most (question 3): the reflex that collects the data in `reflexes/`, then in `views/` the tile,
  the home card and the detail screen that show it, and in `actions/` the button if one is needed (models:
  `examples/`). As long as access to their tool is not connected, the reflex returns empty data and the card says so
  ("to connect: …"): never invent numbers. A reflex never launches a model: it reads, compares, and alerts only when
  something changes. If an API token is needed: macOS keychain (`security add-generic-password`), never in a file.

If their need does not fit in `~/.brief`, you may change the core on their machine: rules in `CLAUDE.md` (layer 3).

## 6. Connectors (MCP)

`claude mcp list` shows what is connected. The Brief relies on the claude.ai connectors: Slack, Gmail, Google
Calendar, and depending on the job Granola, Atlassian, Notion, Drive. Missing ones are authorized in claude.ai →
Settings → Connectors (they click, you cannot do it for them). Connect only what is useful for their job, and check
each one with a simple read.

## 7. Install the service

`cd runner && ./install.sh`: service started at login. If the script says a service with the same name exists,
run again with `BRIEF_LABEL=local.brief-dashboard ./install.sh`. Open the page, check that it responds, take a screenshot
and show it to them: do the menu and the home match what they described? Fix until they do.

## 8. Phone (only if they said yes)

Tailscale on the Mac and on the phone, same account (`brew install --cask tailscale`, they sign in themselves).
Run `./install.sh` again: it prints the HTTPS address to open on the phone, then "Add to Home Screen".
In the page: "Enable notifications".

## 9. Backup

`node runner/backup.js setup --github` creates their private `brief-data` repository and pushes to it. Check with
`node runner/backup.js status`. Tell them: your tasks, your memory and your adaptations go there every night, and that is
what lets you rebuild everything on another Mac.

## 10. Show them, in two minutes

Add a task, launch an agent on it, read the answer, approve a draft. Where to change something: "ask Claude Code in this
folder". The "Update" banner appears when the Brief evolves: one click, their adaptations are kept.

Before concluding: `node runner/update.js smoke` must answer `ok: true`, and `curl -s localhost:<port>/api/me` must
show their reflexes without error.

End with a short recap: what is installed, what is left to authorize on their side, and what you adapted for them.
