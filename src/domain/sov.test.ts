import { describe, it, expect } from "vitest";
import {
  compensate,
  diagnosability,
  diagnose,
  enumerateSources,
  predict,
  propagate,
  signatureOf,
  varianceContributions,
} from "./sov";
import { batteryLine } from "../data/batteryLine";
import { SovModel } from "./types";

// A tiny hand-checkable model so the arithmetic is obvious:
//
//   K1 --2--> A --3--> C
//   K2 --5--> B --7--> C
//
// C = 3*A + 7*B (+ local faults). A = 2*K1, B = 5*K2.
function toyModel(): SovModel {
  const mk = (id: string, kind: "KCC" | "KPC") => ({
    id, tag: id, name: id, kind, stationId: "s", unit: "u",
    nominal: 0, tolerance: 1, localSigma: 1,
  });
  return {
    id: "toy", name: "toy", description: "", stations: [{ id: "s", name: "s", order: 1 }],
    variables: [mk("K1", "KCC"), mk("K2", "KCC"), mk("A", "KPC"), mk("B", "KPC"), mk("C", "KPC")],
    links: [
      { id: "l1", sourceId: "K1", targetId: "A", coefficient: 2, provenance: "physics" },
      { id: "l2", sourceId: "K2", targetId: "B", coefficient: 5, provenance: "physics" },
      { id: "l3", sourceId: "A", targetId: "C", coefficient: 3, provenance: "physics" },
      { id: "l4", sourceId: "B", targetId: "C", coefficient: 7, provenance: "physics" },
    ],
  };
}

describe("propagate (forward variation flow)", () => {
  it("composes coefficients along paths", () => {
    const dev = propagate(toyModel(), { "kcc:K1": 1, "kcc:K2": 1 });
    expect(dev.A).toBe(2);
    expect(dev.B).toBe(5);
    // C = 3*A + 7*B = 3*2 + 7*5 = 41
    expect(dev.C).toBe(41);
  });

  it("adds a local fault at the node where it occurs", () => {
    const dev = propagate(toyModel(), { "local:A": 4 });
    expect(dev.A).toBe(4);
    // C = 3*A + 7*B = 12
    expect(dev.C).toBe(12);
  });
});

describe("predict (virtual metrology / soft sensing)", () => {
  it("estimates a downstream KPC from upstream measurements before final test", () => {
    // Measure A and B; predict C without measuring it.
    const [c] = predict(toyModel(), { A: 2, B: 5 }, ["C"]);
    expect(c.predicted).toBe(41);
    expect(c.fullyGrounded).toBe(true);
    // The term breakdown is the "show the math" view.
    expect(c.terms.map((t) => t.product)).toEqual([6, 35]);
  });

  it("flags a prediction that leans on an unmeasured (assumed-nominal) input", () => {
    // Only A measured; B unmeasured -> assumed 0, prediction not fully grounded.
    const [c] = predict(toyModel(), { A: 2 }, ["C"]);
    expect(c.predicted).toBe(6); // 3*2 + 7*0
    expect(c.fullyGrounded).toBe(false);
  });

  it("predicts capacity on the real battery line from upstream coat weight", () => {
    // P_CAP = 55*P_COATW + 1.5*P_PORO + 0.5*K_FCUR. Measure all three upstream.
    const [cap] = predict(
      batteryLine,
      { P_COATW: -0.2, P_PORO: 1.0, K_FCUR: 0 },
      ["P_CAP"],
    );
    // 55*(-0.2) + 1.5*(1.0) + 0.5*0 = -11 + 1.5 = -9.5 mAh
    expect(cap.predicted).toBeCloseTo(-9.5, 6);
  });
});

describe("diagnose (separating a local fault from upstream-propagated variation)", () => {
  // The two cause types this MUST tell apart: a fault that arose AT the calender
  // station (local:P_DENS) vs variation that PROPAGATED IN from upstream coating
  // (a coat-weight / thickness drift). That separation is the IPQI move.
  it("pins a calender-station fault and rejects an upstream coating drift", () => {
    const outputs = ["P_DENS", "P_PORO", "P_CAP", "P_ESR"];
    const dev = propagate(batteryLine, { "local:P_DENS": 0.05 });
    const residual = Object.fromEntries(outputs.map((id) => [id, dev[id]]));
    const result = diagnose(batteryLine, residual, outputs);

    // The best match is a calender-station source (the local density fault is
    // aliased with the roll-temperature knob — see the diagnosability test).
    const top = result.ranked[0];
    expect(["P_DENS", "K_RTMP"]).toContain(top.source.variableId);
    expect(top.patternMatch).toBeCloseTo(1, 6);

    // The upstream coating cause leaves a DIFFERENT signature and matches worse.
    const coat = result.ranked.find((h) => h.source.variableId === "P_COATW")!;
    expect(coat.patternMatch).toBeLessThan(0.99);
  });

  it("joint attribution reconstructs the observed residual", () => {
    const outputs = ["P_DENS", "P_PORO", "P_CAP", "P_ESR", "P_FMASS"];
    const dev = propagate(batteryLine, { "local:P_DENS": 0.05 });
    const residual = Object.fromEntries(outputs.map((id) => [id, dev[id]]));
    const sources = enumerateSources(batteryLine);
    const { attribution } = diagnose(batteryLine, residual, outputs, sources);
    // Propagate the attributed causes back through the model and confirm they
    // reproduce the measured residual (a robust check that does not depend on
    // how the aliased calender sources split the blame).
    const reconstructed = propagate(
      batteryLine,
      Object.fromEntries(attribution.map((a) => [a.source.key, a.contribution])),
    );
    for (const id of outputs)
      expect(reconstructed[id]).toBeCloseTo(residual[id], 6);
  });
});

describe("diagnosability (honest read on aliasing / sensing gaps)", () => {
  it("flags a KCC whose only path is through one KPC as aliased with that KPC's local fault", () => {
    // K_WELD acts ONLY through P_WRES, so its setpoint drift is confounded with
    // a P_WRES local fault no matter what is measured downstream.
    const outputs = ["P_WRES", "P_ESR"];
    const report = diagnosability(batteryLine, outputs);
    const pair = report.aliasedPairs.find(
      (p) =>
        (p.a.key === "kcc:K_WELD" && p.b.key === "local:P_WRES") ||
        (p.b.key === "kcc:K_WELD" && p.a.key === "local:P_WRES"),
    );
    expect(pair).toBeTruthy();
    expect(pair!.similarity).toBeCloseTo(1, 6);
  });

  it("reports sources that are invisible to the chosen sensor set", () => {
    // Measure only P_CAP. A weld local fault (P_WRES) never reaches P_CAP, so it
    // is unobservable from this single sensor.
    const report = diagnosability(batteryLine, ["P_CAP"]);
    expect(report.unobservable.some((s) => s.key === "local:P_WRES")).toBe(true);
    expect(report.fullyDiagnosable).toBe(false);
  });

  it("two faults that share the only sensor become separable once a second sensor is added", () => {
    // With only P_ESR, a weld drift and a density fault both show up there.
    const oneSensor = diagnosability(batteryLine, ["P_ESR"]);
    // Adding the upstream P_WRES and P_DENS sensors raises the achievable rank.
    const moreSensors = diagnosability(batteryLine, ["P_ESR", "P_WRES", "P_DENS"]);
    expect(moreSensors.rank).toBeGreaterThan(oneSensor.rank);
  });
});

describe("compensate (model-based feed-forward drives residual to zero)", () => {
  it("cancels a predicted density deviation by trimming the calender roll gap", () => {
    // Incoming coating runs thick: P_THK +5 µm. Predict the density deviation.
    const [dens] = predict(batteryLine, { P_THK: 5 }, ["P_DENS"]);
    // P_THK -> P_DENS coeff 0.004, so predicted +0.02 g/cc.
    expect(dens.predicted).toBeCloseTo(0.02, 6);
    // Compensate with the roll gap (K_RGAP -> P_DENS, coeff -0.006).
    const comp = compensate(batteryLine, dens.predicted, "kcc:K_RGAP", "P_DENS");
    expect(comp.feasible).toBe(true);
    // adjustment = -0.02 / -0.006 = +3.333 µm of gap.
    expect(comp.adjustment).toBeCloseTo(0.02 / 0.006, 6);
    // Applying it drives the residual to ~0.
    expect(Math.abs(comp.residualAfter)).toBeLessThan(1e-9);
  });

  it("refuses to compensate when the chosen knob has no path to the target", () => {
    // K_FCUR (formation) has no effect on electrode density.
    const comp = compensate(batteryLine, 0.02, "kcc:K_FCUR", "P_DENS");
    expect(comp.feasible).toBe(false);
    expect(comp.residualAfter).toBe(0.02);
  });
});

describe("variance contributions (model-based Pareto)", () => {
  it("reveals slurry solids — an upstream KCC — as the dominant capacity driver", () => {
    // A genuine SoV insight: charting capacity alone would point at the coater,
    // but propagating variance shows the slurry solids fraction (K_SOL) drives
    // more delivered-capacity variation than the coat-weight KPC itself.
    const { contributions } = varianceContributions(batteryLine, "P_CAP");
    expect(contributions[0].source.variableId).toBe("K_SOL");
    const coatRank = contributions.findIndex((c) => c.source.variableId === "P_COATW");
    const solRank = contributions.findIndex((c) => c.source.variableId === "K_SOL");
    expect(solRank).toBeLessThan(coatRank);
    const pctSum = contributions.reduce((s, c) => s + c.percent, 0);
    expect(pctSum).toBeCloseTo(100, 3);
  });

  it("signatureOf matches a direct propagate of a unit source", () => {
    const sig = signatureOf(batteryLine, "kcc:K_GAP", ["P_CAP", "P_ESR"]);
    const dev = propagate(batteryLine, { "kcc:K_GAP": 1 });
    expect(sig).toEqual([dev.P_CAP, dev.P_ESR]);
  });

  it("enumerates one source per KCC and per KPC", () => {
    const sources = enumerateSources(batteryLine);
    const kccCount = batteryLine.variables.filter((v) => v.kind === "KCC").length;
    const kpcCount = batteryLine.variables.filter((v) => v.kind === "KPC").length;
    expect(sources.length).toBe(kccCount + kpcCount);
  });
});
