---
title: "Testat Betriebssicherheit: Fehlerbaum und Zuverlässigkeitsdiagramm"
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
- Alle Komponenten fallen unabhängig voneinander aus. Die Diagramme stammen aus der Software des Praktikums.
- Die Missionsdauer beträgt in allen Aufgaben $t = 1000\ \text{h}$.
- Für das SIL nach IEC 61508 (Anforderungsbetrieb mit niedriger Anforderungsrate) wird die Nichtverfügbarkeit $U$ des Systems als PFD verwendet.

## Antwortbogen

| Aufgabe | a) | b) | c) | d) | e) |
|---|:---:|:---:|:---:|:---:|:---:|
| 1 | | | | | – |
| 2 | | | | | – |
| 3 | | | | | – |
| 4 | | | | | – |
| 5 | | | | | |

\newpage

## Aufgabe 1: Fehlerbaum auswerten (4 Punkte)

Eine Kühlung fällt aus, wenn beide Pumpen ausfallen oder das Ventil ausfällt.

![Fehlerbaum der Kühlung](img/a1-fehlerbaum.png){width=65%}

Ausfallraten: Pumpe 1 und Pumpe 2 je $\lambda_P = 2 \cdot 10^{-4}\ \text{h}^{-1}$, Ventil $\lambda_V = 5 \cdot 10^{-5}\ \text{h}^{-1}$.

**a)** Wie groß ist die Ausfallwahrscheinlichkeit $F$ von Pumpe 1 nach $t = 1000\ \text{h}$?

- **(A)** $0{,}8187$
- **(B)** $0{,}2000$
- **(C)** $0{,}1813$
- **(D)** $0{,}0200$

**b)** Wie groß ist die Wahrscheinlichkeit am Ausgang des UND-Gatters „Beide Pumpen fallen aus“?

- **(A)** $0{,}0329$
- **(B)** $0{,}3625$
- **(C)** $0{,}3297$
- **(D)** $0{,}6703$

**c)** Wie groß ist die Wahrscheinlichkeit des TOP-Ereignisses „Kühlung fällt aus“?

- **(A)** $0{,}0016$
- **(B)** $0{,}0816$
- **(C)** $0{,}9200$
- **(D)** $0{,}0800$

**d)** Welches sind die Minimalschnitte des Fehlerbaums?

- **(A)** $\{\text{Pumpe 1}, \text{Pumpe 2}, \text{Ventil}\}$
- **(B)** $\{\text{Ventil}\}$, $\{\text{Pumpe 1}, \text{Pumpe 2}\}$
- **(C)** $\{\text{Pumpe 1}\}$, $\{\text{Pumpe 2}\}$, $\{\text{Ventil}\}$
- **(D)** $\{\text{Pumpe 1}, \text{Ventil}\}$, $\{\text{Pumpe 2}, \text{Ventil}\}$

\newpage

## Aufgabe 2: Zuverlässigkeitsdiagramm auswerten (4 Punkte)

![Zuverlässigkeitsdiagramm einer Steuerkette](img/a2-zuverlaessigkeitsdiagramm.png){width=90%}

Ausfallraten: Sensor $\lambda_S = 1 \cdot 10^{-4}\ \text{h}^{-1}$, Steuerung 1 und Steuerung 2 je $\lambda_{St} = 2 \cdot 10^{-4}\ \text{h}^{-1}$, Aktor $\lambda_A = 5 \cdot 10^{-5}\ \text{h}^{-1}$.

**a)** Wie groß ist die Zuverlässigkeit der Parallelschaltung aus Steuerung 1 und Steuerung 2 nach $t = 1000\ \text{h}$?

- **(A)** $0{,}0329$
- **(B)** $0{,}6703$
- **(C)** $0{,}8187$
- **(D)** $0{,}9671$

**b)** Wie groß ist die Systemzuverlässigkeit $R_S$ nach $t = 1000\ \text{h}$?

- **(A)** $0{,}5769$
- **(B)** $0{,}8324$
- **(C)** $0{,}1676$
- **(D)** $0{,}9048$

**c)** Welcher Fehlerbaum beschreibt dasselbe System? (TOP = „System fällt aus“)

- **(A)** UND(Sensor, ODER(Steuerung 1, Steuerung 2), Aktor)
- **(B)** ODER(Sensor, Steuerung 1, Steuerung 2, Aktor)
- **(C)** ODER(Sensor, UND(Steuerung 1, Steuerung 2), Aktor)
- **(D)** UND(ODER(Sensor, Aktor), Steuerung 1, Steuerung 2)

**d)** Welche **einzelne** Maßnahme erhöht die Systemzuverlässigkeit am stärksten?

- **(A)** Eine dritte Steuerung parallel zu Steuerung 1 und 2
- **(B)** Ein zweiter, gleicher Aktor parallel zum Aktor
- **(C)** Die Ausfallrate des Aktors halbieren
- **(D)** Ein zweiter, gleicher Sensor parallel zum Sensor

\newpage

## Aufgabe 3: Fehlerbaum und Zuverlässigkeitsdiagramm ineinander umwandeln (4 Punkte)

**a)** Gegeben ist der folgende Fehlerbaum. Welches Zuverlässigkeitsdiagramm beschreibt dasselbe System?

![Fehlerbaum zu Aufgabe 3a](img/a3-fehlerbaum.png){width=50%}

**(A)**

![](img/a3-option-a.png){width=50%}

**(B)**

![](img/a3-option-b.png){width=70%}

**(C)**

![](img/a3-option-c.png){width=50%}

**(D)**

![](img/a3-option-d.png){width=80%}

\newpage

**b)** Gegeben ist das folgende Zuverlässigkeitsdiagramm. Welcher Fehlerbaum beschreibt dasselbe System?

![Zuverlässigkeitsdiagramm zu Aufgabe 3b](img/a3-rbd-b.png){width=55%}

- **(A)** ODER(UND(P, Q), R)
- **(B)** ODER(P, Q, R)
- **(C)** UND(ODER(P, Q), R)
- **(D)** UND(P, Q, R)

**c)** Welche Zuordnung zwischen Fehlerbaum und Zuverlässigkeitsdiagramm ist richtig?

- **(A)** ODER-Gatter entspricht einer Serienschaltung, UND-Gatter einer Parallelschaltung.
- **(B)** ODER-Gatter entspricht einer Parallelschaltung, UND-Gatter einer Serienschaltung.
- **(C)** Beide Gatter entsprechen einer Serienschaltung, nur die Anzahl der Eingänge unterscheidet sich.
- **(D)** Das hängt davon ab, ob die Komponenten reparierbar sind.

**d)** Im folgenden Fehlerbaum kommt die Komponente X **zweimal** vor (dieselbe Komponente, nicht zwei gleiche). X, Y und Z haben jeweils die Ausfallwahrscheinlichkeit $F = 0{,}1$. Wie groß ist die Wahrscheinlichkeit des TOP-Ereignisses?

![Fehlerbaum mit mehrfach verwendeter Komponente X](img/a3-fehlerbaum-d.png){width=60%}

- **(A)** $0{,}0361$
- **(B)** $0{,}0100$
- **(C)** $0{,}1900$
- **(D)** $0{,}1090$

\newpage

## Aufgabe 4: Verfügbarkeit und SIL (4 Punkte)

Eine Abschaltung besteht aus zwei redundanten Sensoren und einem Ventil.

![Zuverlässigkeitsdiagramm der Abschaltung](img/a4-zuverlaessigkeitsdiagramm.png){width=65%}

Sensor 1 und Sensor 2: je $\lambda = 1 \cdot 10^{-3}\ \text{h}^{-1}$, $\mu = 0{,}05\ \text{h}^{-1}$. Ventil: $\lambda = 1 \cdot 10^{-4}\ \text{h}^{-1}$, $\mu = 0{,}05\ \text{h}^{-1}$.

**a)** Wie groß ist die Verfügbarkeit $A$ von Sensor 1?

- **(A)** $0{,}9804$
- **(B)** $0{,}9800$
- **(C)** $0{,}0196$
- **(D)** $0{,}9990$

**b)** Welches SIL erreicht ein **einzelner** Sensor?

- **(A)** keines
- **(B)** SIL 1
- **(C)** SIL 2
- **(D)** SIL 3

**c)** Wie groß ist die Nichtverfügbarkeit $U$ der Parallelschaltung aus Sensor 1 und Sensor 2, und welches SIL erreicht sie?

- **(A)** $U = 3{,}92 \cdot 10^{-2}$, SIL 1
- **(B)** $U = 3{,}84 \cdot 10^{-4}$, SIL 2
- **(C)** $U = 3{,}84 \cdot 10^{-4}$, SIL 3
- **(D)** $U = 1{,}96 \cdot 10^{-2}$, SIL 1

**d)** Wie groß ist die Nichtverfügbarkeit $U_S$ der **gesamten** Abschaltung, und welches SIL erreicht sie?

- **(A)** $U_S = 3{,}84 \cdot 10^{-4}$, SIL 3
- **(B)** $U_S = 2{,}38 \cdot 10^{-3}$, SIL 3
- **(C)** $U_S = 7{,}67 \cdot 10^{-7}$, SIL 4
- **(D)** $U_S = 2{,}38 \cdot 10^{-3}$, SIL 2

\newpage

## Aufgabe 5: Gesamtaufgabe (5 Punkte)

Eine Kühlanlage hat zwei Stränge mit je einer Pumpe und einem Ventil. Die Kühlung fällt aus, wenn beide Stränge ausfallen.

![Fehlerbaum der Kühlanlage](img/a5-fehlerbaum.png){width=75%}

Pumpen: je $\lambda_P = 2 \cdot 10^{-4}\ \text{h}^{-1}$. Ventile: je $\lambda_V = 1 \cdot 10^{-4}\ \text{h}^{-1}$. Alle Komponenten: $\mu = 0{,}02\ \text{h}^{-1}$.

**a)** Welches Zuverlässigkeitsdiagramm gehört zu diesem Fehlerbaum?

- **(A)** Anfang → Pumpe 1 → Ventil 1 → Pumpe 2 → Ventil 2 → Ende
- **(B)** Anfang → (Pumpe 1 parallel zu Ventil 1) → (Pumpe 2 parallel zu Ventil 2) → Ende
- **(C)** Zwei parallele Stränge zwischen Anfang und Ende: Pumpe 1 → Ventil 1 und Pumpe 2 → Ventil 2
- **(D)** Alle vier Komponenten parallel zwischen Anfang und Ende

**b)** Wie groß ist die Zuverlässigkeit **eines** Strangs nach $t = 1000\ \text{h}$?

- **(A)** $0{,}7408$
- **(B)** $0{,}2592$
- **(C)** $0{,}8187$
- **(D)** $0{,}9048$

**c)** Wie groß ist die Zuverlässigkeit der Kühlanlage nach $t = 1000\ \text{h}$?

- **(A)** $0{,}5488$
- **(B)** $0{,}0672$
- **(C)** $0{,}7408$
- **(D)** $0{,}9328$

**d)** Wie groß ist die Nichtverfügbarkeit $U$ **eines** Strangs?

- **(A)** $1{,}48 \cdot 10^{-2}$
- **(B)** $4{,}93 \cdot 10^{-5}$
- **(C)** $9{,}90 \cdot 10^{-3}$
- **(D)** $0{,}985$

**e)** Wie groß ist die Nichtverfügbarkeit $U_S$ der Kühlanlage, und welches SIL erreicht sie?

- **(A)** $U_S = 1{,}48 \cdot 10^{-2}$, SIL 1
- **(B)** $U_S = 2{,}20 \cdot 10^{-4}$, SIL 4
- **(C)** $U_S = 2{,}20 \cdot 10^{-4}$, SIL 3
- **(D)** $U_S = 2{,}97 \cdot 10^{-2}$, SIL 1
