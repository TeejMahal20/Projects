# Research notes & methodology grounding

This file records the primary sources behind the methodology and the places where
the tool deliberately goes *beyond* SPC. Claims in the app trace back to these.
The in-app **Sources** panel mirrors the short-form list (`src/data/citations.ts`).

> Method note: page-level fetching was blocked in the build environment, so exact
> typeset equations were cross-checked against the Wiley full-text of Liu & Shi
> (2010, *QREI*, DOI 10.1002/qre.1148) and multiple search summaries. A few
> citation nits surfaced and are flagged below — verify exact subscripts/edition
> against the original PDFs before publication.

## 1. What IPQI is (and what it is *not*)

**Shi, J. (2023). "In-process quality improvement: Concepts, methodologies, and
applications." *IISE Transactions* 55(1), 2–21. DOI 10.1080/24725854.2022.2059725.**

IPQI "focuses on integrating data science and system theory, taking full advantage
of in-process sensing data to achieve process **monitoring, diagnosis, and
control**." Shi frames it as three upgrades over traditional quality control:

| Traditional (incl. SPC) | IPQI upgrade |
|---|---|
| Process **change detection** | **Root-cause diagnosis** |
| **Off-line** adjustment / DOE | **Automatic in-process compensation** |
| Defect **inspection** | Defect **prevention** |

**Skepticism flag (the central point):** many vendor/"IPQC" pages quietly equate
in-process quality with SPC or with inspection. The whole distinction is that SPC
*detects a change and signals*; IPQI *closes the loop* — diagnose the root cause,
automatically compensate, prevent. `Liu & Shi (2010)` is the cleanest citation for
the side-by-side SPC-vs-SoV contrast. The verb list "sense/predict/prevent" is a
reasonable expansion but only **monitoring/diagnosis/control** + the three
"in addition to" upgrades are verbatim in the abstract — don't over-quote.

## 2. The Stream of Variation (SoV) state-space model

**Jin, J. & Shi, J. (1999). "State Space Modeling of Sheet Metal Assembly for
Dimensional Control." *ASME JMSE* 121(4), 756–762.**
**Shi, J. (2007). *Stream of Variation Modeling and Analysis for Multistage
Manufacturing Processes.* CRC Press. ISBN 9780849321511.** (CRC edition is dated
**2007**, not 2006.)

Canonical linear state-space form, indexed by station `k`:

```
x_k = A_{k-1} x_{k-1} + B_k u_k + w_k     (state / quality-feature propagation)
y_k = C_k x_k + v_k                        (measurement)
```

- `x_k` — accumulated **deviation state** of part/fixture features.
- `u_k` — **process / fault input** (the **KCCs**).
- `y_k` — **KPC measurements**.
- `A_{k-1}` — **propagation / re-orientation (relocation)** matrix: carries
  incoming deviations forward, accounting for re-fixturing between stations.
- `B_k` — **process / fault input** matrix: maps station-`k` errors into deviations.
- `C_k` — **measurement / sensor-selection** matrix: picks what is measured.
- `w_k`, `v_k` — process and measurement noise.

The matrices are "derived according to product and process design information" —
i.e. **first-principles / design-derived**, in contrast to SPC's transition model
*trained from KPC measurements*. (Liu & Shi 2010.)

**How this tool represents it:** composing the per-station `A_k`, `B_k`, `C_k`
yields a cumulative sensitivity matrix `Γ` from every independent fault source to
every measured output. We store `Γ` one coefficient at a time as a DAG of
variables with edge coefficients `∂target/∂source`. `propagate()` in
`src/domain/sov.ts` is `x_k = A x_{k-1} + B u_k` unrolled. (Index convention
`A_{k-1}` vs `A_k` varies by paper — verify against the source you cite.)

## 3. Fault diagnosis, diagnosability, sensor allocation

- **Ding, Ceglarek & Shi (2002), *ASME JMSE* 124(2):313** — diagnose root cause by
  matching the multivariate variation **pattern/signature** across measurements.
- **Ceglarek & Shi (1996), *ASME J. Eng. for Industry* 118(1):55** — each fixture
  fault leaves a determinable spatial signature (PCA / pattern recognition).
- **Zhou, Ding, Chen & Shi (2003), *Technometrics* 45(4):312** — **diagnosability**
  is parallel to **observability**: two fault sources are confounded/aliased when
  their signature columns are **linearly dependent**; full single-fault
  diagnosability needs the fault-to-measurement matrix to have full column rank.
  This motivates **sensor allocation** (choosing `C` to keep columns independent).

This tool implements exactly that: `signatureOf()` builds a source's column;
`diagnosability()` reports the matrix rank, unobservable sources, and (near-)
parallel pairs, and ties them to a sensing gap. A real, honest result the model
surfaces: **a KCC whose only path is through a single KPC is aliased with that
KPC's local fault** — you can't separate "the input drifted" from "the station
added a fault" without measuring the input itself.

## 4. KCC vs KPC

- **KPC (Key Product Characteristic)** — a *product* feature you **measure**; the
  SoV outputs `y_k`. Variation affects safety/fit/function.
- **KCC (Key Control Characteristic)** — a *process* parameter you **set**
  (locator position, weld energy, coating gap, temperature); the SoV inputs `u_k`.
  "KCCs govern KPCs; a KPC has one or more KCCs, but a KCC may have no KPC."
- SoV is precisely the `u → y` (KCC → KPC) mapping. (Liu & Shi 2010.)

**Skepticism flag:** some quality systems write "KCC" as "Critical/Special
Characteristic" with slightly different scope (Ford/GM vs AS9100). The
process-parameter / product-feature split here is the SoV + AIAG convention.

## 5. Industrial apparatus (production credibility)

- **AIAG-VDA FMEA Handbook (2019)** — **replaced RPN (= S×O×D) with Action
  Priority (AP)**: High / Medium / Low from a lookup table, **Severity-dominant**
  (a severity-9/10 item is elevated even at low O and D). AP is a *priority for
  action*, not a risk score — don't re-impose an RPN-style numeric threshold.
- **AIAG MSA, 4th ed.** — gauge R&R: **%GRR < 10% acceptable**, **10–30% marginal**
  (conditionally acceptable on importance/cost), **> 30% unacceptable**; **ndc ≥ 5**.
  (%GRR basis may be tolerance or total variation — state which; a 5th ed. exists,
  bands unchanged.)
- **Process capability** — `Cp = (USL−LSL)/6σ`, `Cpk = min[(USL−μ),(μ−LSL)]/3σ`;
  `Pp/Ppk` use long-term σ. Conventional floors: **Cpk ≥ 1.33** (significant),
  **≥ 1.67** (safety-critical). These are convention, not ISO law — tie to the
  customer's PPAP/control-plan requirement (IATF 16949 commonly wants Ppk ≥ 1.67
  at submission, Cpk ≥ 1.33 ongoing).

## Honesty about this prototype

- The example line (`src/data/batteryLine.ts`) is a **simulation**. The graph
  *structure* is human-authored engineering knowledge; the *coefficients* are
  placeholders labelled by provenance (physics / regression / estimate). On a real
  line they would be physics-derived or regression-fit and **re-estimated on a
  cadence** — the app shows a `coefficientsFitAt` date and a re-validation gate.
- Deviations in the app are simulated. The domain core is UI-free and runs on
  deviation vectors, so it can later be fed real measurement data unchanged.
