---
title: "Test in Operational Safety: Fault Tree and Reliability Block Diagram"
subtitle: "Winter Semester 2026/27"
lang: en
geometry: margin=2cm
header-includes:
  - \renewcommand{\arraystretch}{1.5}
---

**Name:** ........................................................................................

**Student ID:** ..................................................................................

**Time allowed:** 45 minutes. **Permitted aids:** calculator, your own formula sheet.

**Notes:**

- Each part has exactly **one** correct answer. Enter its letter on the answer sheet.
- Each correct answer scores 1 point, 21 points in total. Wrong or missing answers score 0 points.
- The answers are rounded. Choose the value closest to your result.
- All components fail independently of each other. The diagrams were taken from the software developed in the lab course.
- The mission time in all tasks is $t = 1000\ \text{h}$.
- For the SIL according to IEC 61508 (low demand mode), the unavailability $U$ of the system is used as the PFD.

## Answer Sheet

| Task | a) | b) | c) | d) | e) |
|---|:---:|:---:|:---:|:---:|:---:|
| 1 | | | | | – |
| 2 | | | | | – |
| 3 | | | | | – |
| 4 | | | | | – |
| 5 | | | | | |

\newpage

## Task 1: Evaluating a Fault Tree (4 points)

A cooling system fails if both pumps fail or the valve fails.

![Fault tree of the cooling system](img/a1-fehlerbaum.png){width=65%}

Failure rates: Pump 1 and Pump 2 each $\lambda_P = 2 \cdot 10^{-4}\ \text{h}^{-1}$, Valve $\lambda_V = 5 \cdot 10^{-5}\ \text{h}^{-1}$.

**a)** What is the failure probability $F$ of Pump 1 after $t = 1000\ \text{h}$?

- **(A)** $0.8187$
- **(B)** $0.2000$
- **(C)** $0.1813$
- **(D)** $0.0200$

**b)** What is the probability at the output of the AND gate "Both pumps fail"?

- **(A)** $0.0329$
- **(B)** $0.3625$
- **(C)** $0.3297$
- **(D)** $0.6703$

**c)** What is the probability of the top event "Cooling fails"?

- **(A)** $0.0016$
- **(B)** $0.0816$
- **(C)** $0.9200$
- **(D)** $0.0800$

**d)** What are the minimal cut sets of the fault tree?

- **(A)** $\{\text{Pump 1}, \text{Pump 2}, \text{Valve}\}$
- **(B)** $\{\text{Valve}\}$, $\{\text{Pump 1}, \text{Pump 2}\}$
- **(C)** $\{\text{Pump 1}\}$, $\{\text{Pump 2}\}$, $\{\text{Valve}\}$
- **(D)** $\{\text{Pump 1}, \text{Valve}\}$, $\{\text{Pump 2}, \text{Valve}\}$

\newpage

## Task 2: Evaluating a Reliability Block Diagram (4 points)

![Reliability block diagram of a control chain](img/a2-zuverlaessigkeitsdiagramm.png){width=90%}

Failure rates: Sensor $\lambda_S = 1 \cdot 10^{-4}\ \text{h}^{-1}$, Controller 1 and Controller 2 each $\lambda_C = 2 \cdot 10^{-4}\ \text{h}^{-1}$, Actuator $\lambda_A = 5 \cdot 10^{-5}\ \text{h}^{-1}$.

**a)** What is the reliability of the parallel arrangement of Controller 1 and Controller 2 after $t = 1000\ \text{h}$?

- **(A)** $0.0329$
- **(B)** $0.6703$
- **(C)** $0.8187$
- **(D)** $0.9671$

**b)** What is the system reliability $R_S$ after $t = 1000\ \text{h}$?

- **(A)** $0.5769$
- **(B)** $0.8324$
- **(C)** $0.1676$
- **(D)** $0.9048$

**c)** Which fault tree describes the same system? (TOP = "System fails")

- **(A)** AND(Sensor, OR(Controller 1, Controller 2), Actuator)
- **(B)** OR(Sensor, Controller 1, Controller 2, Actuator)
- **(C)** OR(Sensor, AND(Controller 1, Controller 2), Actuator)
- **(D)** AND(OR(Sensor, Actuator), Controller 1, Controller 2)

**d)** Which **single** measure increases the system reliability the most?

- **(A)** A third controller in parallel with Controllers 1 and 2
- **(B)** A second, identical actuator in parallel with the actuator
- **(C)** Halving the failure rate of the actuator
- **(D)** A second, identical sensor in parallel with the sensor

\newpage

## Task 3: Converting Between Fault Tree and Reliability Block Diagram (4 points)

**a)** The following fault tree is given. Which reliability block diagram describes the same system?

![Fault tree for Task 3a](img/a3-fehlerbaum.png){width=50%}

**(A)**

![](img/a3-option-a.png){width=50%}

**(B)**

![](img/a3-option-b.png){width=70%}

**(C)**

![](img/a3-option-c.png){width=50%}

**(D)**

![](img/a3-option-d.png){width=80%}

\newpage

**b)** The following reliability block diagram is given. Which fault tree describes the same system?

![Reliability block diagram for Task 3b](img/a3-rbd-b.png){width=55%}

- **(A)** OR(AND(P, Q), R)
- **(B)** OR(P, Q, R)
- **(C)** AND(OR(P, Q), R)
- **(D)** AND(P, Q, R)

**c)** Which correspondence between fault tree and reliability block diagram is correct?

- **(A)** An OR gate corresponds to a series arrangement, an AND gate to a parallel arrangement.
- **(B)** An OR gate corresponds to a parallel arrangement, an AND gate to a series arrangement.
- **(C)** Both gates correspond to a series arrangement; only the number of inputs differs.
- **(D)** It depends on whether the components are repairable.

**d)** In the following fault tree, component X appears **twice** (the same component, not two identical ones). X, Y and Z each have the failure probability $F = 0.1$. What is the probability of the top event?

![Fault tree with component X used twice](img/a3-fehlerbaum-d.png){width=60%}

- **(A)** $0.0361$
- **(B)** $0.0100$
- **(C)** $0.1900$
- **(D)** $0.1090$

\newpage

## Task 4: Availability and SIL (4 points)

A shutdown system consists of two redundant sensors and one valve.

![Reliability block diagram of the shutdown system](img/a4-zuverlaessigkeitsdiagramm.png){width=65%}

Sensor 1 and Sensor 2: each $\lambda = 1 \cdot 10^{-3}\ \text{h}^{-1}$, $\mu = 0.05\ \text{h}^{-1}$. Valve: $\lambda = 1 \cdot 10^{-4}\ \text{h}^{-1}$, $\mu = 0.05\ \text{h}^{-1}$.

**a)** What is the availability $A$ of Sensor 1?

- **(A)** $0.9804$
- **(B)** $0.9800$
- **(C)** $0.0196$
- **(D)** $0.9990$

**b)** Which SIL does a **single** sensor achieve?

- **(A)** none
- **(B)** SIL 1
- **(C)** SIL 2
- **(D)** SIL 3

**c)** What is the unavailability $U$ of the parallel arrangement of Sensor 1 and Sensor 2, and which SIL does it achieve?

- **(A)** $U = 3.92 \cdot 10^{-2}$, SIL 1
- **(B)** $U = 3.84 \cdot 10^{-4}$, SIL 2
- **(C)** $U = 3.84 \cdot 10^{-4}$, SIL 3
- **(D)** $U = 1.96 \cdot 10^{-2}$, SIL 1

**d)** What is the unavailability $U_S$ of the **entire** shutdown system, and which SIL does it achieve?

- **(A)** $U_S = 3.84 \cdot 10^{-4}$, SIL 3
- **(B)** $U_S = 2.38 \cdot 10^{-3}$, SIL 3
- **(C)** $U_S = 7.67 \cdot 10^{-7}$, SIL 4
- **(D)** $U_S = 2.38 \cdot 10^{-3}$, SIL 2

\newpage

## Task 5: Complete System (5 points)

A cooling plant has two lines, each with one pump and one valve. Cooling fails if both lines fail.

![Fault tree of the cooling plant](img/a5-fehlerbaum.png){width=75%}

Pumps: each $\lambda_P = 2 \cdot 10^{-4}\ \text{h}^{-1}$. Valves: each $\lambda_V = 1 \cdot 10^{-4}\ \text{h}^{-1}$. All components: $\mu = 0.02\ \text{h}^{-1}$.

**a)** Which reliability block diagram corresponds to this fault tree?

- **(A)** Start → Pump 1 → Valve 1 → Pump 2 → Valve 2 → End
- **(B)** Start → (Pump 1 in parallel with Valve 1) → (Pump 2 in parallel with Valve 2) → End
- **(C)** Two parallel lines between Start and End: Pump 1 → Valve 1 and Pump 2 → Valve 2
- **(D)** All four components in parallel between Start and End

**b)** What is the reliability of **one** line after $t = 1000\ \text{h}$?

- **(A)** $0.7408$
- **(B)** $0.2592$
- **(C)** $0.8187$
- **(D)** $0.9048$

**c)** What is the reliability of the cooling plant after $t = 1000\ \text{h}$?

- **(A)** $0.5488$
- **(B)** $0.0672$
- **(C)** $0.7408$
- **(D)** $0.9328$

**d)** What is the unavailability $U$ of **one** line?

- **(A)** $1.48 \cdot 10^{-2}$
- **(B)** $4.93 \cdot 10^{-5}$
- **(C)** $9.90 \cdot 10^{-3}$
- **(D)** $0.985$

**e)** What is the unavailability $U_S$ of the cooling plant, and which SIL does it achieve?

- **(A)** $U_S = 1.48 \cdot 10^{-2}$, SIL 1
- **(B)** $U_S = 2.20 \cdot 10^{-4}$, SIL 4
- **(C)** $U_S = 2.20 \cdot 10^{-4}$, SIL 3
- **(D)** $U_S = 2.97 \cdot 10^{-2}$, SIL 1
