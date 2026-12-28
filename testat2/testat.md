---
title: "Testat 2 Betriebssicherheit: FT, RBD, BDD, PFDavg und SIL"
subtitle: "Wintersemester 2026/27"
lang: de
geometry: margin=2cm
header-includes:
  - \renewcommand{\arraystretch}{1.5}
---

**Name:** ........................................................................................

**Matrikelnummer:** ..........................................................................

**Bearbeitungszeit:** 45 Minuten. **Hilfsmittel:** Taschenrechner, eigene Formelsammlung.

**Hinweise:**

- Jede Teilaufgabe hat genau **eine** richtige Antwort. Tragen Sie den Buchstaben in den Antwortbogen ein.
- Jede richtige Antwort gibt 1 Punkt, insgesamt 21 Punkte. Falsche oder fehlende Antworten geben 0 Punkte.
- Die Antworten sind gerundet. Wählen Sie den Wert, der Ihrem Ergebnis am nächsten liegt.
- Alle Komponenten fallen unabhängig voneinander aus. Die Diagramme stammen aus bzw. entsprechen der aktuellen Version der Praktikumssoftware.
- Es gelten die jeweils bei der Aufgabe angegebenen Missionsdauern $t$ und Prüfintervalle $\tau$ (mit $\lambda_{DU} = \lambda$, $q(t) = \min(1, \lambda t)$ und $\text{PFD}_{\text{avg}} = \frac{1}{\tau}\int_0^\tau q_{\text{sys}}(t)\,dt$).
- Das SIL wird über $\text{PFD}_{\text{avg}}$ nach IEC 61508 (Low-Demand) bestimmt.

## Antwortbogen

| Aufgabe | a) | b) | c) | d) | e) |
|---|:---:|:---:|:---:|:---:|:---:|
| 1 | | | | | – |
| 2 | | | | | |
| 3 | | | | | – |
| 4 | | | | | – |
| 5 | | | | | – |

\newpage

## Aufgabe 1: Fehlerbaum, MCS und PFDavg (4 Punkte)

Eine Überfüllsicherung eines Tanks versagt (TOP-Ereignis „Überfüllung“), wenn beide redundanten Sensoren ausfallen oder das Ventil versagt.

![Fehlerbaum der Überfüllsicherung](img/a1-fehlerbaum.png){width=70%}

Ausfallraten: Sensor 1 und Sensor 2 je $\lambda_S = 2 \cdot 10^{-5}\ \text{h}^{-1}$, Ventil $\lambda_V = 5 \cdot 10^{-6}\ \text{h}^{-1}$. Missionsdauer $t = 1000\ \text{h}$, Prüfintervall $\tau = 4380\ \text{h}$.

**a)** Wie groß sind die Ausfallwahrscheinlichkeit $F(t)$ und die momentane PFD $q(t)$ von Sensor 1 nach $t = 1000\ \text{h}$?

- **(A)** $F(1000) = 0{,}9802$, $q(1000) = 0{,}0200$
- **(B)** $F(1000) = 0{,}0200$, $q(1000) = 0{,}0198$
- **(C)** $F(1000) = 0{,}0198$, $q(1000) = 0{,}0200$
- **(D)** $F(1000) = 0{,}0198$, $q(1000) = 0{,}0020$

**b)** Wie groß ist die Wahrscheinlichkeit des TOP-Ereignisses „Überfüllung“ nach $t = 1000\ \text{h}$?

- **(A)** $0{,}9946$
- **(B)** $0{,}0054$
- **(C)** $0{,}0247$
- **(D)** $0{,}0004$

**c)** Welches sind die Minimalschnitte (MCS) des Fehlerbaums?

- **(A)** $\{\text{Sensor 1}\}$, $\{\text{Sensor 2}\}$, $\{\text{Ventil}\}$
- **(B)** $\{\text{Sensor 1}, \text{Sensor 2}, \text{Ventil}\}$
- **(C)** $\{\text{Sensor 1}, \text{Ventil}\}$, $\{\text{Sensor 2}, \text{Ventil}\}$
- **(D)** $\{\text{Ventil}\}$, $\{\text{Sensor 1}, \text{Sensor 2}\}$

**d)** Wie groß ist das $\text{PFD}_{\text{avg}}$ der redundanten Sensorgruppe (UND-Gatter, 1oo2) beim Prüfintervall $\tau = 4380\ \text{h}$?

- **(A)** $2{,}56 \cdot 10^{-3}$
- **(B)** $1{,}92 \cdot 10^{-3}$
- **(C)** $4{,}38 \cdot 10^{-2}$
- **(D)** $7{,}67 \cdot 10^{-3}$

\newpage

## Aufgabe 2: Binary Decision Diagram (BDD) und ROBDD (5 Punkte)

Gegeben ist das folgende geordnete BDD (OBDD). Terminal `0` steht für Erfolg (System funktioniert), Terminal `1` für Ausfall (System ausgefallen).

![Geordnetes BDD zu Aufgabe 2](img/a2-bdd.png){width=38%}

**a)** Welche logische Ausfallfunktion (TOP = System fällt aus) stellt das BDD dar?

- **(A)** $A \lor (B \land C)$
- **(B)** $(A \land B) \lor (A \land C) \lor (B \land C)$
- **(C)** $(A \lor B) \land C$
- **(D)** $A \land B \land C$

**b)** Das Diagramm wird in der Software zu einem **reduzierten geordneten BDD (ROBDD)** optimiert. Wie viele Entscheidungsknoten (Kreise) bleiben übrig, und warum?

- **(A)** $5$ Knoten, da alle Variablen im Pfad benötigt werden.
- **(B)** $3$ Knoten, da beide $B$-Knoten redundant sind.
- **(C)** $4$ Knoten, da die beiden isomorphen $C$-Teildiagramme zusammengeführt werden.
- **(D)** $3$ Knoten, da der Wurzelknoten $A$ entfernt wird.

**c)** Die Ausfallwahrscheinlichkeiten der Komponenten betragen $F_A = 0{,}10$, $F_B = 0{,}20$ und $F_C = 0{,}05$. Wie groß ist die System-Ausfallwahrscheinlichkeit $F_{\text{sys}}$?

- **(A)** $0{,}0330$
- **(B)** $0{,}9670$
- **(C)** $0{,}0350$
- **(D)** $0{,}0010$

**d)** Welche Minimalschnitte (MCS) ergeben sich aus den `1`-Pfaden des BDD (nach Streichen eventueller Obermengen)?

- **(A)** $\{A\}$, $\{B, C\}$
- **(B)** $\{A, B, C\}$
- **(C)** $\{A\}$, $\{B\}$, $\{C\}$
- **(D)** $\{A, B\}$, $\{A, C\}$, $\{B, C\}$

**e)** Warum lehnt die Software beim Reiterwechsel ein handgebautes BDD ab, wenn an einem Knoten die `0`- und `1`-Ausgänge so vertauscht werden, dass der Ausfall einer Komponente die System-Ausfallwahrscheinlichkeit *verringert*?

- **(A)** Weil im BDD maximal zwei verschiedene Komponenten zulässig sind.
- **(B)** Weil die Funktion dann nicht mehr monoton ist und nicht als Fehlerbaum ohne NICHT-Gatter bzw. als RBD darstellbar bleibt.
- **(C)** Weil die Variablenreihenfolge zwingend alphabetisch aufsteigend sein muss.
- **(D)** Weil Terminal `0` immer für Ausfall und Terminal `1` für Erfolg steht.

\newpage

## Aufgabe 3: Konvertierung zwischen FT, RBD und BDD (4 Punkte)

**a)** Gegeben ist der folgende Fehlerbaum. Welches BDD beschreibt dasselbe System?

![Fehlerbaum zu Aufgabe 3a](img/a3-fehlerbaum.png){width=38%}

\begin{center}
\begin{tabular}{cc}
\textbf{(A)} & \textbf{(B)} \\
\includegraphics[width=0.28\textwidth]{img/a3-option-a.png} &
\includegraphics[width=0.28\textwidth]{img/a3-option-b.png} \\[0.6em]
\textbf{(C)} & \textbf{(D)} \\
\includegraphics[width=0.28\textwidth]{img/a3-option-c.png} &
\includegraphics[width=0.28\textwidth]{img/a3-option-d.png} \\
\end{tabular}
\end{center}

\newpage

**b)** Gegeben ist das folgende BDD. Welches Zuverlässigkeitsdiagramm (RBD) beschreibt dasselbe System?

![BDD zu Aufgabe 3b](img/a3-bdd-b.png){width=40%}

- **(A)** $\text{Anfang} \to (P \to Q) \parallel R \to \text{Ende}$
- **(B)** $\text{Anfang} \to P \parallel Q \parallel R \to \text{Ende}$
- **(C)** $\text{Anfang} \to P \to (Q \parallel R) \to \text{Ende}$
- **(D)** $\text{Anfang} \to P \to Q \to R \to \text{Ende}$

**c)** Gegeben ist das folgende Zuverlässigkeitsdiagramm. Welcher Fehlerbaum beschreibt dasselbe System?

![RBD zu Aufgabe 3c](img/a3-rbd-c.png){width=75%}

- **(A)** $\text{UND}(P, \text{ODER}(Q, R))$
- **(B)** $\text{ODER}(P, \text{UND}(Q, R))$
- **(C)** $\text{UND}(P, Q, R)$
- **(D)** $\text{ODER}(P, Q, R)$

**d)** Im Fehlerbaum bleibt eine Verbindung offen. Anschließend klicken Sie oben auf den Reiter „Zuverlässigkeitsdiagramm“. Wie reagiert die aktuelle Praktikumssoftware?

- **(A)** Sie wechselt zum Zuverlässigkeitsdiagramm und löscht die offene Komponente automatisch.
- **(B)** Sie wechselt zum Zuverlässigkeitsdiagramm und zeigt dort ein leeres Diagramm an.
- **(C)** Sie berechnet die Wahrscheinlichkeit trotzdem mit dem Wert $0$ für die offene Verbindung.
- **(D)** Sie blockiert den Reiterwechsel und zeigt eine Fehlermeldung, solange der Fehlerbaum unvollständig ist.

\newpage

## Aufgabe 4: Verfügbarkeit, PFDavg und SIL (4 Punkte)

Eine Gaswarnanlage besteht aus zwei redundanten Gaswarnern und einer nachgeschalteten Steuerung K.

![Zuverlässigkeitsdiagramm der Gaswarnanlage](img/a4-rbd.png){width=75%}

Gaswarner 1 und 2: je $\lambda_G = 1 \cdot 10^{-5}\ \text{h}^{-1}$, $\mu_G = 0{,}01\ \text{h}^{-1}$. Steuerung K: $\lambda_K = 2 \cdot 10^{-7}\ \text{h}^{-1}$, $\mu_K = 0{,}005\ \text{h}^{-1}$. Prüfintervall $\tau = 4380\ \text{h}$.

**a)** Wie groß ist die stationäre Verfügbarkeit $A$ von Gaswarner 1?

- **(A)** $0{,}000999$
- **(B)** $0{,}999000$
- **(C)** $0{,}999001$
- **(D)** $0{,}990099$

**b)** Wie groß ist die stationäre Nichtverfügbarkeit $U_S$ der gesamten Gaswarnanlage?

- **(A)** $4{,}10 \cdot 10^{-5}$
- **(B)** $9{,}98 \cdot 10^{-7}$
- **(C)** $2{,}04 \cdot 10^{-3}$
- **(D)** $0{,}999959$

**c)** Wie groß ist das System-$\text{PFD}_{\text{avg}}$ beim Prüfintervall $\tau = 4380\ \text{h}$ (über $q_{\text{sys}}(t)$ am BDD berechnet)?

- **(A)** $9{,}17 \cdot 10^{-4}$
- **(B)** $4{,}10 \cdot 10^{-5}$
- **(C)** $2{,}35 \cdot 10^{-3}$
- **(D)** $1{,}08 \cdot 10^{-3}$

**d)** Welches SIL nach IEC 61508 (Low-Demand) erreicht die Gaswarnanlage auf Basis dieses $\text{PFD}_{\text{avg}}$?

- **(A)** SIL 1
- **(B)** SIL 2
- **(C)** SIL 3
- **(D)** SIL 4

\newpage

## Aufgabe 5: Gesamtaufgabe mit gemeinsamer Komponente (4 Punkte)

Im folgenden Fehlerbaum einer Abschaltung kommt das **Relais K zweimal** vor (dieselbe Komponenten-ID, nicht zwei unabhängige Relais).

![Fehlerbaum mit gemeinsamer Komponente Relais K](img/a5-fehlerbaum.png){width=80%}

Ausfallraten: Relais K $\lambda_K = 5 \cdot 10^{-7}\ \text{h}^{-1}$, Komponente A und B je $\lambda_A = \lambda_B = 2 \cdot 10^{-5}\ \text{h}^{-1}$. Missionsdauer $t = 5000\ \text{h}$, Prüfintervall $\tau = 4380\ \text{h}$.

**a)** Welches Zuverlässigkeitsdiagramm gehört zu diesem Fehlerbaum (unter Beachtung, dass Relais K dieselbe Komponente ist)?

- **(A)** Zwei parallele Stränge mit zwei unabhängigen Kopien: $(\text{Relais K} \to A) \parallel (\text{Relais K} \to B)$
- **(B)** $\text{Anfang} \to \text{Relais K} \parallel A \parallel B \to \text{Ende}$
- **(C)** $\text{Anfang} \to \text{Relais K} \to (A \parallel B) \to \text{Ende}$
- **(D)** $\text{Anfang} \to \text{Relais K} \to A \to B \to \text{Ende}$

**b)** Welches sind die Minimalschnitte (MCS) des Fehlerbaums?

- **(A)** $\{\text{Relais K}\}$, $\{A, B\}$
- **(B)** $\{\text{Relais K}, A\}$, $\{\text{Relais K}, B\}$
- **(C)** $\{A, B\}$
- **(D)** $\{\text{Relais K}\}$, $\{A\}$, $\{B\}$

**c)** Wie groß ist die Systemzuverlässigkeit $R_S$ nach $t = 5000\ \text{h}$?

- **(A)** $0{,}0115$
- **(B)** $0{,}9813$
- **(C)** $0{,}8249$
- **(D)** $0{,}9885$

**d)** Wie groß ist das System-$\text{PFD}_{\text{avg}}$ ($\tau = 4380\ \text{h}$), und welches SIL erreicht die Abschaltung?

- **(A)** $\text{PFD}_{\text{avg}} = 2{,}56 \cdot 10^{-3}$, SIL 2
- **(B)** $\text{PFD}_{\text{avg}} = 3{,}01 \cdot 10^{-3}$, SIL 2
- **(C)** $\text{PFD}_{\text{avg}} = 3{,}65 \cdot 10^{-3}$, SIL 2
- **(D)** $\text{PFD}_{\text{avg}} = 4{,}92 \cdot 10^{-4}$, SIL 3
