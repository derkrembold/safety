---
title: "Exam 2 Functional Safety: FT, RBD, BDD, PFDavg and SIL"
subtitle: "Winter Semester 2026/27"
lang: en
geometry: margin=2cm
header-includes:
  - \renewcommand{\arraystretch}{1.5}
---

**Name:** ........................................................................................

**Student ID:** .............................................................................

**Time allowed:** 45 minutes. **Permitted aids:** Calculator, own formula sheet.

**Instructions:**

- Each sub-question has exactly **one** correct answer. Enter the letter on the answer sheet.
- Each correct answer scores 1 point, 21 points in total. Wrong or missing answers score 0 points.
- Answers are rounded. Choose the value closest to your result.
- All components fail independently. The diagrams are taken from or match the current version of the lab software.
- Use the mission times $t$ and proof-test intervals $\tau$ specified in each task (with $\lambda_{DU} = \lambda$, $q(t) = \min(1, \lambda t)$, and $\text{PFD}_{\text{avg}} = \frac{1}{\tau}\int_0^\tau q_{\text{sys}}(t)\,dt$).
- SIL is determined from $\text{PFD}_{\text{avg}}$ according to IEC 61508 (low-demand mode).

## Answer Sheet

| Task | a) | b) | c) | d) | e) |
|---|:---:|:---:|:---:|:---:|:---:|
| 1 | | | | | – |
| 2 | | | | | |
| 3 | | | | | – |
| 4 | | | | | – |
| 5 | | | | | – |

\newpage

## Task 1: Fault Tree, MCS and PFDavg (4 points)

A tank overfill protection fails (TOP event "Overfill") when both redundant sensors fail or the valve fails.

![Fault tree of the overfill protection](img/a1-fehlerbaum.png){width=70%}

Failure rates: Sensor 1 and Sensor 2 each $\lambda_S = 2 \cdot 10^{-5}\ \text{h}^{-1}$, Valve $\lambda_V = 5 \cdot 10^{-6}\ \text{h}^{-1}$. Mission time $t = 1000\ \text{h}$, proof-test interval $\tau = 4380\ \text{h}$.

**a)** What are the failure probability $F(t)$ and the instantaneous PFD $q(t)$ of Sensor 1 after $t = 1000\ \text{h}$?

- **(A)** $F(1000) = 0.9802$, $q(1000) = 0.0200$
- **(B)** $F(1000) = 0.0200$, $q(1000) = 0.0198$
- **(C)** $F(1000) = 0.0198$, $q(1000) = 0.0200$
- **(D)** $F(1000) = 0.0198$, $q(1000) = 0.0020$

**b)** What is the probability of the TOP event "Overfill" after $t = 1000\ \text{h}$?

- **(A)** $0.9946$
- **(B)** $0.0054$
- **(C)** $0.0247$
- **(D)** $0.0004$

**c)** What are the minimal cut sets (MCS) of the fault tree?

- **(A)** $\{\text{Sensor 1}\}$, $\{\text{Sensor 2}\}$, $\{\text{Valve}\}$
- **(B)** $\{\text{Sensor 1}, \text{Sensor 2}, \text{Valve}\}$
- **(C)** $\{\text{Sensor 1}, \text{Valve}\}$, $\{\text{Sensor 2}, \text{Valve}\}$
- **(D)** $\{\text{Valve}\}$, $\{\text{Sensor 1}, \text{Sensor 2}\}$

**d)** What is the $\text{PFD}_{\text{avg}}$ of the redundant sensor group (AND gate, 1oo2) for a proof-test interval $\tau = 4380\ \text{h}$?

- **(A)** $2.56 \cdot 10^{-3}$
- **(B)** $1.92 \cdot 10^{-3}$
- **(C)** $4.38 \cdot 10^{-2}$
- **(D)** $7.67 \cdot 10^{-3}$

\newpage

## Task 2: Binary Decision Diagram (BDD) and ROBDD (5 points)

Given is the following ordered BDD (OBDD). Terminal `0` denotes success (system works), terminal `1` denotes failure (system failed).

![Ordered BDD for Task 2](img/a2-bdd.png){width=38%}

**a)** Which logical failure function (TOP = system fails) does the BDD represent?

- **(A)** $A \lor (B \land C)$
- **(B)** $(A \land B) \lor (A \land C) \lor (B \land C)$
- **(C)** $(A \lor B) \land C$
- **(D)** $A \land B \land C$

**b)** The diagram is optimized in the software into a **reduced ordered BDD (ROBDD)**. How many decision nodes (circles) remain, and why?

- **(A)** $5$ nodes, because all variables are needed on the path.
- **(B)** $3$ nodes, because both $B$ nodes are redundant.
- **(C)** $4$ nodes, because the two isomorphic $C$ subdiagrams are merged.
- **(D)** $3$ nodes, because root node $A$ is removed.

**c)** The component failure probabilities are $F_A = 0.10$, $F_B = 0.20$, and $F_C = 0.05$. What is the system failure probability $F_{\text{sys}}$?

- **(A)** $0.0330$
- **(B)** $0.9670$
- **(C)** $0.0350$
- **(D)** $0.0010$

**d)** Which minimal cut sets (MCS) result from the `1`-paths of the BDD (after removing any supersets)?

- **(A)** $\{A\}$, $\{B, C\}$
- **(B)** $\{A, B, C\}$
- **(C)** $\{A\}$, $\{B\}$, $\{C\}$
- **(D)** $\{A, B\}$, $\{A, C\}$, $\{B, C\}$

**e)** Why does the software reject a manually built BDD on tab switch if the `0` and `1` outgoing edges of a node are swapped such that a component failure *decreases* the system failure probability?

- **(A)** Because at most two distinct components are allowed in a BDD.
- **(B)** Because the function is no longer monotone and cannot be represented as a fault tree without NOT gates or as an RBD.
- **(C)** Because the variable ordering must strictly be alphabetical.
- **(D)** Because terminal `0` always means failure and terminal `1` means success.

\newpage

## Task 3: Conversion between FT, RBD and BDD (4 points)

**a)** Given is the following fault tree. Which BDD represents the same system?

![Fault tree for Task 3a](img/a3-fehlerbaum.png){width=38%}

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

**b)** Given is the following BDD. Which reliability block diagram (RBD) represents the same system?

![BDD for Task 3b](img/a3-bdd-b.png){width=40%}

- **(A)** $\text{Start} \to (P \to Q) \parallel R \to \text{End}$
- **(B)** $\text{Start} \to P \parallel Q \parallel R \to \text{End}$
- **(C)** $\text{Start} \to P \to (Q \parallel R) \to \text{End}$
- **(D)** $\text{Start} \to P \to Q \to R \to \text{End}$

**c)** Given is the following reliability block diagram. Which fault tree represents the same system?

![RBD for Task 3c](img/a3-rbd-c.png){width=75%}

- **(A)** $\text{AND}(P, \text{OR}(Q, R))$
- **(B)** $\text{OR}(P, \text{AND}(Q, R))$
- **(C)** $\text{AND}(P, Q, R)$
- **(D)** $\text{OR}(P, Q, R)$

**d)** A connection in the fault tree is left open, and you click on the "Reliability Block Diagram" tab at the top. How does the current lab software react?

- **(A)** It switches to the reliability block diagram and automatically deletes the open component.
- **(B)** It switches to the reliability block diagram and shows an empty diagram.
- **(C)** It still computes the probability using $0$ for the open connection.
- **(D)** It blocks switching tabs and shows an error message as long as the fault tree is incomplete.

\newpage

## Task 4: Availability, PFDavg and SIL (4 points)

A gas detection system consists of two redundant gas detectors and a downstream controller K.

![RBD of the gas detection system](img/a4-rbd.png){width=75%}

Gas detector 1 and 2: each $\lambda_G = 1 \cdot 10^{-5}\ \text{h}^{-1}$, $\mu_G = 0.01\ \text{h}^{-1}$. Controller K: $\lambda_K = 2 \cdot 10^{-7}\ \text{h}^{-1}$, $\mu_K = 0.005\ \text{h}^{-1}$. Proof-test interval $\tau = 4380\ \text{h}$.

**a)** What is the steady-state availability $A$ of Gas detector 1?

- **(A)** $0.000999$
- **(B)** $0.999000$
- **(C)** $0.999001$
- **(D)** $0.990099$

**b)** What is the steady-state unavailability $U_S$ of the entire gas detection system?

- **(A)** $4.10 \cdot 10^{-5}$
- **(B)** $9.98 \cdot 10^{-7}$
- **(C)** $2.04 \cdot 10^{-3}$
- **(D)** $0.999959$

**c)** What is the system $\text{PFD}_{\text{avg}}$ at proof-test interval $\tau = 4380\ \text{h}$ (computed via $q_{\text{sys}}(t)$ on the BDD)?

- **(A)** $9.17 \cdot 10^{-4}$
- **(B)** $4.10 \cdot 10^{-5}$
- **(C)** $2.35 \cdot 10^{-3}$
- **(D)** $1.08 \cdot 10^{-3}$

**d)** Which SIL according to IEC 61508 (low-demand) does the system achieve based on this $\text{PFD}_{\text{avg}}$?

- **(A)** SIL 1
- **(B)** SIL 2
- **(C)** SIL 3
- **(D)** SIL 4

\newpage

## Task 5: Comprehensive Task with Shared Component (4 points)

In the following fault tree of a shutdown function, **Relay K appears twice** (the same component ID, not two independent relays).

![Fault tree with shared component Relay K](img/a5-fehlerbaum.png){width=80%}

Failure rates: Relay K $\lambda_K = 5 \cdot 10^{-7}\ \text{h}^{-1}$, components A and B each $\lambda_A = \lambda_B = 2 \cdot 10^{-5}\ \text{h}^{-1}$. Mission time $t = 5000\ \text{h}$, proof-test interval $\tau = 4380\ \text{h}$.

**a)** Which reliability block diagram corresponds to this fault tree (given that Relay K is the same component)?

- **(A)** Two parallel paths with two independent copies: $(\text{Relay K} \to A) \parallel (\text{Relay K} \to B)$
- **(B)** $\text{Start} \to \text{Relay K} \parallel A \parallel B \to \text{End}$
- **(C)** $\text{Start} \to \text{Relay K} \to (A \parallel B) \to \text{End}$
- **(D)** $\text{Start} \to \text{Relay K} \to A \to B \to \text{End}$

**b)** What are the minimal cut sets (MCS) of the fault tree?

- **(A)** $\{\text{Relay K}\}$, $\{A, B\}$
- **(B)** $\{\text{Relay K}, A\}$, $\{\text{Relay K}, B\}$
- **(C)** $\{A, B\}$
- **(D)** $\{\text{Relay K}\}$, $\{A\}$, $\{B\}$

**c)** What is the system reliability $R_S$ after $t = 5000\ \text{h}$?

- **(A)** $0.0115$
- **(B)** $0.9813$
- **(C)** $0.8249$
- **(D)** $0.9885$

**d)** What is the system $\text{PFD}_{\text{avg}}$ ($\tau = 4380\ \text{h}$), and which SIL does the shutdown function achieve?

- **(A)** $\text{PFD}_{\text{avg}} = 2.56 \cdot 10^{-3}$, SIL 2
- **(B)** $\text{PFD}_{\text{avg}} = 3.01 \cdot 10^{-3}$, SIL 2
- **(C)** $\text{PFD}_{\text{avg}} = 3.65 \cdot 10^{-3}$, SIL 2
- **(D)** $\text{PFD}_{\text{avg}} = 4.92 \cdot 10^{-4}$, SIL 3
