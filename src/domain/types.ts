// ---------------------------------------------------------------------------
// Core domain types for the Stream-of-Variation (SoV) model.
//
// The SoV is the spine of IPQI (Shi, IISE Transactions 2023; Shi 2006 book).
// We represent it as a directed acyclic graph of variables (nodes) connected by
// linear propagation links (edges). This is the unrolled "input -> output" form
// of the multistage state-space model
//
//     x_k = A_{k-1} x_{k-1} + B_k u_k + w_k      (state / part-quality propagation)
//     y_k = C_k x_k + v_k                        (measurement)
//
// Composing the per-station A and B matrices yields a cumulative sensitivity
// matrix Gamma mapping every independent fault source to every measured output.
// Our graph IS that composition expressed one coefficient at a time, so each
// edge coefficient is a single partial derivative d(target)/d(source).
// See src/domain/sov.ts for the propagation math and NOTES.md for citations.
// ---------------------------------------------------------------------------

/**
 * KCC = Key Control Characteristic: a process input you SET. A cause, never an
 * effect. (Body-assembly / SoV literature: fixture locator positions, weld
 * current, coating gap, etc.) A KCC is always a graph root.
 *
 * KPC = Key Product Characteristic: a part characteristic you MEASURE — the
 * driven output. A KPC may be intermediate (driven by upstream causes AND a
 * cause for downstream KPCs) which is the multistage idea, or terminal.
 */
export type VariableKind = "KCC" | "KPC";

export interface ProcessVariable {
  id: string;
  /** Short tag shown on the node, e.g. "C-GAP" or "K-THK". */
  tag: string;
  name: string;
  kind: VariableKind;
  /** Station / stage this variable belongs to (defines process order). */
  stationId: string;
  unit: string;
  /** Design nominal (target value). Deviations are measured against this. */
  nominal: number;
  /** Symmetric engineering tolerance (+/-) used for capability + spec checks. */
  tolerance: number;
  /**
   * 1-sigma of this variable's own *local* / independent variation when in
   * control: for a KCC this is the setpoint repeatability; for a KPC this is
   * the station-local fault term (everything not explained by upstream causes).
   * Used for variance propagation and the defect Pareto. Simulation input.
   */
  localSigma: number;
  /** Optional measurement-system study attached to this characteristic. */
  msa?: GaugeStudy;
  /** Canvas position (UI only; ignored by the engine). */
  position?: { x: number; y: number };
  notes?: string;
}

/**
 * A propagation link target <- source with a linear sensitivity coefficient.
 * coefficient = d(target)/d(source), the partial derivative that says how a
 * unit deviation in the source moves the target. Only a KPC may be the target
 * (driven) end — enforced in validation.ts.
 */
export interface PropagationLink {
  id: string;
  sourceId: string;
  targetId: string;
  coefficient: number;
  /** Where the coefficient came from — honesty about the model (note 4). */
  provenance: CoefficientProvenance;
  notes?: string;
}

export type CoefficientProvenance =
  | "physics" // derived from a first-principles model
  | "regression" // least-squares fit to historical/measured data
  | "estimate" // engineering estimate, not yet validated — flagged in UI
  | "simulation"; // placeholder value used by the in-app simulator

export interface Station {
  id: string;
  name: string;
  /** Process order index; smaller = earlier. Used for topological sanity. */
  order: number;
}

export interface SovModel {
  id: string;
  name: string;
  description: string;
  stations: Station[];
  variables: ProcessVariable[];
  links: PropagationLink[];
  /** Last time the coefficients were (re-)fit — IPQI re-estimates on a cadence. */
  coefficientsFitAt?: string;
}

// --- Measurement system analysis (AIAG MSA 4th ed.) ---------------------------

export interface GaugeStudy {
  /** %GRR = gauge R&R as a percentage of total variation (or tolerance). */
  grrPercent: number;
  /** Number of distinct categories (ndc), floor(1.41 * PV/GRR). */
  ndc: number;
  basis: "total-variation" | "tolerance";
}

// --- Failure modes (PFMEA -> Control Plan) -----------------------------------

export interface FailureMode {
  id: string;
  /** Station where the failure mode occurs. */
  stationId: string;
  item: string;
  failureMode: string;
  effect: string;
  cause: string;
  /** AIAG-VDA 2019 ratings (1-10 each). */
  severity: number;
  occurrence: number;
  detection: number;
  /** Observed defect counts for the Pareto (simulation / historical). */
  defectPpm: number;
  /** KCC/KPC ids implicated — links PFMEA to the SoV graph. */
  relatedVariableIds: string[];
}
