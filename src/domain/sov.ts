// ---------------------------------------------------------------------------
// The Stream-of-Variation engine. This is the "active operator" of IPQI:
// it does the three things plain SPC cannot (Shi, IISE Transactions 2023):
//
//   1. predict()      forward soft-sensing / virtual metrology
//   2. diagnose()     root-cause by multivariate signature, separating a local
//                     fault from variation propagated in from upstream
//   3. compensate()   model-based feed-forward that cancels a predicted deviation
//
// Plus diagnosability(): an honest read on whether two causes can even be told
// apart given where the sensors are. All of this is pure and UI-free; it runs
// on deviation vectors and could be fed real measurement data instead of the
// simulator's. See NOTES.md for the source mapping to Shi/Ding/Zhou/Apley.
// ---------------------------------------------------------------------------

import { cosine, leastSquares, norm, rank, Mat, Vec } from "./linalg";
import { ProcessVariable, PropagationLink, SovModel } from "./types";

// --- Graph plumbing ----------------------------------------------------------

export function variableById(model: SovModel): Map<string, ProcessVariable> {
  return new Map(model.variables.map((v) => [v.id, v]));
}

function parentsOf(model: SovModel): Map<string, PropagationLink[]> {
  const m = new Map<string, PropagationLink[]>();
  for (const v of model.variables) m.set(v.id, []);
  for (const link of model.links) {
    if (!m.has(link.targetId)) m.set(link.targetId, []);
    m.get(link.targetId)!.push(link);
  }
  return m;
}

/**
 * Topological order of variables (a source appears before any variable it
 * drives). Throws if the graph has a cycle — a real SoV is acyclic because
 * variation only flows forward through the line.
 */
export function topoOrder(model: SovModel): string[] {
  const indeg = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const v of model.variables) {
    indeg.set(v.id, 0);
    adj.set(v.id, []);
  }
  for (const link of model.links) {
    if (!indeg.has(link.targetId) || !adj.has(link.sourceId)) continue;
    adj.get(link.sourceId)!.push(link.targetId);
    indeg.set(link.targetId, (indeg.get(link.targetId) ?? 0) + 1);
  }
  const queue = [...indeg.entries()].filter(([, d]) => d === 0).map(([id]) => id);
  const order: string[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const next of adj.get(id) ?? []) {
      indeg.set(next, indeg.get(next)! - 1);
      if (indeg.get(next) === 0) queue.push(next);
    }
  }
  if (order.length !== model.variables.length)
    throw new Error("SoV graph contains a cycle; variation must flow forward.");
  return order;
}

// --- Independent fault sources ----------------------------------------------

export type SourceKind = "kcc-setpoint" | "local-fault";

/**
 * An independent input to the linear system. Each KCC contributes a setpoint
 * source (you set it; it can drift). Each KPC contributes a local-fault source
 * (its station-local variation, everything not explained by upstream causes).
 * These are exactly the columns of the cumulative sensitivity matrix Gamma.
 */
export interface FaultSource {
  key: string; // "kcc:<id>" | "local:<id>"
  kind: SourceKind;
  variableId: string;
  label: string;
}

export function enumerateSources(model: SovModel): FaultSource[] {
  const out: FaultSource[] = [];
  for (const v of model.variables) {
    if (v.kind === "KCC") {
      out.push({
        key: `kcc:${v.id}`,
        kind: "kcc-setpoint",
        variableId: v.id,
        label: `${v.tag} setpoint drift`,
      });
    } else {
      out.push({
        key: `local:${v.id}`,
        kind: "local-fault",
        variableId: v.id,
        label: `${v.tag} local fault`,
      });
    }
  }
  return out;
}

export function sourceKeyToVariableId(key: string): string {
  return key.slice(key.indexOf(":") + 1);
}

// --- Forward propagation (the primitive everything else is built on) ---------

/**
 * Propagate a set of independent input deviations through the whole graph and
 * return the resulting deviation of EVERY variable. Inputs are keyed by source
 * key ("kcc:<id>" for a KCC setpoint, "local:<id>" for a KPC local fault).
 *
 *   KCC:  dev = its setpoint input
 *   KPC:  dev = sum_over_links( coefficient * dev(source) ) + local fault input
 *
 * This is x_k = A x_{k-1} + B u_k unrolled one coefficient at a time.
 */
export function propagate(
  model: SovModel,
  inputs: Record<string, number>,
): Record<string, number> {
  const order = topoOrder(model);
  const parents = parentsOf(model);
  const byId = variableById(model);
  const dev: Record<string, number> = {};
  for (const id of order) {
    const v = byId.get(id)!;
    if (v.kind === "KCC") {
      dev[id] = inputs[`kcc:${id}`] ?? 0;
    } else {
      let sum = inputs[`local:${id}`] ?? 0;
      for (const link of parents.get(id) ?? []) {
        sum += link.coefficient * (dev[link.sourceId] ?? 0);
      }
      dev[id] = sum;
    }
  }
  return dev;
}

export interface PropagationTerm {
  sourceId: string;
  sourceTag: string;
  coefficient: number;
  sourceDeviation: number;
  product: number;
}

export interface NodeExplanation {
  variableId: string;
  tag: string;
  kind: "KCC" | "KPC";
  localFault: number;
  terms: PropagationTerm[];
  total: number;
}

/**
 * Make a single node's value legible: show every (coefficient * upstream
 * deviation) term being summed, plus the local fault. This is the "show the
 * math" requirement — no hidden sliders.
 */
export function explainNode(
  model: SovModel,
  dev: Record<string, number>,
  variableId: string,
  inputs: Record<string, number> = {},
): NodeExplanation {
  const byId = variableById(model);
  const v = byId.get(variableId)!;
  const terms: PropagationTerm[] = [];
  if (v.kind === "KPC") {
    for (const link of model.links.filter((l) => l.targetId === variableId)) {
      const src = byId.get(link.sourceId)!;
      const sd = dev[link.sourceId] ?? 0;
      terms.push({
        sourceId: link.sourceId,
        sourceTag: src.tag,
        coefficient: link.coefficient,
        sourceDeviation: sd,
        product: link.coefficient * sd,
      });
    }
  }
  const localFault =
    v.kind === "KCC"
      ? inputs[`kcc:${variableId}`] ?? dev[variableId] ?? 0
      : inputs[`local:${variableId}`] ?? 0;
  return {
    variableId,
    tag: v.tag,
    kind: v.kind,
    localFault,
    terms,
    total: dev[variableId] ?? 0,
  };
}

// --- (1) PREDICT: virtual metrology / soft sensing ---------------------------

export interface PredictionTerm {
  sourceTag: string;
  coefficient: number;
  value: number; // measured-or-predicted upstream deviation actually used
  product: number;
  measured: boolean;
}

export interface Prediction {
  variableId: string;
  tag: string;
  predicted: number;
  terms: PredictionTerm[];
  /** True if every input the estimate leans on was actually measured. */
  fullyGrounded: boolean;
}

/**
 * Estimate downstream characteristics from upstream MEASUREMENTS before the
 * part reaches them. Measured variables are clamped to their observed value
 * (this captures their realized local fault); unmeasured KPCs are predicted
 * from their parents assuming their own local fault is zero in expectation;
 * unmeasured KCCs are assumed on-nominal. Returns a per-target term breakdown.
 */
export function predict(
  model: SovModel,
  measured: Record<string, number>,
  targetIds: string[],
): Prediction[] {
  const order = topoOrder(model);
  const parents = parentsOf(model);
  const byId = variableById(model);
  const est: Record<string, number> = {};
  const grounded: Record<string, boolean> = {};
  for (const id of order) {
    const v = byId.get(id)!;
    if (id in measured) {
      est[id] = measured[id];
      grounded[id] = true;
      continue;
    }
    if (v.kind === "KCC") {
      est[id] = 0;
      grounded[id] = false; // assumed on-nominal — an assumption, not a measurement
    } else {
      let sum = 0;
      let allGrounded = true;
      for (const link of parents.get(id) ?? []) {
        sum += link.coefficient * (est[link.sourceId] ?? 0);
        allGrounded = allGrounded && (grounded[link.sourceId] ?? false);
      }
      est[id] = sum;
      grounded[id] = allGrounded;
    }
  }
  return targetIds.map((id) => {
    const v = byId.get(id)!;
    const terms: PredictionTerm[] = (parents.get(id) ?? []).map((link) => {
      const src = byId.get(link.sourceId)!;
      const value = est[link.sourceId] ?? 0;
      return {
        sourceTag: src.tag,
        coefficient: link.coefficient,
        value,
        product: link.coefficient * value,
        measured: link.sourceId in measured,
      };
    });
    return {
      variableId: id,
      tag: v.tag,
      predicted: est[id] ?? 0,
      terms,
      fullyGrounded: grounded[id] ?? false,
    };
  });
}

// --- Fault signatures (columns of Gamma over the measured outputs) -----------

/** The signature of one fault source: how a unit of it shows up across the
 *  chosen measured outputs. This is one column of the fault-pattern matrix. */
export function signatureOf(
  model: SovModel,
  sourceKey: string,
  outputIds: string[],
): Vec {
  const dev = propagate(model, { [sourceKey]: 1 });
  return outputIds.map((id) => dev[id] ?? 0);
}

/** Fault-pattern matrix F: rows = measured outputs, columns = fault sources. */
export function faultPatternMatrix(
  model: SovModel,
  sources: FaultSource[],
  outputIds: string[],
): Mat {
  const cols = sources.map((s) => signatureOf(model, s.key, outputIds));
  // Transpose to rows = outputs.
  return outputIds.map((_, r) => cols.map((col) => col[r]));
}

// --- (2) DIAGNOSE: root cause by multivariate signature ----------------------

export interface DiagnosisHypothesis {
  source: FaultSource;
  /** Direction match in measurement space, |cos| in [0,1]. */
  patternMatch: number;
  /** Best-fit magnitude of this single source explaining the residual. */
  estimate: number;
  /** Fraction of residual energy this single source explains, in [0,1]. */
  explained: number;
}

export interface DiagnosisResult {
  /** Single-fault hypotheses ranked by pattern match then explained energy. */
  ranked: DiagnosisHypothesis[];
  /** Joint least-squares attribution across all sources at once. */
  attribution: { source: FaultSource; contribution: number }[];
  residualNorm: number;
}

/**
 * Given an observed residual across the measured outputs (the part NOT
 * explained by known/commanded inputs), rank the candidate fault sources.
 *
 * Single-fault view: project the residual onto each source's signature. A high
 * |cosine| means the residual points the same way that source would push the
 * measurements — and because a local fault and an upstream-propagated fault
 * have DIFFERENT signatures, this separates "broke here" from "drifted in".
 *
 * Joint view: least-squares decompose the residual across all sources at once.
 */
export function diagnose(
  model: SovModel,
  residual: Record<string, number>,
  outputIds: string[],
  sources: FaultSource[] = enumerateSources(model),
): DiagnosisResult {
  const r: Vec = outputIds.map((id) => residual[id] ?? 0);
  const rNorm = norm(r);

  const ranked: DiagnosisHypothesis[] = sources
    .map((source) => {
      const sig = signatureOf(model, source.key, outputIds);
      const sigNorm = norm(sig);
      const patternMatch = sigNorm < 1e-12 ? 0 : Math.abs(cosine(sig, r));
      // Best single-source magnitude = projection of r onto sig.
      const estimate =
        sigNorm < 1e-12 ? 0 : sig.reduce((s, x, i) => s + x * r[i], 0) / (sigNorm * sigNorm);
      // Residual energy explained by this one source.
      const fit = sig.map((x) => x * estimate);
      const fitNorm = norm(fit);
      const explained =
        rNorm < 1e-12 ? 0 : Math.min(1, fitNorm / rNorm) * patternMatch;
      return { source, patternMatch, estimate, explained };
    })
    .sort((a, b) => b.patternMatch - a.patternMatch || b.explained - a.explained);

  const F = faultPatternMatrix(model, sources, outputIds);
  const coeffs = leastSquares(F, r);
  const attribution = sources.map((source, i) => ({
    source,
    contribution: coeffs[i] ?? 0,
  }));

  return { ranked, attribution, residualNorm: rNorm };
}

// --- (2b) DIAGNOSABILITY: can we even tell these causes apart? ----------------

export interface AliasedPair {
  a: FaultSource;
  b: FaultSource;
  /** |cosine| of the two signatures; ~1 means indistinguishable. */
  similarity: number;
}

export interface DiagnosabilityReport {
  outputIds: string[];
  sourceCount: number;
  /** Numerical rank of the fault-pattern matrix. */
  rank: number;
  /** True iff every source has an independently identifiable signature. */
  fullyDiagnosable: boolean;
  /** Sources invisible to the current sensor set (zero signature). */
  unobservable: FaultSource[];
  /** Pairs whose signatures are (near) parallel and so cannot be separated. */
  aliasedPairs: AliasedPair[];
}

/**
 * Honest diagnosability analysis. Two fault sources are confounded when their
 * signature columns (restricted to the measured outputs) are linearly
 * dependent — you cannot attribute an observed pattern to one versus the other.
 * If the matrix is rank-deficient or a pair is parallel, the tool SAYS SO and
 * ties it to a sensing gap, rather than handing back a falsely confident cause.
 * (Ding/Shi/Zhou diagnosability; Apley/Shi variation-pattern identification.)
 */
export function diagnosability(
  model: SovModel,
  outputIds: string[],
  sources: FaultSource[] = enumerateSources(model),
  aliasTol = 0.999,
): DiagnosabilityReport {
  const sigs = sources.map((s) => signatureOf(model, s.key, outputIds));
  const unobservable = sources.filter((_, i) => norm(sigs[i]) < 1e-9);

  const aliasedPairs: AliasedPair[] = [];
  for (let i = 0; i < sources.length; i++) {
    if (norm(sigs[i]) < 1e-9) continue;
    for (let j = i + 1; j < sources.length; j++) {
      if (norm(sigs[j]) < 1e-9) continue;
      const sim = Math.abs(cosine(sigs[i], sigs[j]));
      if (sim >= aliasTol)
        aliasedPairs.push({ a: sources[i], b: sources[j], similarity: sim });
    }
  }

  const F = faultPatternMatrix(model, sources, outputIds);
  const rk = rank(F);
  return {
    outputIds,
    sourceCount: sources.length,
    rank: rk,
    fullyDiagnosable: rk === sources.length && unobservable.length === 0,
    unobservable,
    aliasedPairs,
  };
}

// --- (3) COMPENSATE: model-based feed-forward --------------------------------

export interface CompensationResult {
  compensator: FaultSource;
  targetId: string;
  /** Predicted target deviation BEFORE compensation. */
  predictedBefore: number;
  /** Gain from the compensator to the target (signature value). */
  gain: number;
  /** The adjustment to apply to the compensator to cancel the deviation. */
  adjustment: number;
  /** Predicted residual at the target AFTER applying the adjustment (~0). */
  residualAfter: number;
  feasible: boolean;
  reason?: string;
}

/**
 * Compute the adjustment to a chosen compensator (a KCC setpoint, usually a
 * downstream "trim" knob) that cancels a predicted deviation at the target:
 *
 *     adjustment = - predictedDeviation_target / gain(compensator -> target)
 *
 * This is feed-forward driven by the SoV, not "recenter when out of control."
 * The residual after applying the adjustment should be ~0. If the compensator
 * has no path to the target (gain ~ 0) it cannot cancel anything and we say so.
 */
export function compensate(
  model: SovModel,
  predictedDeviation: number,
  compensatorKey: string,
  targetId: string,
): CompensationResult {
  const sources = enumerateSources(model);
  const compensator =
    sources.find((s) => s.key === compensatorKey) ?? {
      key: compensatorKey,
      kind: "kcc-setpoint" as const,
      variableId: sourceKeyToVariableId(compensatorKey),
      label: compensatorKey,
    };
  const gain = signatureOf(model, compensatorKey, [targetId])[0] ?? 0;
  if (Math.abs(gain) < 1e-9) {
    return {
      compensator,
      targetId,
      predictedBefore: predictedDeviation,
      gain,
      adjustment: 0,
      residualAfter: predictedDeviation,
      feasible: false,
      reason: "Compensator has no effect on the target (no propagation path).",
    };
  }
  const adjustment = -predictedDeviation / gain;
  const residualAfter = predictedDeviation + gain * adjustment;
  return {
    compensator,
    targetId,
    predictedBefore: predictedDeviation,
    gain,
    adjustment,
    residualAfter,
    feasible: true,
  };
}

// --- Variance propagation (drives the contribution Pareto) -------------------

export interface VarianceContribution {
  source: FaultSource;
  sigma: number; // source 1-sigma
  gain: number; // cumulative gain to the target
  variance: number; // (gain * sigma)^2
  percent: number;
}

/**
 * Decompose the predicted variance of a target KPC into independent source
 * contributions: Var(target) = sum_s (gain_{s->target} * sigma_s)^2, assuming
 * independent sources. This is Sigma_y = Gamma Sigma_u Gamma^T on the diagonal,
 * and it is what makes a *model-based* Pareto (which knob actually drives the
 * output) rather than a defect tally.
 */
export function varianceContributions(
  model: SovModel,
  targetId: string,
): { total: number; contributions: VarianceContribution[] } {
  const byId = variableById(model);
  const sources = enumerateSources(model);
  const raw = sources.map((source) => {
    const gain = signatureOf(model, source.key, [targetId])[0] ?? 0;
    const v = byId.get(source.variableId)!;
    const sigma = v.localSigma;
    const variance = (gain * sigma) ** 2;
    return { source, sigma, gain, variance };
  });
  const total = raw.reduce((s, c) => s + c.variance, 0);
  const contributions: VarianceContribution[] = raw
    .map((c) => ({ ...c, percent: total < 1e-18 ? 0 : (100 * c.variance) / total }))
    .filter((c) => c.variance > 0)
    .sort((a, b) => b.variance - a.variance);
  return { total, contributions };
}
