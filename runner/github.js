// Pull requests GitHub, sans modèle : un appel GraphQL par le `gh` du Mac (déjà connecté), gardé en mémoire 3 minutes.
//   toReview : les PR ouvertes où on me demande une relecture (ou que j'ai déjà relues et qui ont bougé depuis)
//   mine     : mes PR ouvertes, avec l'état des relectures et de la CI (intégration continue)
// Seulement les PR touchées ces RECENT_DAYS derniers jours : les vieilles PR oubliées n'apparaissent pas.
'use strict';
const { execFile } = require('child_process');

const RECENT_DAYS = 21, TTL = 3 * 60000;
let cache = null, at = 0, pending = null, login = null, lastError = null;

const gh = (args) => new Promise((ok, ko) => execFile('gh', args, { timeout: 30000, maxBuffer: 8e6, env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}` } },
  (e, out, err) => e ? ko(new Error((err || e.message).trim().slice(0, 200))) : ok(out)));

const FIELDS = `... on PullRequest { number title url isDraft createdAt updatedAt author { login } repository { nameWithOwner }
  reviewDecision mergeStateStatus additions deletions
  reviewRequests(first: 10) { nodes { requestedReviewer { ... on User { login } ... on Team { name } } } }
  latestReviews(first: 10) { nodes { author { login } state submittedAt } }
  reviewThreads(first: 60) { nodes { isResolved } }
  commits(last: 1) { nodes { commit { committedDate statusCheckRollup { state } } } } }`;

function shape(p, me) {
  const last = (p.commits.nodes[0] || {}).commit || {};
  const reviews = p.latestReviews.nodes.filter((r) => r.author && r.author.login !== p.author.login).map((r) => ({ who: r.author.login, state: r.state, at: r.submittedAt }));
  const mine = reviews.find((r) => r.who === me);
  return { repo: p.repository.nameWithOwner.split('/')[1], fullRepo: p.repository.nameWithOwner, number: p.number, title: p.title, url: p.url, draft: p.isDraft,
    author: p.author.login, created: p.createdAt, updated: p.updatedAt, lastCommit: last.committedDate || null, size: (p.additions || 0) + (p.deletions || 0),
    decision: p.reviewDecision, merge: p.mergeStateStatus, ci: (last.statusCheckRollup || {}).state || null,
    requested: p.reviewRequests.nodes.map((n) => n.requestedReviewer && (n.requestedReviewer.login || n.requestedReviewer.name)).filter(Boolean),
    reviews, myReview: mine ? mine.state : null, myReviewAt: mine ? mine.at : null,
    threads: p.reviewThreads.nodes.filter((t) => !t.isResolved).length };
}

async function fetchAll() {
  if (!login) login = (await gh(['api', 'user', '--jq', '.login'])).trim();
  const since = new Date(Date.now() - RECENT_DAYS * 864e5).toISOString().slice(0, 10);
  const q = (s) => `search(query: "is:pr is:open archived:false updated:>=${since} ${s}", type: ISSUE, first: 40) { nodes { ${FIELDS} } }`;
  const query = `{ asked: ${q(`review-requested:${login}`)} reviewed: ${q(`reviewed-by:${login} -author:${login}`)} mine: ${q(`author:${login}`)} }`;
  const d = JSON.parse(await gh(['api', 'graphql', '-f', `query=${query}`])).data;
  const asked = d.asked.nodes.map((p) => shape(p, login));
  const seen = new Set(asked.map((p) => p.url));
  // Déjà relue par moi, mais l'auteur a poussé des commits depuis : à revoir.
  const again = d.reviewed.nodes.map((p) => shape(p, login)).filter((p) => !seen.has(p.url) && p.myReviewAt && p.lastCommit && p.lastCommit > p.myReviewAt).map((p) => ({ ...p, again: true }));
  const byUpdate = (a, b) => b.updated.localeCompare(a.updated);
  return { login, since, toReview: [...asked, ...again].filter((p) => !p.draft).sort(byUpdate), mine: d.mine.nodes.map((p) => shape(p, login)).sort(byUpdate) };
}

// Ne bloque jamais la page : rend ce qu'on a, et relance en fond si c'est trop vieux.
function refresh(force) {
  if (pending || (!force && Date.now() - at < TTL)) return pending;
  pending = fetchAll().then((d) => { cache = d; at = Date.now(); lastError = null; }).catch((e) => { lastError = e.message; at = Date.now(); console.error('GitHub : ' + e.message); })
    .finally(() => { pending = null; });
  return pending;
}
function view() { refresh(false); return cache ? { ...cache, at: new Date(at).toISOString(), refreshing: !!pending, error: lastError } : { toReview: [], mine: [], at: null, refreshing: !!pending, error: lastError }; }

module.exports = { view, refresh };
