import { useMemo } from "react";
import { useStore } from "../state/store";
import { propagate, enumerateSources, FaultSource } from "../domain/sov";
import { SovModel } from "../domain/types";

/** The simulated ground-truth deviation of every variable given injected faults. */
export function useTrueDeviations(): Record<string, number> {
  const { state } = useStore();
  return useMemo(() => {
    try {
      return propagate(state.model, state.scenario.injected);
    } catch {
      return {};
    }
  }, [state.model, state.scenario.injected]);
}

export function useSources(): FaultSource[] {
  const { state } = useStore();
  return useMemo(() => enumerateSources(state.model), [state.model]);
}

export function variableLabel(model: SovModel, id: string): string {
  const v = model.variables.find((x) => x.id === id);
  return v ? `${v.tag} — ${v.name}` : id;
}

export function specStatus(deviation: number, tolerance: number): "in" | "near" | "out" {
  const r = Math.abs(deviation) / tolerance;
  if (r > 1) return "out";
  if (r > 0.75) return "near";
  return "in";
}
