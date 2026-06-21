import { useMemo } from "react";
import { useStore } from "../state/store";
import {
  diagnose,
  diagnosability,
  enumerateSources,
  signatureOf,
  propagate,
  AliasedPair,
  DiagnosisResult,
  DiagnosabilityReport,
} from "../domain/sov";
import { cosine } from "../domain/linalg";
import { SovModel } from "../domain/types";

export interface DiagnosisModel {
  result: DiagnosisResult;
  report: DiagnosabilityReport;
  residual: Record<string, number>;
  injectedKeys: string[];
}

export function useDiagnosis(): DiagnosisModel {
  const { state } = useStore();
  const { model, scenario } = state;
  return useMemo(() => {
    const trueDev = (() => {
      try { return propagate(model, scenario.injected); } catch { return {}; }
    })();
    const sensors = scenario.sensorSet.filter((id) => model.variables.some((v) => v.id === id));
    const residual = Object.fromEntries(sensors.map((id) => [id, trueDev[id] ?? 0]));
    const sources = enumerateSources(model);
    const result = diagnose(model, residual, sensors, sources);
    const report = diagnosability(model, sensors, sources);
    return { result, report, residual, injectedKeys: Object.keys(scenario.injected) };
  }, [model, scenario.injected, scenario.sensorSet]);
}

/**
 * For an aliased pair, find a sensor that would break the confound: scan every
 * variable not currently instrumented and return the first whose addition drops
 * the two signatures' cosine below the alias threshold. Including KCCs as
 * candidates captures the "instrument the input directly" answer when a KCC's
 * only path is through one KPC. Returns null if nothing helps.
 */
export function suggestSensorForPair(
  model: SovModel,
  pair: AliasedPair,
  currentSensors: string[],
  aliasTol = 0.999,
): { id: string; tag: string; isKcc: boolean } | null {
  const candidates = model.variables.filter((v) => !currentSensors.includes(v.id));
  let best: { id: string; tag: string; isKcc: boolean; cos: number } | null = null;
  for (const cand of candidates) {
    const outs = [...currentSensors, cand.id];
    const sa = signatureOf(model, pair.a.key, outs);
    const sb = signatureOf(model, pair.b.key, outs);
    const c = Math.abs(cosine(sa, sb));
    if (c < aliasTol && (!best || c < best.cos)) {
      best = { id: cand.id, tag: cand.tag, isKcc: cand.kind === "KCC", cos: c };
    }
  }
  return best ? { id: best.id, tag: best.tag, isKcc: best.isKcc } : null;
}
