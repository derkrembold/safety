# Konzept

Es soll eine Software für Safety Engineering geschrieben werden.
Tabs bzw. Reiter sollen die Software aufteilen in: Fehlerbaumanalyse, Zuverlässigkeitsdiagramm und Binary Decision Diagram (BDD). Später sollen weitere Reiter hinzukommen, wie Markov, Markov Decision Process etc.
Rechts sollen immer die Komponenten dargestellt werden, die man per Drag-and-Drop in das mittlere Fenster ziehen kann.
Die Komponenten haben Stubs, und an den Stubs kann man Verbindungen anbringen. Die Verbindungen sollen mit der Maus gezogen werden. Durch einen Button soll das Programm den Graphen schön machen. Schön machen bedeutet, dass beim Fehlerbaum der TOP-Knoten oben ist und der Rest (die Eingänge) unten angefügt wird. Beim Zuverlässigkeitsdiagramm ist der Anfang immer links und das Ende rechts — das Diagramm baut sich also von links nach rechts auf, im Gegensatz zum Fehlerbaum. Beim BDD ist der erste Knoten oben, die weiteren Knoten jeweils eine Ebene darunter, bis unten die BDD-Stubs kommen.

Der Benutzer kann ein neues Projekt aufmachen und dann über den Reiter wählen, ob er einen Fehlerbaum, ein Zuverlässigkeitsdiagramm oder ein Binary Decision Diagram aufbauen möchte.

Alle drei Reiter beschreiben dasselbe System, nur in unterschiedlicher Darstellung, und haben dieselbe Funktion: Egal in welchem Reiter man das Modell aufbaut, werden die beiden anderen Darstellungen automatisch daraus abgeleitet und im jeweiligen Reiter angezeigt. Damit das BDD immer als Fehlerbaum und Zuverlässigkeitsdiagramm darstellbar bleibt, ist der BDD-Editor auf monotone Funktionen beschränkt (keine Negation/NOT) — das deckt sich mit den ursprünglichen Aufgabenblättern, die NOT-Gatter ohnehin ausgeschlossen hatten.

Für die Synchronisierung zwischen den Reitern gilt: **Der aktive Reiter ist immer die Quelle.** Es gibt keinen eigenen Button dafür. Man bearbeitet das System in dem Reiter, in dem man sich gerade befindet, und die beiden anderen Reiter werden daraus abgeleitet. Wechselt man den Reiter, wird der neue Reiter zur Quelle.

- **Nur inhaltliche Änderungen werden übernommen.** Das sind Hinzufügen, Verbinden, Trennen und Löschen von Elementen. Reines Verschieben oder Anordnen ändert die anderen Reiter nicht, deren Anordnung bleibt erhalten. Ein Reiterwechsel ohne inhaltliche Änderung lässt alle Reiter unverändert.
- **Übernommen wird beim Verlassen des Reiters.** Hat sich seit dem Betreten inhaltlich etwas geändert, werden die anderen Reiter beim Verlassen aus dem dann gültigen Stand abgeleitet. Vorübergehend ungültige Zwischenstände während der Bearbeitung (z. B. ein Block vor dem Verbinden) spielen deshalb keine Rolle. Da man die anderen Reiter während der Bearbeitung nicht sieht, wirkt das für den Benutzer wie eine sofortige Übernahme.
- **Ein Reiter lässt sich nur in einem gültigen Zustand verlassen.** Gültig heißt: vollständig (keine offene Transition fehlt), keine Zyklen, eindeutiger TOP- bzw. Start-/Endpunkt, beim BDD genau zwei beschriftete Terminalausgänge, einheitliche Variablenreihenfolge und geprüfte Monotonie (das Fehlen von NOT-Gattern allein garantiert noch keine Monotonie). Ist das Diagramm im aktiven Reiter unvollständig oder ungültig, wird der Wechsel verhindert, und eine Meldung nennt konkret, was fehlt (z. B. „ODER 1 hat keinen Eingang“).
- **Ein leeres Diagramm ist kein Hindernis.** Der Wechsel ist möglich. Die anderen Reiter werden nur dann ebenfalls geleert, wenn das Diagramm durch Löschen im aktiven Reiter leer geworden ist. Ein Reiter, der nur leer ist, weil dort nie etwas gebaut wurde, leert die anderen nicht.
- **Import und bloßes Wechseln ändern nichts.** Nach dem Öffnen einer Projektdatei bleiben alle Diagramme so, wie sie gespeichert wurden, auch wenn sie nicht zueinander passen (z. B. ältere Dateien mit unabhängig gebauten Diagrammen). Erst eine inhaltliche Änderung löst eine Ableitung aus.
- **Rückfrage vor dem Überschreiben eines unabhängig erstellten Diagramms.** Würde die Ableitung ein nicht leeres Diagramm überschreiben, das nicht aus dem aktuellen Stand der Quelle abgeleitet wurde, fragt die App vorher nach (z. B. „Das Zuverlässigkeitsdiagramm wurde unabhängig erstellt und wird überschrieben. Fortfahren?“). Lehnt der Benutzer ab, bleibt er im aktiven Reiter. Danach sind die Diagramme verbunden, und weitere Ableitungen laufen ohne Rückfrage.
- Weil man einen Reiter nur gültig verlassen kann, sind die anderen Reiter beim Betreten immer auf dem aktuellen Stand. Eine Markierung „veraltet“ für abgeleitete Diagramme gibt es deshalb nicht.
- Speichern bzw. Exportieren des Projekts bleibt auch mit einem unvollständigen Diagramm möglich, damit keine Arbeit verloren geht.

Die Umwandlung erhält die logische Funktion und die Komponentenidentitäten, nicht aber das ursprüngliche Layout: Die händische Anordnung aus der Quelldarstellung lässt sich nicht eindeutig in eine andere Darstellung übertragen, jede Darstellung bekommt beim Ableiten ihr eigenes (automatisches) Layout.

# Ziel
Es soll ein intuitives und modernes Design sein, so ähnlich wie mein Linux (Omarchy). Da wird viel mit Keybindings gearbeitet. Die Keybindings sollen aber sehr einfach abrufbar sein.

## Plattform
Die Software soll als Web-App im Browser laufen. Projekte werden lokal als Datei exportiert/importiert; ein Server-Backend ist nicht vorgesehen.

Tech-Stack (entschieden in Issue #1): React + TypeScript + Vite. Projekte werden als JSON-Datei exportiert/importiert (Schema-Version im Feld `version`, siehe `src/project/types.ts`).

## Design

Stilreferenz (entschieden in Issue #20): **Tokyo Night**, das aktuell aktive Omarchy-Theme auf Derks Rechner. Gewählt statt der ursprünglich genannten Website https://plugins.omarchy.org/ (das ist nur ein Plugin-Marktplatz ohne Farbwerte) — Tokyo Night ist eine feste, lokale Referenz aus dem Omarchy-Paket (`/usr/share/omarchy/themes/tokyo-night/colors.toml`), keine sich ändernde Website.

- **Font:** JetBrainsMono Nerd Font (monospace).
- **Farben:**
  - Hintergrund: `#1a1b26` (Basis), `#24283b` (heller, z. B. Panels), `#0e0e14` (dunkler)
  - Vordergrund/Text: `#a9b1d6` (Standard), `#c0caf5` (hell/hervorgehoben)
  - Akzent: `#7aa2f7` (Blau)
  - Statusfarben: Rot `#f7768e`, Gelb `#e0af68`, Grün `#9ece6a`, Magenta `#ad8ee6`
  - Selektion: `#292e42`, Muted/Rahmen: `#414868`
- **Stil:** dunkel, dichte Infopanels mit dünnen farbigen Rahmen, abgerundete Ecken, kompakte Abstände, Status/Bedeutung nicht nur über Farbe sondern auch über Form/Text (Barrierefreiheit laut Issue #20).
- Gilt zunächst für den Fehlerbaum-Reiter (Phase 1); Zuverlässigkeitsdiagramm (#3) und BDD (#4) übernehmen dieselbe Gestaltungsgrundlage bei ihrer Umsetzung.

### UI-Entwurf (mit Derk abgestimmt)

- **Kopfbereich zweizeilig:** obere schmale Zeile = Datei-Ebene (App-Name links, "Projekt exportieren"/"Projekt importieren" klein und rechtsbündig); untere Zeile = die drei Reiter als Hauptnavigation über die volle Breite.
- **Bedienelement-Hierarchie:** Reiter sind groß und prominent (Hauptnavigation). Nebenaktionen (Projekt-Export/-Import, Debug-Log exportieren) teilen sich einen einheitlichen, zurückhaltenden Button-Stil (kleine Schrift, dezente Randfarbe, gedämpfte Textfarbe) — eine zentrale CSS-Regel für beide, keine zwei verschiedenen Stile für dieselbe Bedeutungsebene.
- **Aktiver Reiter:** kräftiges Orange `#eb927b` (ebenfalls aus der Tokyo-Night-Palette) statt des normalen Akzent-Blaus, zusätzlich ein kleiner Unterstrich — damit der aktive Reiter sich deutlich abhebt.
- **Debug-Leiste:** bleibt standardmäßig eingeklappt (nur die Checkbox "Debug-Modus" sichtbar), die übrigen Bedienelemente (Projektstand-Option, Export-Button, Statusmeldung) klappen erst auf, wenn "Debug-Modus" aktiviert wird — stört so im Alltag nicht.
- Tastaturfokus ist sichtbar (`:focus-visible`-Kontur in Akzentfarbe), unabhängig vom Hover-/Auswahlzustand.
- **Befehlspalette und Tastenkürzel-Übersicht:** Strg/Cmd+K öffnet eine durchsuchbare Befehlsliste (Reiterwechsel, Projekt exportieren/importieren, Debug-Modus umschalten); `?` öffnet eine Übersicht aller Tastenkürzel, gruppiert nach Kontext. Beide zusätzlich über sichtbare Buttons ("Befehle"/"Tastenkürzel") in der Toolbar erreichbar, falls ein Browser die Tastenkombination selbst belegt.

## Datenmodell

Das gemeinsame Datenmodell (entschieden in Issue #5) liegt in `src/core` und ist frei von Framework-Abhängigkeiten; `src/project/types.ts` ist der Einstiegspunkt für die UI.

- **Identität vs. Vorkommen:** Eine `ComponentId` ist die projektweite Identität einer Komponente, eine `NodeId` ein einzelnes Vorkommen in einem Diagramm. Mehrere Knoten dürfen dieselbe `ComponentId` referenzieren; Umbenennen ändert die Identität nicht.
- **Raten nur in der Registry:** Ausfall- und Reparaturrate stehen ausschließlich in der Komponenten-Registry, niemals am Knoten. Eine Ratenänderung wirkt damit automatisch auf alle Vorkommen in allen Reitern.
- **Vorzeichen-Konvention:** Eine Variable ist `true`, wenn die Komponente *ausgefallen* ist; ein logischer Ausdruck ist `true`, wenn das *System ausgefallen* ist (TOP-Ereignis eingetreten). Fehlerbaum und BDD (Terminal 1 = fail) bilden direkt ab, das Zuverlässigkeitsdiagramm dualisiert: Serienstruktur → ODER der Ausfälle, Parallelstruktur → UND der Ausfälle.
- **Logik-Zwischenrepräsentation:** Die darstellungsunabhängige Logik ist ein DAG aus `var`/`and`/`or` mit Hash-Consing — eine mehrfach verwendete Komponente ist ein geteilter Knoten, kein Duplikat. Es gibt keinen `not`-Konstruktor, Ausdrücke sind dadurch konstruktionsbedingt monoton. Der in diesem Dokument geforderte Monotonie-Check wird erst beim handgebauten BDD nötig, weil man dort durch Vertauschen der Terminalausgänge einen Zweig negieren kann, ganz ohne NOT-Gatter.
- **Missionsdauer und Prüfintervall** sind Projektparameter (`parameters`), nicht Eigenschaften einzelner Komponenten.

## Priorisierung

Die Reiter werden nacheinander umgesetzt, nicht parallel. Reihenfolge (zeitlich gemeint, nicht fachlich wichtiger):

1. Fehlerbaum
2. Zuverlässigkeitsdiagramm
3. BDD

Die Implementierung startet mit dem Fehlerbaum. Entsprechend sind die GitHub-Issues/Milestones in Phasen eingeteilt ("Phase 1: Fehlerbaum", "Phase 2: Zuverlässigkeitsdiagramm", "Phase 3: BDD").

Ausnahme: Die interne BDD-Berechnungslogik (siehe "Systemwahrscheinlichkeiten allgemein") wird bereits in Phase 1 benötigt, da Zuverlässigkeit, Verfügbarkeit und PFDavg des Fehlerbaums über das BDD berechnet werden. Nur der grafische BDD-Reiter (Editor, Drag-and-Drop, Darstellung) kann bis Phase 3 warten.

### Dringlichkeits-Einstufung (P1–P3)

Zusätzlich zur Phasen-Reihenfolge oben vergibt Codex bei Gesamtreviews des `master`-Stands eine Dringlichkeits-Einstufung pro Issue, erkennbar am Titel-Präfix (z. B. `[P1]`):

- **P1 – Hoch:** kritische, blockierende Befunde — z. B. Datenverlust oder fehlende Integration zwischen bereits gemergten Teilen. Wird vor allem anderen bearbeitet, auch vor neuen Features aus späteren Phasen.
- **P2 – Normal:** reguläre Bugs und reguläre Feature-Arbeit.
- **P3 – Niedrig:** optionale Verbesserungen.

Diese Einstufung ist unabhängig von der Phasen-Zuordnung und kann auch bereits abgeschlossene Phasen betreffen, wenn ein Review dort Lücken findet. Beispiel: #15 (P1) deckte auf, dass der Fehlerbaum-Editor trotz abgeschlossener Issues #2 und #5 nie an das gemeinsame Projektmodell angebunden wurde — Editor-Änderungen landeten nicht im Datei-Export/-Import. Ein P1-Befund aus Phase 1 geht entsprechend vor, bevor an P2-Arbeit aus Phase 2/3 weitergearbeitet wird.

## Debugging

Die App soll fortlaufend Logs erzeugen, um Fehler leichter nachvollziehbar zu machen — allerdings auf Domänen-Ebene statt als rohe Input-Events: Geloggt wird z. B., wenn ein Verknüpfungselement verbunden, eine Berechnung ausgelöst oder eine Umwandlung zwischen den Reitern durchgeführt wird — nicht jeder einzelne Mausklick mit Koordinaten oder Tastendruck. Das ist beim Debuggen aussagekräftiger und erzeugt deutlich weniger Datenvolumen.

- Logging läuft über einen umschaltbaren Debug-Modus (an/aus).
- Die Logs liegen in einem Ringpuffer mit fester Obergrenze (z. B. 5 MB); die ältesten Einträge werden überschrieben, damit der Speicher nicht unbegrenzt wächst.
- Fehler (Exceptions, fehlgeschlagene Berechnungen) werden immer erfasst, auch bei ausgeschaltetem Debug-Modus, im begrenzten Puffer — sonst fehlen gerade bei unerwarteten Fehlern die Informationen.
- Der Export enthält: App-Version bzw. Commit-ID, Browser-Version, Zeitstempel, Aktion, betroffene Komponenten-IDs, Fehlermeldung mit Stacktrace; optional den zugehörigen Projektstand, da Logs allein keine Reproduzierbarkeit garantieren.
- Ein automatisches Wiederabspielen aller Aktionen ist fürs Erste nicht vorgesehen.

## Berechnungsgrundlagen
- Komponentenausfälle werden als unabhängig angenommen — das gilt zwischen verschiedenen Komponenten. Taucht dieselbe Komponente mehrfach auf (im selben Diagramm oder über mehrere Reiter hinweg), ist sie dieselbe Variable/Identität, nicht mehrere unabhängige Kopien.
- Es wird von konstanten Ausfall- und Reparaturraten ausgegangen (Exponentialverteilung).
- Es gibt eine gemeinsame Missionsdauer *t* für das gesamte Diagramm/Projekt, in Stunden.
- Die Verfügbarkeit wird als stationäre Verfügbarkeit berechnet: A = μ/(λ+μ) bzw. MTTF/(MTTF+MTTR).
- Das SIL wird über die PFDavg-Tabelle aus der IEC 61508 bestimmt, nur für die Betriebsart Low-Demand.

### Systemwahrscheinlichkeiten allgemein

Einfache UND-/ODER-Produktformeln (UND: Produkt, ODER: Komplement des Produkts der Gegenwahrscheinlichkeiten) gelten nur zwischen unabhängigen Teilereignissen. Da dieselbe Komponente laut Komponentenidentität mehrfach im selben Diagramm vorkommen kann, sind die zugehörigen Teilbäume dann nicht mehr unabhängig. Systemwahrscheinlichkeiten (Zuverlässigkeit, Verfügbarkeit, PFDavg) werden daher über das BDD berechnet, da sich dort gemeinsame Komponentenidentitäten durch geteilte Knoten korrekt abbilden lassen; einfache UND-/ODER-Produktformeln kommen nur dort zum Einsatz, wo die kombinierten Teilereignisse tatsächlich unabhängig sind (keine gemeinsam genutzte Komponente in den beteiligten Zweigen).

### System-PFDavg-Berechnung

- Es wird dieselbe eingegebene Ausfallrate λ sowohl für Zuverlässigkeit/Verfügbarkeit als auch als gefährliche unentdeckte Ausfallrate λ_DU für PFDavg verwendet (vereinfachende Modellannahme, keine Trennung nach Ausfallarten).
- Das Prüfintervall τ ist ein einzelner, projektweiter Wert (wie die Missionsdauer *t*), unter der Annahme synchroner, perfekter Prüfungen aller Komponenten.
- PFDavg wird nicht durch Verknüpfen der gemittelten Komponenten-PFDavg-Werte (λ·τ/2) berechnet — das unterschätzt den Wert bei redundanten Strukturen (z. B. ergibt das bei 1oo2 fälschlich τ²/4 statt τ²/3). Stattdessen gilt:
  1. Für jede Komponente wird die momentane Ausfallwahrscheinlichkeit q(t) = λ_DU·t gebildet (t läuft dabei über ein Prüfintervall, 0 ≤ t ≤ τ). q(t) ist eine lineare Näherung, gültig für kleine λ_DU·τ; das Ergebnis wird auf [0,1] begrenzt.
  2. Die momentanen q(t)-Werte werden über das BDD kombiniert (siehe "Systemwahrscheinlichkeiten allgemein" — gemeinsame Komponentenidentitäten beachten, nicht pauschal über Produkte), sodass sich eine momentane System-Ausfallwahrscheinlichkeit q_system(t) ergibt.
  3. Der Mittelungszeitraum ist ein Prüfintervall τ. PFDavg_system = (1/τ) · ∫₀^τ q_system(t) dt.
  - Beispiel 1oo2 (zwei identische, unabhängige Komponenten, Systemausfall nur bei gemeinsamem Ausfall): q_system(t) = (λ_DU·t)², PFDavg_system = λ_DU²·τ²/3.

## Github
Das gesamte Projekt soll öffentlich auf GitHub bei github.com/derkrembold im Repo safety liegen.
Es sollen auch Studenten Zugriff bekommen, aber der Pull Request soll von mir gereviewt werden. Wichtig: Es sind also viele User, die an diesem Projekt mitwirken.

### Spielregeln

Als Ticketsystem reicht GitHub Issues zusammen mit einem GitHub-Projects-Board (Kanban: To do / In Progress / Review / Done) — kein externes Tool nötig.

- **Todo:** Issue angelegt, noch niemand zugewiesen bzw. noch nicht begonnen.
- **In Progress:** Ein Branch ist angelegt, es wird aktiv daran gearbeitet, noch kein PR.
- **Review:** PR ist offen. Codex kommentiert automatisch; offene Punkte werden vom Studenten oder vom Dozenten gelöst.
- **Done:** PR ist gemerged, Issue ist geschlossen.

- Für jede Aufgabe/jedes Feature wird zuerst ein Issue angelegt, bevor jemand mit dem Code anfängt.
- Pro Issue gibt es einen eigenen Branch (z. B. `issue-<nr>-kurzbeschreibung`). Niemand arbeitet direkt auf `main`.
- Pro Issue gibt es einen eigenen Pull Request, möglichst klein und auf das Issue fokussiert.
- Der Pull Request referenziert das Issue (z. B. `Closes #12`) und wird erst nach Review durch mich gemerged.
- Commit-Messages kurz und im Imperativ, bei Bezug auf ein Issue mit Issue-Nummer.
- Jedes Issue/PR ist eindeutig einem Studenten zugeordnet, zur Nachvollziehbarkeit und Bewertung (ähnlich der Namenskonvention aus den Praktikumsaufgaben).
- Wer ein Issue bearbeitet, bringt die Testsuite auf den neuesten Stand: neue oder geänderte Funktionalität bekommt passende Tests, bestehende Tests müssen weiterhin grün sein. Ein PR ohne passende Tests wird nicht gemerged.
- Jeder PR gibt an, mit welchem Agenten der Code entstanden ist (z. B. Claude, Codex, Antigravity, oder "ohne Agent"), z. B. in der PR-Beschreibung. Diese Angabe ist Voraussetzung für die Cross-Review-Regel unten.

### Review-Prozess

Drei getrennte Rollen:

- **Codex (automatischer Review):** Sobald zu einem Issue ein Pull Request offen ist, schaut sich Codex den PR an und schreibt Kommentare dazu. Codex verändert dabei keinen Code, sondern kommentiert nur.
- **Student bzw. ich (inhaltliche Freigabe):** Die von Codex aufgeworfenen Punkte müssen vom jeweiligen Studenten oder von mir gelöst werden. Die endgültige Merge-Freigabe liegt bei mir.
- **Claude (Merge-Mechanik):** Auf Zuruf an Claude kann der Review-Schritt übersprungen und der Merge-Prozess direkt angestoßen werden — das führt dann Claude aus.

#### Cross-Review-Regel (anderer Agent soll reviewen als der, der den Code erstellt hat)

Reviews werden nie automatisch von mir selbst ausgelöst, sondern immer von Derk angestoßen (z. B. "guck mal was Codex sagt", "kannst du den PR reviewen"). Bevor ein inhaltlicher Review beginnt, prüft der angestoßene Agent die im PR angegebene Herkunft des Codes:

- Stammt der Code laut PR-Angabe von einem anderen Agenten als dem Reviewer (z. B. Code von Codex, Review durch Claude), läuft der Review normal.
- Stammt der Code vom selben Agenten wie der Reviewer (z. B. Code von Claude, Review soll durch Claude erfolgen), weist der Reviewer explizit darauf hin und empfiehlt, stattdessen einen anderen Agenten reviewen zu lassen — er reviewt nicht kommentarlos selbst.
- Derk entscheidet im Einzelfall, ob trotzdem derselbe Agent reviewen soll. Auf ausdrücklichen Wunsch ("trotzdem du") reviewt der angestoßene Agent wie gewohnt.

Grund: Ein Agent prüft eigene Annahmen seltener kritisch als ein anderer Agent/Modell. Codex' automatische PR-Kommentare sind von dieser Regel nicht betroffen, solange niemand mich (Claude) gezielt zum inhaltlichen Review eines von mir selbst erstellten PRs auffordert.

#### Suggestion-Blocks bei Review-Funden

Wo ein Fund lokal und mechanisch behebbar ist (z. B. eine einzelne Stelle, kleine Änderung), liefert der Reviewer (Mensch oder Agent) einen GitHub-Suggestion-Block mit, der sich direkt per Klick übernehmen lässt. Bei größeren bzw. architektonischen Funden, die sich nicht auf eine lokale Stelle begrenzen lassen (z. B. #15), reicht eine textuelle Beschreibung.

Ausnahme: Bei Pull Requests von menschlichen Studierenden ist ein fertiger Suggestion-Block optional, kein Muss — die Lösung selbst zu finden hat didaktischen Wert. Bei Agent-erstelltem Code (Codex, Claude, Antigravity, …) spricht nichts gegen sofort übernehmbare Vorschläge.


