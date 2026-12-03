// Notifications de l'app Brief : bouton « Activer les notifications » de la vue Agents.
// Chargé après le script de la page (servi par ../push.js, qui envoie aussi les notifications depuis le Mac).
(() => {
  const box = document.getElementById('pushBox');
  if (!box) return;
  const say = (t) => (typeof toast === 'function' ? toast(t) : alert(t));
  const post = async (p, b) => { const r = await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || r.status); return j; };
  const btn = (cls, text, fn) => { const b = document.createElement('button'); b.className = cls; b.textContent = text; b.onclick = fn; return b; };
  const hint = (text) => { const s = document.createElement('span'); s.style.cssText = 'color:var(--soft);font-size:13px;max-width:280px;text-align:right'; s.textContent = text; box.replaceChildren(s); };
  const bytes = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - (s.length % 4)) % 4); return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); };
  const secure = location.protocol === 'https:' || location.hostname === 'localhost';
  const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  async function draw() {
    if (!secure) { // en http le navigateur refuse les notifications : on propose l'adresse https (posée par install.sh, port 8443)
      if (!location.hostname.endsWith('.ts.net')) return hint('Notifications : ouvre le Brief par son adresse https (celle de l’app du téléphone).');
      const a = document.createElement('a'); a.className = 'pill outline sm'; a.href = `https://${location.hostname}:8443/#agents`; a.textContent = 'Notifications : passer en https';
      return box.replaceChildren(a); }
    if (!able) return hint('Notifications : installe d’abord l’app sur l’écran d’accueil.');
    box.replaceChildren(btn('pill outline sm', 'Activer les notifications', on)); // visible tout de suite, même si le service worker tarde à répondre
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub && Notification.permission === 'granted') {
      post('/api/push/subscribe', sub.toJSON()).catch(() => {}); // le Mac garde l'abonnement de cet appareil à jour
      box.replaceChildren(btn('pill outline sm', 'Tester la notification', test), btn('linkbtn', 'Désactiver', off));
    } else box.replaceChildren(btn('pill outline sm', 'Activer les notifications', on));
  }
  async function on() {
    try {
      if ((await Notification.requestPermission()) !== 'granted') return say('Notifications refusées : à autoriser dans les réglages');
      const { key } = await (await fetch('/api/push/key')).json();
      const reg = await navigator.serviceWorker.ready;
      const old = await reg.pushManager.getSubscription(); if (old) await old.unsubscribe();
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
      await post('/api/push/subscribe', sub.toJSON());
      say('Notifications activées'); draw();
    } catch (e) { say('Activation impossible : ' + e.message); }
  }
  async function off() {
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) { await post('/api/push/unsubscribe', { endpoint: sub.endpoint }); await sub.unsubscribe(); }
      say('Notifications désactivées'); draw();
    } catch (e) { say('Désactivation impossible : ' + e.message); }
  }
  async function test() {
    try { const r = await post('/api/push/test'); say(r.sent ? 'Notification envoyée' : 'Aucun appareil n’a reçu la notification'); }
    catch (e) { say('Test impossible : ' + e.message); }
  }

  // Appui sur une notification alors que l'app est déjà ouverte : le service worker demande d'afficher les agents.
  if (able) navigator.serviceWorker.addEventListener('message', (e) => {
    if (!e.data || e.data.type !== 'brief-open') return;
    if (typeof setView === 'function') setView('agents');
    if (typeof load === 'function') load();
  });
  draw().catch(() => {});
})();
