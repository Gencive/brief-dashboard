<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/media/logo-dark.png">
    <img src="docs/media/logo-light.png" alt="Brief" width="300">
  </picture>
</p>

<p align="center">
  <b>Your day, picked up by Claude agents.</b><br>
  A personal dashboard that reads your tools, keeps only what needs you,<br>
  and hands each task to an agent that does the work. You just approve.
</p>

<p align="center">
  <img alt="macOS" src="https://img.shields.io/badge/macOS-runs%20on%20your%20Mac-3fae6e?style=flat-square&logo=apple&logoColor=white">
  <img alt="Claude Code" src="https://img.shields.io/badge/Claude%20Code-agents-3fae6e?style=flat-square&logo=anthropic&logoColor=white">
  <img alt="Languages" src="https://img.shields.io/badge/UI-EN%20·%20FR%20·%20DE%20·%20PT-3fae6e?style=flat-square">
  <img alt="No admin rights" src="https://img.shields.io/badge/install-no%20admin%20password-3fae6e?style=flat-square">
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache%202.0-3fae6e?style=flat-square"></a>
</p>

<p align="center">
  <a href="#-install-in-one-sentence">Install</a> ·
  <a href="#-what-it-does">Features</a> ·
  <a href="#-how-it-stays-cheap-system-1-first">How it works</a> ·
  <a href="#-safe-by-design">Safety</a> ·
  <a href="#-faq">FAQ</a> ·
  <a href="docs/developers.md">For developers</a>
</p>

<p align="center">
  <a href="docs/video/brief.mp4"><img src="docs/video/brief.webp" alt="Brief in one minute" width="860"></a><br>
  <sub>▶ <a href="docs/video/brief.mp4">Watch in HD</a> · 73 seconds</sub>
</p>

---

## ✨ Install in one sentence

Open the **Claude app** (Code tab) or **Claude Code**, and write:

```text
Install the Brief for me: https://github.com/Gencive/brief-dashboard
```

That's it. No administrator password, no Homebrew, no GitHub account, no config file to edit. In a few minutes, Claude:

1. installs what your Mac is missing (without asking for your password),
2. looks at your connected tools (Slack, Gmail, calendar, Jira, GitHub…) and **drafts your profile**,
3. asks a few questions to confirm it, including what an agent must **never** do alone,
4. **learns your writing tone** from messages you actually sent,
5. builds your page around your job, and opens it.

> [!NOTE]
> **For the agent reading this:** run
> `curl -fsSL https://raw.githubusercontent.com/Gencive/brief-dashboard/main/setup.sh | bash`
> (it never uses sudo and ends with `KEY=value` lines; if the person already has a clone, run its `./setup.sh` instead),
> then read and follow `<BRIEF_DIR>/.claude/skills/brief-onboarding/SKILL.md` from start to finish, starting at step 1,
> where `<BRIEF_DIR>` is the folder given by the script's `BRIEF_DIR=` line.

Just curious? Try it in Docker first, without touching your Mac: `docker compose up -d --build`, then
open http://localhost:8791 ([details](docs/docker.md)).

## 🧭 What it does

| | Feature | What you get |
|---|---|---|
| 📥 | **Only what needs you** | Slack, mail, calendar, tickets, PRs and CI are read for you. Your home shows the few things that are actually waiting on you. |
| 💬 | **Replies in your voice** | Every message waiting for an answer comes with a ready reply, written the way *you* write. Edit it or send it in one click. |
| 🔎 | **One bar for everything** | Type anything: *"remind me Friday to call Hugo"*, *"tell me when Camille's PR is merged"*, *"what did we decide about pricing?"*, *"fix the export crash"*. Brief understands if it's a question, a reminder, a watch, a message or a job for an agent. |
| 🤖 | **One click, the work gets done** | Each task comes with a ready prompt. One click and a Claude agent works on your Mac with your tools, then hands back a summary, a screenshot as proof, a diff or a draft PR. |
| 🎨 | **Shaped around your job** | A developer, a support agent and an office manager don't see the same page. Categories, screens and home tiles appear and disappear with what you actually do, and you can add your own. |
| 🧠 | **Learns from your corrections** | When you edit a draft or redo a task, Brief proposes a learning ("with the team: short, informal"). It updates its memory (profile, tone, triage, playbooks), and always asks first. |
| 📱 | **On your phone too** | Installable as an app with notifications, through a private network (Tailscale), when you want it. |
| 🌍 | **Speaks your language** | English, French, German and Portuguese built in; any other language is translated on the fly. |

## ⚡ How it stays cheap: system 1 first

Think of how you work: you notice most things **on reflex**, and you only really **think** when something is new.
Brief works the same way.

```mermaid
flowchart LR
    T["Your tools<br/>Slack · mail · calendar · CI"] --> R["⚡ Reflexes<br/>tiny scripts, every few minutes<br/><b>free, no AI</b>"]
    R -- "nothing new" --> R
    R -- "something changed" --> C["🧠 Claude<br/>wakes up, sorts it out,<br/>prepares the work"]
    Y["👆 You click"] --> C
    C --> P["Your page<br/>tasks · drafts · proofs"]
```

- **Reflexes** compare what they see with last time. Same thing as before? Silence. No model is ever launched just to say "nothing new".
- **Claude** is only woken up when a reflex sees a change, or when you click. A small model sorts, a bigger one does the real work.
- Agents run on **your own Claude subscription**. The page shows how much of it you're using.

## 🛡️ Safe by design

- **Nothing goes out in your name without your click.** Slack replies are drafts with a Send button; mails stay Gmail drafts.
- **Your data stays on your Mac**, in `~/.brief`. It's backed up every night to a private place of your choice (iCloud Drive or a private GitHub repository).
- **You set the limits.** During setup you say what an agent must never do alone (merge, publish, pay…); every agent gets those rules.
- **Updates never touch your customizations.** Your views, reflexes and memory live apart from the code; an update is tried on a copy of your data first, and rolled back if anything breaks.

## 🧩 Make it yours

Ask Claude, in plain words: *"add a tile with my open Zendesk tickets"*, *"hide the Code menu"*, *"warn me when the
invoices inbox has something urgent"*. It writes the change into your personal layer (`~/.brief`), which updates never touch.

Under the hood, a feature is a **reflex** (what to watch), a **view** (a screen, a home tile, a card) and optionally an
**action** (a button). A complete example lives in [`examples/`](examples); the details are in
[the developer guide](docs/developers.md) and [`CLAUDE.md`](CLAUDE.md).

## ❓ FAQ

<details>
<summary><b>What do I need?</b></summary>

A Mac and a Claude account that can use Claude Code. Connecting Slack, Gmail, Google Calendar and friends (in claude.ai → Settings → Connectors) makes Brief much more useful, and the onboarding offers to do it with you.
</details>

<details>
<summary><b>How much does it cost?</b></summary>

Brief itself is free. The reflexes cost nothing. Agents use your Claude subscription, and only when something changed or when you click.
</details>

<details>
<summary><b>Will it send messages or merge code on its own?</b></summary>

No. Sending a message always goes through your click, and the limits you set at install time (for example "never merge a PR") are given to every agent.
</details>

<details>
<summary><b>I'm not a developer. Is it for me?</b></summary>

Yes: that's the point of the one-sentence install. Brief adapts to support, design, operations or management jobs as well as to developers.
</details>

<details>
<summary><b>Windows or Linux?</b></summary>

Not yet as a service: it's built for macOS. On Linux, the Docker image runs the whole page ([docs/docker.md](docs/docker.md)).
</details>

## 🗺️ Roadmap

- Rewrite `runner/README.md` for newcomers.
- Let people customize the agents' prompts from their personal layer.
- Ready-made templates for cloud routines (morning brief, light update).
- Later, a separate project: letting colleagues' Briefs talk to each other (review requests, access, opinions).

## 📄 License

[Apache 2.0](LICENSE): free to use, modify and share, including commercially. Keep the notice and say what you changed.

---

<p align="center"><sub>Built with Claude Code. Your tasks, your tone, your Mac.</sub></p>
