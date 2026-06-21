# IPQI Workbench — a Stream-of-Variation line-transformation tool

A working prototype for **In-Process Quality Improvement (IPQI)** — Jianjun Shi's
methodology for moving a production line from "inspect the part at the end" to a
closed loop that **diagnoses root cause, compensates in-process, and prevents**,
rather than just detecting that something drifted.

The spine is a **Stream of Variation (SoV)** model that actually computes. You
build the line as a graph of **KCCs** (process inputs you set) and **KPCs** (part
features you measure), and the same model then does three things plain SPC cannot:

1. **Predict forward** — estimate a downstream characteristic from upstream
   measurements before the part gets there (virtual metrology / soft sensing).
2. **Diagnose by signature** — identify a root cause by matching the multivariate
   pattern it leaves across sensors, **separating a fault that arose here from
   variation that propagated in from upstream** — and saying honestly when two
   causes are confounded given where the sensors are.
3. **Compensate** — compute a specific feed-forward adjustment that *cancels* a
   predicted deviation, gated so it can never pass a defect you should catch.

> This is a prototype. The example line is a **simulation**; deviations are
> simulated and coefficients are placeholders labelled by provenance. The domain
> core is UI-free and runs on deviation vectors, so it can later be fed real
> measurement data unchanged. See [`NOTES.md`](./NOTES.md) for the research brief
> and primary-source citations.

## Run it

```bash
npm install
npm run dev        # the workbench at http://localhost:5173
npm test           # 38 Vitest cases pinning the math + panel renders
npm run build      # type-check + production build
```

## The interaction model

A DMAIC-aligned ribbon across the top; the **SoV map is always on screen** as the
spine, and the right panel changes per phase:

| Phase | What you do |
|---|---|
| **Define · Map SoV** | Place KCC/KPC nodes, draw propagation links (live-validated so only a KPC can be driven), edit coefficients with their provenance, read each node's value as the terms summed, see the station PFMEA with AIAG-VDA Action Priority. |
| **Measure · Qualify** | MSA gauge-R&R verdicts and capability (Cpk) for every characteristic — capability is driven by the SoV's own propagated variance. |
| **Analyze · Predict** | Pick instrumented upstream inputs and a target; see the soft-sensor estimate term-by-term and how much of the true deviation enters through un-instrumented paths. |
| **Analyze · Diagnose** | Toggle the sensor set and watch diagnosability change; ranked suspects by signature match, a diagnosability report (matrix rank, unobservable sources, confounded pairs), and a concrete sensing-gap fix for each alias. |
| **Improve · Compensate** | Compute the feed-forward adjustment that cancels a predicted deviation, with the non-negotiable gates (in-tolerance, no safety mask, trusted gauge, identifiable cause). |
| **Control** | Engagement gate dashboard, the **defect Pareto** vs the **model-based variance Pareto** (the driver SPC misses), model provenance, export/import, and sources. |

Drive the whole loop with one **injected fault** (the simulation control on the
predict/diagnose/compensate panels): change the ground truth and watch the
prediction, the diagnosis, and the compensation all respond consistently.

## Why this is IPQI and not an SPC dashboard

- The SoV is an **active operator**: `propagate`, `predict`, `diagnose`,
  `diagnosability`, `compensate`, and `varianceContributions` all run off one
  cumulative-sensitivity model, not a static diagram.
- It produces results SPC structurally cannot — a forward soft-sensor estimate, a
  cause separated from upstream propagation by its **signature**, and a
  model-based **feed-forward** adjustment.
- It is **honest about its limits**: when two causes leave parallel signatures the
  tool says they are *confounded* and points at the missing sensor. A real such
  result is baked into the example line — a KCC whose only path is through one KPC
  is aliased with that KPC's local fault until you instrument the input itself.

## Architecture

```
src/domain/      UI-free, tested core (the heart)
  types.ts         KCC/KPC + link + station + FMEA types
  linalg.ts        tiny matrix/least-squares/rank/cosine helpers
  sov.ts           the SoV engine (propagate/predict/diagnose/compensate/…)
  validation.ts    KCC/KPC connection rules
  stats.ts         Cp/Cpk, gauge R&R, AIAG-VDA Action Priority
  gates.ts         MSA / capability / do-not-compensate-a-defect / re-validation
  *.test.ts        31 cases pinning the behaviors above
src/data/        batteryLine.ts (simulated example) + citations.ts
src/state/       store (reducer + localStorage autosave)
src/ui/          React Flow canvas + the six phase panels
```

### The math, briefly

The line is a DAG of variables; each edge carries `∂target/∂source`. This is the
multistage state-space model `x_k = A x_{k-1} + B u_k` (Jin & Shi 1999; Shi 2007)
unrolled one coefficient at a time, so composing the edges gives the cumulative
sensitivity matrix `Γ` from every independent fault source to every measured
output. A source's **signature** is its column of `Γ` over the chosen sensors;
diagnosis matches the residual to those columns, and **diagnosability** is the rank
of the signature matrix — confounded sources are linearly dependent columns
(diagnosability ≍ observability; Ding/Ceglarek/Shi 2002, Zhou/Ding/Chen/Shi 2003).

## Persistence

Edits autosave to the browser; **Export/Import model JSON** is the shareable
artifact (the JSON round-trips through the same `loadModel` path a backend store
would use). For a hosted team deployment, swap the localStorage effect in
`src/state/store.tsx` for a fetch to a persistence service behind the same shape.

## Sources

In-app **Control → Sources**, and [`NOTES.md`](./NOTES.md) for the full brief with
skepticism flags (notably: IPQI is *not* a synonym for SPC). Key references: Shi
2023 (*IISE Transactions* 55(1)); Jin & Shi 1999; Shi 2007 (CRC); Liu & Shi 2010
(*QREI*); Ding/Ceglarek/Shi 2002; Zhou/Ding/Chen/Shi 2003; AIAG-VDA FMEA 2019;
AIAG MSA 4th ed.; AIAG SPC.
