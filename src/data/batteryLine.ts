// ---------------------------------------------------------------------------
// Example line: an implantable lithium battery cell line (the kind used in
// pacemakers / ICDs / neurostimulators). Multistage with a branching Stream of
// Variation and a sizeable, realistic defect Pareto (13 failure modes).
//
// This is a SIMULATION. The graph STRUCTURE (which KCC drives which KPC) is
// human-authored engineering knowledge; the COEFFICIENTS are placeholder values
// labelled by provenance (physics / regression / estimate / simulation) exactly
// as the build prompt's honesty note #4 requires. On a real line these would be
// physics-derived where a model exists and regression-fit otherwise, then
// re-estimated on a cadence. Signs and rough magnitudes are chosen to be
// physically sensible (e.g. tighter calender gap -> higher density -> lower
// porosity; more coat weight -> more capacity).
// ---------------------------------------------------------------------------

import { CoefficientProvenance, FailureMode, SovModel } from "../domain/types";

const phys = "physics" as CoefficientProvenance;
const regr = "regression" as CoefficientProvenance;
const est = "estimate" as CoefficientProvenance;

let linkSeq = 0;
let fmSeq = 0;
function link(
  sourceId: string,
  targetId: string,
  coefficient: number,
  provenance: CoefficientProvenance,
  notes?: string,
) {
  return { id: `L${++linkSeq}`, sourceId, targetId, coefficient, provenance, notes };
}

export const batteryLine: SovModel = {
  id: "implantable-cell-v1",
  name: "Implantable Li-cell line",
  description:
    "Coat → calender → wind → tab-weld → fill → laser-seal → formation → final test. " +
    "A branching Stream of Variation: coat weight and electrode density set downstream " +
    "capacity and ESR; seal width sets hermeticity; alignment sets short/self-discharge risk.",
  coefficientsFitAt: "2026-05-12T00:00:00.000Z",
  stations: [
    { id: "coat", name: "Electrode coating", order: 1 },
    { id: "cal", name: "Calendering", order: 2 },
    { id: "wind", name: "Winding / stacking", order: 3 },
    { id: "weld", name: "Tab welding", order: 4 },
    { id: "fill", name: "Electrolyte fill", order: 5 },
    { id: "seal", name: "Laser seal", order: 6 },
    { id: "form", name: "Formation", order: 7 },
    { id: "final", name: "Final test", order: 8 },
  ],
  variables: [
    // --- Coating -----------------------------------------------------------
    kcc("K_GAP", "Coating die gap", "coat", "µm", 200, 8, 2.0, { x: 40, y: 40 },
      { grrPercent: 7.5, ndc: 8, basis: "tolerance" }),
    kcc("K_SOL", "Slurry solids fraction", "coat", "%", 55, 2, 0.5, { x: 40, y: 140 },
      { grrPercent: 9.0, ndc: 6, basis: "tolerance" }),
    kcc("K_SPD", "Web speed", "coat", "m/min", 8, 0.5, 0.15, { x: 40, y: 240 },
      { grrPercent: 6.0, ndc: 9, basis: "tolerance" }),
    kpc("P_COATW", "Coat areal weight", "coat", "mg/cm²", 12, 0.6, 0.08, { x: 300, y: 70 },
      { grrPercent: 8.2, ndc: 7, basis: "tolerance" }),
    kpc("P_THK", "Coating thickness", "coat", "µm", 180, 10, 1.5, { x: 300, y: 200 },
      { grrPercent: 11.0, ndc: 5, basis: "tolerance" }),

    // --- Calendering -------------------------------------------------------
    kcc("K_RGAP", "Calender roll gap", "cal", "µm", 150, 5, 1.2, { x: 560, y: 40 },
      { grrPercent: 8.8, ndc: 6, basis: "tolerance" }),
    kcc("K_RTMP", "Calender roll temp", "cal", "°C", 60, 5, 1.0, { x: 560, y: 140 },
      { grrPercent: 12.5, ndc: 5, basis: "tolerance" }),
    kpc("P_DENS", "Electrode density", "cal", "g/cc", 3.2, 0.15, 0.02, { x: 820, y: 90 },
      { grrPercent: 9.5, ndc: 6, basis: "tolerance" }),
    kpc("P_PORO", "Electrode porosity", "cal", "%", 32, 3, 0.4, { x: 820, y: 220 },
      { grrPercent: 18.0, ndc: 4, basis: "tolerance" }), // marginal gauge on purpose

    // --- Winding -----------------------------------------------------------
    kcc("K_WTEN", "Winding tension", "wind", "N", 5, 0.6, 0.15, { x: 1080, y: 40 },
      { grrPercent: 10.5, ndc: 5, basis: "tolerance" }),
    kpc("P_ALIGN", "Electrode overhang", "wind", "mm", 0.10, 0.05, 0.008, { x: 1080, y: 180 },
      { grrPercent: 14.0, ndc: 5, basis: "tolerance" }),

    // --- Tab welding -------------------------------------------------------
    kcc("K_WELD", "Tab weld energy", "weld", "J", 12, 1.5, 0.4, { x: 1340, y: 40 },
      { grrPercent: 9.8, ndc: 6, basis: "tolerance" }),
    kpc("P_WRES", "Tab weld resistance", "weld", "mΩ", 2.5, 0.6, 0.08, { x: 1340, y: 170 },
      { grrPercent: 13.0, ndc: 5, basis: "tolerance" }),

    // --- Fill --------------------------------------------------------------
    kcc("K_FILL", "Electrolyte fill volume", "fill", "µL", 250, 12, 3.0, { x: 1600, y: 40 },
      { grrPercent: 7.0, ndc: 8, basis: "tolerance" }),
    kpc("P_FMASS", "Electrolyte fill mass", "fill", "mg", 300, 15, 2.0, { x: 1600, y: 170 },
      { grrPercent: 6.5, ndc: 9, basis: "tolerance" }),

    // --- Seal --------------------------------------------------------------
    kcc("K_LPWR", "Seal laser power", "seal", "W", 400, 25, 6.0, { x: 1860, y: 40 },
      { grrPercent: 8.0, ndc: 7, basis: "tolerance" }),
    kpc("P_SEALW", "Seal weld width", "seal", "µm", 180, 20, 3.0, { x: 1860, y: 160 },
      { grrPercent: 10.0, ndc: 5, basis: "tolerance" }),
    kpc("P_LEAK", "He leak rate", "seal", "1e-9 atm·cc/s", 5, 5, 0.6, { x: 2120, y: 240 },
      { grrPercent: 16.0, ndc: 4, basis: "tolerance" }),

    // --- Formation ---------------------------------------------------------
    kcc("K_FCUR", "Formation current", "form", "mA", 50, 4, 1.0, { x: 2120, y: 40 },
      { grrPercent: 5.5, ndc: 10, basis: "tolerance" }),

    // --- Final test (terminal KPCs) ---------------------------------------
    kpc("P_CAP", "Delivered capacity", "final", "mAh", 1000, 50, 4.0, { x: 2400, y: 60 },
      { grrPercent: 7.8, ndc: 8, basis: "tolerance" }),
    kpc("P_ESR", "Cell ESR", "final", "Ω", 0.18, 0.03, 0.004, { x: 2400, y: 180 },
      { grrPercent: 9.2, ndc: 6, basis: "tolerance" }),
    kpc("P_SDIS", "Self-discharge", "final", "%/yr", 1.0, 0.5, 0.06, { x: 2400, y: 300 },
      { grrPercent: 15.0, ndc: 5, basis: "tolerance" }),
  ],
  links: [
    // Coating: gap/solids/speed -> coat weight & thickness
    link("K_GAP", "P_COATW", 0.06, phys, "Wet film ~ gap; areal weight tracks it."),
    link("K_SOL", "P_COATW", 0.4, regr, "Higher solids → more dry mass per area."),
    link("K_SPD", "P_COATW", -0.5, regr, "Faster web → thinner wet film."),
    link("K_GAP", "P_THK", 0.85, phys, "Dry thickness ~ gap × (1 - shrinkage)."),
    link("K_SOL", "P_THK", 0.2, est),

    // Calendering: incoming thickness + roll gap/temp -> density -> porosity
    link("P_THK", "P_DENS", 0.004, phys, "Thicker incoming coat → higher post-calender density."),
    link("K_RGAP", "P_DENS", -0.006, phys, "Tighter roll gap → higher density."),
    link("K_RTMP", "P_DENS", 0.003, regr, "Warmer rolls → more compaction."),
    link("P_DENS", "P_PORO", -12, phys, "Porosity falls as density rises."),
    link("K_RGAP", "P_PORO", 0.05, est),

    // Winding: tension + thickness variation -> overhang
    link("K_WTEN", "P_ALIGN", 0.02, regr),
    link("P_THK", "P_ALIGN", 0.003, est, "Thickness variation perturbs overhang."),

    // Weld: energy -> weld resistance (KCC acts ONLY through P_WRES — aliased)
    link("K_WELD", "P_WRES", -0.15, phys, "More energy → lower joint resistance."),

    // Fill: volume + porosity -> electrolyte mass
    link("K_FILL", "P_FMASS", 1.2, phys, "Electrolyte density ≈ 1.2 mg/µL."),
    link("P_PORO", "P_FMASS", 0.8, regr, "More porosity absorbs more electrolyte."),

    // Seal: laser power -> seal width -> leak; small direct power->leak path
    link("K_LPWR", "P_SEALW", 0.4, phys),
    link("P_SEALW", "P_LEAK", -0.03, phys, "Wider seal → lower leak rate."),
    link("K_LPWR", "P_LEAK", -0.005, est),

    // Formation: current -> capacity & ESR
    link("K_FCUR", "P_CAP", 0.5, regr),
    link("K_FCUR", "P_ESR", -0.002, est),

    // Terminal capacity: active material (coat weight) + utilization (porosity)
    link("P_COATW", "P_CAP", 55, phys, "More active material → more capacity."),
    link("P_PORO", "P_CAP", 1.5, regr, "Better wetting/utilization within a window."),

    // Terminal ESR: density, porosity, weld resistance, electrolyte mass
    link("P_DENS", "P_ESR", -0.02, regr, "Denser electrode → lower ESR (to a point)."),
    link("P_PORO", "P_ESR", 0.0008, est),
    link("P_WRES", "P_ESR", 0.01, phys, "Joint resistance adds in series."),
    link("P_FMASS", "P_ESR", -0.0002, regr, "More electrolyte → lower ionic resistance."),

    // Terminal self-discharge: overhang (short risk) + leak (moisture ingress)
    link("P_ALIGN", "P_SDIS", 2.0, regr, "Overhang raises micro-short / self-discharge risk."),
    link("P_LEAK", "P_SDIS", 0.05, est, "Leak → moisture ingress → gassing/self-discharge."),
  ],
};

export const batteryFailureModes: FailureMode[] = [
  fm("coat", "Cathode coating", "Coat weight low", "Active material short → capacity low", "Die gap drift / pump starvation", 7, 4, 5, 1800, ["P_COATW", "P_CAP"]),
  fm("coat", "Cathode coating", "Streaks / agglomerates", "Local active-material voids → capacity loss", "Slurry dispersion / filtration", 6, 5, 6, 1200, ["P_COATW"]),
  fm("cal", "Calendering", "Over-calendering", "Density high → Li plating / safety risk", "Roll gap too tight", 8, 3, 6, 900, ["P_DENS", "P_ESR"]),
  fm("cal", "Calendering", "Under-calendering", "Porosity high → poor utilization", "Roll gap too open / cold rolls", 5, 4, 5, 700, ["P_PORO", "P_CAP"]),
  fm("wind", "Winding", "Electrode overhang / misalignment", "Internal short (SAFETY)", "Winding tension / web steering", 9, 2, 4, 400, ["P_ALIGN", "P_SDIS"]),
  fm("weld", "Tab welding", "Cold weld", "High joint resistance → high ESR / open", "Weld energy low", 7, 3, 5, 1100, ["P_WRES", "P_ESR"]),
  fm("weld", "Tab welding", "Spatter / burn-through", "Internal short (SAFETY)", "Weld energy high / focus", 9, 2, 5, 250, ["P_WRES"]),
  fm("fill", "Electrolyte fill", "Underfill", "Low capacity / high ESR", "Dosing pump short-shot", 6, 4, 4, 1500, ["P_FMASS", "P_ESR"]),
  fm("fill", "Electrolyte fill", "Overfill", "Swelling / leak path", "Dosing pump overshoot", 5, 3, 6, 600, ["P_FMASS"]),
  fm("seal", "Laser seal", "Seal porosity / weak seal", "Hermeticity fail (SAFETY)", "Laser power low / contamination", 9, 3, 3, 350, ["P_SEALW", "P_LEAK"]),
  fm("seal", "Laser seal", "Under-penetration (narrow seal)", "Leak / hermeticity marginal", "Focus / power", 8, 3, 4, 500, ["P_SEALW", "P_LEAK"]),
  fm("form", "Formation", "Undercharge", "Delivered capacity short", "Formation current / time", 6, 3, 5, 800, ["P_CAP"]),
  fm("final", "Final test", "Moisture ingress", "Elevated self-discharge / gassing", "Seal leak / dry-room excursion", 7, 2, 6, 300, ["P_LEAK", "P_SDIS"]),
];

// --- small builders ----------------------------------------------------------

function kcc(
  id: string, name: string, stationId: string, unit: string,
  nominal: number, tolerance: number, localSigma: number,
  position: { x: number; y: number },
  msa: SovModel["variables"][number]["msa"],
): SovModel["variables"][number] {
  return { id, tag: id, name, kind: "KCC", stationId, unit, nominal, tolerance, localSigma, position, msa };
}

function kpc(
  id: string, name: string, stationId: string, unit: string,
  nominal: number, tolerance: number, localSigma: number,
  position: { x: number; y: number },
  msa: SovModel["variables"][number]["msa"],
): SovModel["variables"][number] {
  return { id, tag: id, name, kind: "KPC", stationId, unit, nominal, tolerance, localSigma, position, msa };
}

function fm(
  stationId: string, item: string, failureMode: string, effect: string, cause: string,
  severity: number, occurrence: number, detection: number, defectPpm: number,
  relatedVariableIds: string[],
): FailureMode {
  return {
    id: `FM${++fmSeq}`, stationId, item, failureMode, effect, cause,
    severity, occurrence, detection, defectPpm, relatedVariableIds,
  };
}
