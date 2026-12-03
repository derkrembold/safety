# Verbinden im Zuverlässigkeitsdiagramm an die Fehlerbaum-Mechanik angepasst (Issue #61)

Agent: Claude Code.

Verbinden von Blöcken im Zuverlässigkeitsdiagramm-Editor funktioniert jetzt genau wie im
Fehlerbaum-Editor: durchgehendes Ziehen mit sichtbarer, gestrichelter Vorschaulinie, die
dem Zeiger folgt, Verbindung beim Loslassen über dem Zielanschluss — statt der vorherigen
Klick-Sequenz (Ausgang anklicken, dann Eingang anklicken) bzw. nativem HTML5-Drag-and-Drop
zwischen den Anschlüssen.

Die gemeinsame Zeiger-Verfolgung (`track()`, Fenster-weite `pointermove`/`pointerup`/
`pointercancel`-Listener) ist jetzt in `src/shared/pointerTracking.ts` ausgelagert und
wird von beiden Editoren importiert — damit ist es tatsächlich dieselbe Mechanik, kein
separat gepflegter Nachbau. `FehlerbaumEditor.tsx` hatte zuvor eine eigene, identische
Kopie dieser Funktion; die wurde entfernt und durch den Import ersetzt.

Unverändert bleiben: Erzeugen eines Blocks per Palette-Drag-and-Drop, Verschieben eines
bestehenden Blocks per nativem Drag (`moveType`), Auswählen und Löschen. Nur das
Verbinden (Ausgang → Eingang) wurde umgestellt — das war der alleinige Gegenstand von #61.

Bestehendes Verhalten bleibt erhalten: Ablehnung von Duplikaten ("Diese Verbindung
besteht bereits.") und Zyklen ("Diese Verbindung würde einen Kreis erzeugen."), sowie die
neue Meldung beim Versuch, zwei gleichartige Anschlüsse (z. B. zwei Ausgänge) zu verbinden
("Ein Ausgang kann nur mit einem Eingang verbunden werden."), wörtlich wie im Fehlerbaum.

## Verifikation am 3. Dezember 2026

275 Tests in 28 Dateien bestanden (die beiden bestehenden Verbindungstests auf die neue
Zieh-Mechanik umgestellt, ein neuer Test für die Vorschaulinie und die Ablehnung
gleichartiger Anschlüsse, der Altprojekt-Test aus #60 um eine tatsächliche neue
Verbindung zwischen einem Alt- und einem Neu-Block ergänzt — Codex hatte das in seinem
Review zu PR #62 als offene Präzisierung genannt). Per Revert-Probe bestätigt: drei der
vier Tests schlagen gegen den vorherigen Stand (Klick-Sequenz/natives Drag) korrekt fehl.
TypeScript-Typecheck, Vite-Produktionsbuild und Oxlint erfolgreich.

Kein manueller Browsertest — kein Browser-Tooling in dieser Session verfügbar.
