// ---------------------------------------------------------------------------
// Production-quality statistics: process capability (AIAG SPC / process
// capability conventions), gauge R&R interpretation (AIAG MSA 4th ed.), and
// AIAG-VDA 2019 Action Priority (which replaced the RPN = S*O*D score).
// These back the DMAIC gates in gates.ts. See NOTES.md for sources + the
// caveat that the numeric thresholds are industry convention, not ISO law.
// ---------------------------------------------------------------------------

// --- Process capability ------------------------------------------------------

export interface CapabilityInput {
  /** Process mean of the characteristic (absolute, in engineering units). */
  mean: number;
  /** Process standard deviation (1-sigma). */
  sigma: number;
  /** Upper / lower specification limits. */
  usl: number;
  lsl: number;
}

export interface Capability {
  cp: number;
  cpk: number;
  /** Estimated nonconforming parts-per-million (both tails), normal model. */
  ppm: number;
}

/** Standard normal CDF (Abramowitz & Stegun 7.1.26 erf approximation). */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-(z * z) / 2);
  const p =
    d *
    t *
    (0.319381530 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

/**
 * Cp (potential, ignores centering) and Cpk (accounts for centering). Using
 * "within"/short-term sigma yields Cp/Cpk; passing long-term sigma yields the
 * Pp/Ppk performance indices (same formulas, different sigma) — the caller
 * decides which sigma it feeds in.
 */
export function capability({ mean, sigma, usl, lsl }: CapabilityInput): Capability {
  if (sigma <= 0) return { cp: Infinity, cpk: Infinity, ppm: 0 };
  const cp = (usl - lsl) / (6 * sigma);
  const cpu = (usl - mean) / (3 * sigma);
  const cpl = (mean - lsl) / (3 * sigma);
  const cpk = Math.min(cpu, cpl);
  const ppm = (normalCdf((lsl - mean) / sigma) + (1 - normalCdf((usl - mean) / sigma))) * 1e6;
  return { cp, cpk, ppm };
}

export type CapabilityVerdict = "capable" | "marginal" | "incapable";

/**
 * Common automotive/IATF thresholds: Cpk >= 1.33 capable (significant
 * characteristics), >= 1.67 for safety-critical/special. Below 1.33 is not yet
 * capable. The required floor is per the customer's control plan — see NOTES.
 */
export function capabilityVerdict(cpk: number, requirement = 1.33): CapabilityVerdict {
  if (cpk >= requirement) return "capable";
  if (cpk >= 1.0) return "marginal";
  return "incapable";
}

// --- Gauge R&R (AIAG MSA 4th ed.) -------------------------------------------

export type GaugeVerdict = "acceptable" | "marginal" | "unacceptable";

/**
 * %GRR bands: < 10% acceptable, 10-30% marginal (conditionally acceptable
 * based on importance/cost), > 30% unacceptable. ndc >= 5 required for an
 * adequate number of distinct categories.
 */
export function gaugeVerdict(grrPercent: number, ndc: number): GaugeVerdict {
  if (grrPercent > 30 || ndc < 2) return "unacceptable";
  if (grrPercent >= 10 || ndc < 5) return "marginal";
  return "acceptable";
}

// --- AIAG-VDA 2019 Action Priority ------------------------------------------

export type ActionPriority = "High" | "Medium" | "Low";

/**
 * Action Priority (AP) per the AIAG-VDA 2019 FMEA Handbook, which REPLACED the
 * RPN = S*O*D score. AP is Severity-dominant, then Occurrence, then Detection:
 * a high-Severity item is prioritized even when Occurrence and Detection are
 * low (the failure RPN had, where low O*D could mask a Severity-10 risk).
 *
 * This implements the handbook's Severity-first banded logic. The handbook's
 * printed table is the authority for individual cells; this reproduces its
 * intent and monotonic structure (AP never decreases as S, O, or D rise).
 */
export function actionPriority(
  severity: number,
  occurrence: number,
  detection: number,
): ActionPriority {
  const S = clamp(severity);
  const O = clamp(occurrence);
  const D = clamp(detection);

  // Severity 9-10: safety / regulatory. Action almost always mandatory.
  if (S >= 9) {
    if (O >= 4) return "High";
    if (O >= 2) return D >= 5 ? "High" : "Medium";
    // O == 1
    if (D >= 7) return "High";
    return D >= 5 ? "Medium" : "Low";
  }

  // Severity 7-8: high effect.
  if (S >= 7) {
    if (O >= 6) return "High";
    if (O >= 4) return D >= 5 ? "High" : "Medium";
    if (O >= 2) return D >= 7 ? "High" : D >= 5 ? "Medium" : "Low";
    return D >= 7 ? "Medium" : "Low";
  }

  // Severity 4-6: moderate effect.
  if (S >= 4) {
    if (O >= 8) return D >= 5 ? "High" : "Medium";
    if (O >= 6) return D >= 7 ? "High" : D >= 5 ? "Medium" : "Low";
    if (O >= 4) return D >= 7 ? "Medium" : "Low";
    if (O >= 2) return D >= 9 ? "Medium" : "Low";
    return "Low";
  }

  // Severity 2-3: low effect.
  if (S >= 2) {
    if (O >= 8) return D >= 7 ? "Medium" : "Low";
    return "Low";
  }

  // Severity 1: no discernible effect.
  return "Low";
}

function clamp(x: number): number {
  return Math.max(1, Math.min(10, Math.round(x)));
}
