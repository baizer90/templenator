// Schritte als Reiter (Andy, 03.12.): Am Handy und Tablet hochkant ist immer nur ein Schritt
// offen (1 Ausschnitt · 2 Bild · 3 Ebenen · 4 Größe · 5 Druck). Das Bild bleibt oben stehen,
// so sieht man jede Änderung sofort. Am Computer stehen weiter alle Schritte untereinander
// (dort blendet das CSS die Reiter aus und zeigt alle Abschnitte).

export function schritteAnbinden(wurzel: ParentNode = document): void {
  const knoepfe = [...wurzel.querySelectorAll<HTMLButtonElement>('.schritte [data-schritt]')];
  const abschnitte = [...wurzel.querySelectorAll<HTMLDetailsElement>('.controls details')];
  const zeige = (nr: number) => {
    knoepfe.forEach((k) => k.setAttribute('aria-selected', String(Number(k.dataset.schritt) === nr)));
    abschnitte.forEach((d, i) => {
      d.classList.toggle('aktiv', i === nr);
      if (i === nr) d.open = true; // Am Handy ist der Abschnitt immer aufgeklappt
    });
  };
  knoepfe.forEach((k) => k.addEventListener('click', () => zeige(Number(k.dataset.schritt))));
  zeige(0);
}
