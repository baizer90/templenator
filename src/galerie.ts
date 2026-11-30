// Galerie: liest die Liste der Werke aus galerie/werke.json.
// Eintrag: { "bild": "galerie/datei.jpg", "titel": "...", "von": "...", "ort": "...", "ebenen": 3 }

interface Werk {
  bild: string;
  titel?: string;
  von?: string;
  ort?: string;
  ebenen?: number;
}

const el = document.getElementById('gallery')!;
const link = document.getElementById('submitLink') as HTMLAnchorElement | null;
if (link) {
  const body =
    'Hallo,\n\nanbei mein Werk für die Templenator-Galerie.\n\n' +
    'Nennt mich: \nOrt / Untergrund (optional): \nAnzahl Schablonen: \n\n' +
    'Ich habe die Rechte an dem Foto und bin mit der Veröffentlichung in der Galerie einverstanden.\n';
  link.href = `${link.href}?subject=${encodeURIComponent('Templenator Galerie')}&body=${encodeURIComponent(body)}`;
}

fetch('./galerie/werke.json', { cache: 'no-cache' })
  .then((r) => (r.ok ? r.json() : []))
  .catch(() => [])
  .then((werke: Werk[]) => {
    if (!Array.isArray(werke) || werke.length === 0) {
      el.innerHTML =
        '<p class="empty">Noch ist die Galerie leer. <strong>Sei die oder der Erste!</strong> ' +
        'Schick uns dein Werk, wie unten beschrieben.</p>';
      return;
    }
    for (const w of werke) {
      const fig = document.createElement('figure');
      const img = document.createElement('img');
      img.src = w.bild;
      img.alt = w.titel ? `${w.titel}${w.von ? ' von ' + w.von : ''}` : 'Werk aus der Galerie';
      img.loading = 'lazy';
      const cap = document.createElement('figcaption');
      const parts = [w.von, w.ort, w.ebenen ? `${w.ebenen} Schablonen` : ''].filter(Boolean);
      cap.innerHTML = '';
      if (w.titel) {
        const t = document.createElement('strong');
        t.textContent = w.titel;
        cap.append(t, document.createElement('br'));
      }
      cap.append(parts.join(' · '));
      fig.append(img, cap);
      el.append(fig);
    }
  });
