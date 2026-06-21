import { describe, it, expect } from "vitest";
import { actionPriority, capability, capabilityVerdict, gaugeVerdict } from "./stats";
import { compensationGates, msaGate, capabilityGate } from "./gates";
import { validateModel, validateLink, hasErrors } from "./validation";
import { batteryLine, batteryFailureModes } from "../data/batteryLine";
import { ProcessVariable, SovModel } from "./types";

describe("capability (Cp / Cpk / ppm)", () => {
  it("computes a centered, capable process", () => {
    // USL/LSL = ±0.6 around nominal 12, sigma 0.1 -> Cp = 1.2/(6*0.1) = 2.0
    const cap = capability({ mean: 12, sigma: 0.1, usl: 12.6, lsl: 11.4 });
    expect(cap.cp).toBeCloseTo(2.0, 6);
    expect(cap.cpk).toBeCloseTo(2.0, 6);
    expect(cap.ppm).toBeLessThan(1);
  });
  it("penalizes Cpk for an off-center mean", () => {
    const cap = capability({ mean: 12.3, sigma: 0.1, usl: 12.6, lsl: 11.4 });
    expect(cap.cpk).toBeCloseTo(1.0, 6); // (12.6-12.3)/(3*0.1)
    expect(cap.cpk).toBeLessThan(cap.cp);
  });
  it("verdict honors the 1.33 floor", () => {
    expect(capabilityVerdict(1.4)).toBe("capable");
    expect(capabilityVerdict(1.1)).toBe("marginal");
    expect(capabilityVerdict(0.8)).toBe("incapable");
    expect(capabilityVerdict(1.5, 1.67)).toBe("marginal"); // safety-critical floor
  });
});

describe("gauge R&R verdict (AIAG MSA)", () => {
  it("bands %GRR and ndc", () => {
    expect(gaugeVerdict(8, 7)).toBe("acceptable");
    expect(gaugeVerdict(20, 5)).toBe("marginal");
    expect(gaugeVerdict(8, 4)).toBe("marginal"); // good GRR but ndc < 5
    expect(gaugeVerdict(35, 6)).toBe("unacceptable");
  });
});

describe("Action Priority (AIAG-VDA 2019, replaces RPN)", () => {
  it("is Severity-dominant: a rare, detectable safety risk is still elevated", () => {
    // RPN would be tiny (9*1*1=9); AP must not be Low for a severity-9 item that
    // is hard to detect.
    expect(actionPriority(9, 1, 8)).toBe("High");
  });
  it("keeps a low-severity nuisance Low even when frequent", () => {
    expect(actionPriority(2, 8, 5)).toBe("Low");
  });
  it("is monotonic in detection within a severity/occurrence band", () => {
    const lo = actionPriority(7, 4, 2);
    const hi = actionPriority(7, 4, 9);
    const order = { Low: 0, Medium: 1, High: 2 } as const;
    expect(order[hi]).toBeGreaterThanOrEqual(order[lo]);
  });
});

describe("MSA + capability gates on the real line", () => {
  it("passes a qualified gauge and flags the deliberately marginal one", () => {
    const coatW = batteryLine.variables.find((v) => v.id === "P_COATW")!;
    expect(msaGate(coatW).status).toBe("pass");
    const poro = batteryLine.variables.find((v) => v.id === "P_PORO")!; // ndc 4
    expect(msaGate(poro).status).toBe("warn");
  });
  it("capability gate compares Cpk to the floor", () => {
    const coatW = batteryLine.variables.find((v) => v.id === "P_COATW")!;
    const g = capabilityGate(coatW, { mean: coatW.nominal, sigma: 0.1 });
    expect(g.status).toBe("pass");
  });
});

describe("compensation gates: do not compensate a defect you should catch", () => {
  const target = batteryLine.variables.find((v) => v.id === "P_DENS")!;
  it("blocks compensation when the predicted part is out of tolerance", () => {
    const gates = compensationGates({
      model: batteryLine,
      target,
      predictedDeviation: target.tolerance * 1.5, // beyond spec -> a defect
      inputsMsaAcceptable: true,
      diagnosable: true,
      relatedFailureModes: [],
    });
    const inTol = gates.find((g) => g.id === "comp:in-tolerance")!;
    expect(inTol.status).toBe("fail");
  });
  it("warns when a safety-critical failure mode lives at the station", () => {
    const sealTarget = batteryLine.variables.find((v) => v.id === "P_SEALW")!;
    const sealModes = batteryFailureModes.filter((f) => f.stationId === "seal");
    const gates = compensationGates({
      model: batteryLine,
      target: sealTarget,
      predictedDeviation: 1,
      inputsMsaAcceptable: true,
      diagnosable: true,
      relatedFailureModes: sealModes,
    });
    expect(gates.find((g) => g.id === "comp:no-safety-mask")!.status).toBe("warn");
  });
  it("fails when a driving measurement is untrusted", () => {
    const gates = compensationGates({
      model: batteryLine,
      target,
      predictedDeviation: 0.01,
      inputsMsaAcceptable: false,
      diagnosable: true,
      relatedFailureModes: [],
    });
    expect(gates.find((g) => g.id === "comp:msa")!.status).toBe("fail");
  });
});

describe("KCC/KPC structural validation", () => {
  it("the example line is structurally valid", () => {
    expect(hasErrors(validateModel(batteryLine))).toBe(false);
  });
  it("rejects a link that drives a KCC", () => {
    const kcc = batteryLine.variables.find((v) => v.kind === "KCC")!;
    const kpc = batteryLine.variables.find((v) => v.kind === "KPC")!;
    expect(validateLink(kpc, kcc)?.code).toBe("KCC_DRIVEN");
  });
  it("flags a KCC that has an incoming link as an error", () => {
    const broken: SovModel = {
      ...batteryLine,
      links: [
        ...batteryLine.links,
        { id: "bad", sourceId: "P_COATW", targetId: "K_GAP", coefficient: 1, provenance: "estimate" },
      ],
    };
    const issues = validateModel(broken);
    expect(issues.some((i) => i.code === "KCC_DRIVEN")).toBe(true);
    expect(hasErrors(issues)).toBe(true);
  });
  it("flags a KPC with no cause as a warning", () => {
    const orphan: ProcessVariable = {
      id: "ORPH", tag: "ORPH", name: "orphan", kind: "KPC", stationId: "final",
      unit: "x", nominal: 0, tolerance: 1, localSigma: 1,
    };
    const model: SovModel = { ...batteryLine, variables: [...batteryLine.variables, orphan] };
    expect(validateModel(model).some((i) => i.code === "KPC_NO_CAUSE")).toBe(true);
  });
});
