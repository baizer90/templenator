import './style.css';

// Läuft der Templenator eingebettet in der abatehate.art-App (als Stencla)?
// Dann zeigt die App schon Logo und Menü, deshalb blenden wir unsere hier aus.
try {
  if (window.self !== window.top) document.documentElement.classList.add('eingebettet');
} catch {
  document.documentElement.classList.add('eingebettet');
}
// In der App heißt das Werkzeug "Stencla" (intern bleibt es der Templenator).
if (document.documentElement.classList.contains('eingebettet')) {
  const titel = document.querySelector('.intro h1');
  if (titel) titel.textContent = 'Stencla';
}

// Ausklappbares Menü (Hamburger), auf allen Seiten gleich.
const toggle = document.querySelector<HTMLButtonElement>('.menu-toggle');
const nav = document.getElementById('site-nav');
if (toggle && nav) {
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü öffnen');
    nav.hidden = !open;
  });
  nav.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).tagName === 'A') {
      toggle.setAttribute('aria-expanded', 'false');
      nav.hidden = true;
    }
  });
}

// Offline-Modus aktivieren (nicht in der lokalen Entwicklung).
if ('serviceWorker' in navigator && !import.meta.env.DEV) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// "Installieren"-Knopf, wo der Browser es anbietet (Android, Chrome, Edge).
let installEvent: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e as typeof installEvent;
  const row = document.getElementById('installRow');
  if (row) row.hidden = false;
});
document.getElementById('install')?.addEventListener('click', async () => {
  if (!installEvent) return;
  await installEvent.prompt();
  installEvent = null;
  const row = document.getElementById('installRow');
  if (row) row.hidden = true;
});
