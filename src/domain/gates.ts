// ---------------------------------------------------------------------------
// Production gates. IPQI rides on real quality apparatus, and some gates are
// non-negotiable — the tool makes them visible and hard to skip:
//
//   * Measurement-system acceptance (MSA) before you trust ANY number.
//   * Capability before you call a characteristic controlled.
//   * "Do not compensate a defect you should catch" — feed-forward is for
//     in-tolerance variation, never a way to pass a nonconforming part or to
//     paper over a safety failure mode that must be contained/scrapped.
//   * Re-validation after the model (coefficients) or compensation logic changes.
//
// Each gate returns a status + the standard it rests on, so a reviewer can audit.
// ---------------------------------------------------------------------------

import { FailureMode, GaugeStudy, ProcessVariable, SovModel } from "./types";
import { capability, capabilityVerdict, gaugeVerdict } from "./stats";
import { DiagnosabilityReport } from "./sov";

export type GateStatus = "pass" | "warn" | "fail" | "na";

export interface GateResult {
  id: string;
  title: string;
  status: GateStatus;
  detail: string;
  basis: string; // the standard / methodology this gate rests on
}

// --- Measurement system acceptance ------------------------------------------

export function msaGate(variable: ProcessVariable): GateResult {
  const study: GaugeStudy | undefined = variable.msa;
  if (!study)
    return {
      id: `msa:${variable.id}`,
      title: `MSA — ${variable.tag}`,
      status: "fail",
      detail: `No gauge study on record for ${variable.tag}. You cannot trust a measurement whose gauge has not been qualified.`,
      basis: "AIAG MSA 4th ed.",
    };
  const v = gaugeVerdict(study.grrPercent, study.ndc);
  const status: GateStatus = v === "acceptable" ? "pass" : v === "marginal" ? "warn" : "fail";
  return {
    id: `msa:${variable.id}`,
    title: `MSA — ${variable.tag}`,
    status,
    detail: `%GRR ${study.grrPercent.toFixed(1)}% (basis: ${study.basis}), ndc ${study.ndc} → ${v}. ` +
      (v === "acceptable"
        ? "Gauge accepted."
        : v === "marginal"
          ? "Conditionally acceptable; justify based on importance/cost."
          : "Gauge must be improved before its readings drive any decision."),
    basis: "AIAG MSA 4th ed. (%GRR <10 accept, 10–30 marginal, >30 unacceptable; ndc ≥ 5)",
  };
}

// --- Capability --------------------------------------------------------------

export interface CapabilityObservation {
  variableId?: string;
  mean: number;
  sigma: number;
  requirement?: number; // Cpk floor; default 1.33
}

export function capabilityGate(
  variable: ProcessVariable,
  obs: CapabilityObservation,
): GateResult {
  const usl = variable.nominal + variable.tolerance;
  const lsl = variable.nominal - variable.tolerance;
  const cap = capability({ mean: obs.mean, sigma: obs.sigma, usl, lsl });
  const req = obs.requirement ?? 1.33;
  const verdict = capabilityVerdict(cap.cpk, req);
  const status: GateStatus = verdict === "capable" ? "pass" : verdict === "marginal" ? "warn" : "fail";
  return {
    id: `cap:${variable.id}`,
    title: `Capability — ${variable.tag}`,
    status,
    detail: `Cpk ${cap.cpk.toFixed(2)} vs floor ${req.toFixed(2)} (Cp ${cap.cp.toFixed(2)}, ~${Math.round(cap.ppm)} ppm) → ${verdict}.`,
    basis: "AIAG SPC / process capability (Cpk ≥ 1.33 significant, ≥ 1.67 safety-critical)",
  };
}

// --- Do-not-compensate-a-defect ---------------------------------------------

export interface CompensationGateInput {
  model: SovModel;
  target: ProcessVariable;
  /** Predicted deviation at the target before compensation (engineering units). */
  predictedDeviation: number;
  /** Whether the prediction's measured inputs all have acceptable gauges. */
  inputsMsaAcceptable: boolean;
  /** Whether the cause being compensated is uniquely identifiable. */
  diagnosable: boolean;
  /** Failure modes attached to the target's station. */
  relatedFailureModes: FailureMode[];
  diagnosability?: DiagnosabilityReport;
}

/**
 * The ethical heart of feed-forward compensation. Returns the gates that decide
 * whether an automatic adjustment may be applied. Compensation is legitimate
 * only for in-tolerance variation whose cause is trusted and identified; it
 * must never pass a nonconforming part or substitute for catching a defect.
 */
export function compensationGates(input: CompensationGateInput): GateResult[] {
  const { target, predictedDeviation, relatedFailureModes } = input;
  const gates: GateResult[] = [];
  const tol = target.tolerance;
  const predictedOutOfSpec = Math.abs(predictedDeviation) > tol;

  // Gate A: the part must still be in-tolerance — never compensate a defect.
  gates.push({
    id: "comp:in-tolerance",
    title: "Predicted part is within tolerance",
    status: predictedOutOfSpec ? "fail" : "pass",
    detail: predictedOutOfSpec
      ? `Predicted ${target.tag} deviation ${predictedDeviation.toFixed(3)} exceeds ±${tol} tolerance. This is a DEFECT, not drift — contain/scrap and fix the cause. Do not compensate it away.`
      : `Predicted deviation ${predictedDeviation.toFixed(3)} is within ±${tol}; this is in-tolerance variation eligible for feed-forward.`,
    basis: "IPQI: compensation targets variation, inspection/containment catches defects (Shi 2023)",
  });

  // Gate B: don't compensate over a safety-critical failure mode that must be
  // detected and contained at this station.
  const safetyModes = relatedFailureModes.filter((f) => f.severity >= 9);
  gates.push({
    id: "comp:no-safety-mask",
    title: "Not masking a safety-critical failure mode",
    status: safetyModes.length > 0 ? "warn" : "pass",
    detail:
      safetyModes.length > 0
        ? `Station has ${safetyModes.length} severity-≥9 failure mode(s) (e.g. "${safetyModes[0].failureMode}"). Compensation may only re-center benign variation here; the detection/containment control for these modes must remain in force and be re-validated.`
        : "No safety-critical (severity ≥ 9) failure mode depends on this station's containment.",
    basis: "AIAG-VDA FMEA 2019: severity-driven Action Priority; safety controls are not optional",
  });

  // Gate C: you may only act on a measurement you trust.
  gates.push({
    id: "comp:msa",
    title: "Driving measurements have an accepted gauge",
    status: input.inputsMsaAcceptable ? "pass" : "fail",
    detail: input.inputsMsaAcceptable
      ? "All measured inputs feeding the prediction have acceptable gauge R&R."
      : "A measured input feeding this prediction lacks an acceptable gauge. An untrusted reading must not trigger an automatic adjustment.",
    basis: "AIAG MSA 4th ed.",
  });

  // Gate D: you must know the cause you're compensating (diagnosability).
  const aliased = input.diagnosability?.aliasedPairs.length ?? 0;
  gates.push({
    id: "comp:diagnosable",
    title: "Cause is uniquely identifiable",
    status: input.diagnosable && aliased === 0 ? "pass" : "warn",
    detail:
      input.diagnosable && aliased === 0
        ? "The compensated cause has a distinct signature given the current sensors."
        : `The cause may be confounded with another source given current sensing${aliased ? ` (${aliased} aliased pair(s))` : ""}. Compensating could chase the wrong knob — close the sensing gap first.`,
    basis: "Diagnosability ~ observability (Ding, Shi, Zhou 2002–2003)",
  });

  return gates;
}

// --- Re-validation -----------------------------------------------------------

export function revalidationGate(model: SovModel, maxAgeDays = 90): GateResult {
  if (!model.coefficientsFitAt)
    return {
      id: "reval:coeffs",
      title: "SoV coefficients validated",
      status: "warn",
      detail: "Coefficients have no recorded fit date. Structure is human-authored; coefficients must be fit from physics/data and dated.",
      basis: "IPQI: structure authored once, coefficients re-estimated on a cadence",
    };
  const ageDays = (Date.now() - new Date(model.coefficientsFitAt).getTime()) / 86_400_000;
  const status: GateStatus = ageDays > maxAgeDays ? "warn" : "pass";
  return {
    id: "reval:coeffs",
    title: "SoV coefficients validated",
    status,
    detail: `Coefficients last fit ${Math.round(ageDays)} day(s) ago${ageDays > maxAgeDays ? ` — past the ${maxAgeDays}-day re-fit cadence. Re-estimate before relying on feed-forward.` : "."}`,
    basis: "IPQI: coefficients re-estimated on a cadence (Shi 2023)",
  };
}

export function overallStatus(gates: GateResult[]): GateStatus {
  if (gates.some((g) => g.status === "fail")) return "fail";
  if (gates.some((g) => g.status === "warn")) return "warn";
  if (gates.every((g) => g.status === "na")) return "na";
  return "pass";
}
