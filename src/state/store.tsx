import React, { createContext, useContext, useEffect, useMemo, useReducer } from "react";
import { PropagationLink, ProcessVariable, SovModel } from "../domain/types";
import { batteryLine } from "../data/batteryLine";

export type Mode = "build" | "measure" | "predict" | "diagnose" | "compensate" | "control";

/**
 * A scenario is the simulated state of the line: a set of injected independent
 * fault inputs (ground truth), the variables currently instrumented as sensors,
 * and which variables are treated as "measured upstream" for prediction.
 */
export interface Scenario {
  /** Ground-truth independent fault inputs, keyed by source key. Simulation. */
  injected: Record<string, number>;
  /** Variable ids instrumented as the diagnosis sensor set. */
  sensorSet: string[];
  /** Variable ids treated as measured-upstream for the predict view. */
  measuredUpstream: string[];
  /** Prediction / compensation target variable id. */
  targetId: string;
  /** Chosen compensator source key. */
  compensatorKey: string;
}

export interface AppState {
  model: SovModel;
  selectedId: string | null;
  mode: Mode;
  scenario: Scenario;
}

type Action =
  | { type: "select"; id: string | null }
  | { type: "setMode"; mode: Mode }
  | { type: "moveVariable"; id: string; position: { x: number; y: number } }
  | { type: "updateVariable"; id: string; patch: Partial<ProcessVariable> }
  | { type: "addVariable"; variable: ProcessVariable }
  | { type: "addLink"; link: PropagationLink }
  | { type: "updateLink"; id: string; patch: Partial<PropagationLink> }
  | { type: "removeLink"; id: string }
  | { type: "removeVariable"; id: string }
  | { type: "setScenario"; patch: Partial<Scenario> }
  | { type: "setInjected"; key: string; value: number }
  | { type: "loadModel"; model: SovModel }
  | { type: "resetScenario" };

const STORAGE_KEY = "ipqi-workbench-v1";

function defaultScenario(model: SovModel): Scenario {
  const kpcs = model.variables.filter((v) => v.kind === "KPC");
  const outputs = kpcs.map((v) => v.id);
  const has = (id: string) => model.variables.some((v) => v.id === id);
  // Prefer the curated battery-line demo when present; otherwise derive a
  // sensible generic scenario so imported models still work.
  if (has("P_DENS") && has("P_CAP") && has("K_RGAP")) {
    return {
      injected: { "local:P_DENS": 0.05 }, // a local calender (density) drift
      sensorSet: outputs,
      measuredUpstream: ["P_COATW", "P_PORO", "K_FCUR"].filter(has),
      targetId: "P_CAP",
      compensatorKey: "kcc:K_RGAP",
    };
  }
  const hasOut = new Set(model.links.map((l) => l.sourceId));
  const terminal = kpcs.find((v) => !hasOut.has(v.id)) ?? kpcs[kpcs.length - 1];
  const targetId = terminal?.id ?? "";
  const parents = model.links.filter((l) => l.targetId === targetId).map((l) => l.sourceId);
  const firstKcc = model.variables.find((v) => v.kind === "KCC");
  return {
    injected: {},
    sensorSet: outputs,
    measuredUpstream: parents,
    targetId,
    compensatorKey: firstKcc ? `kcc:${firstKcc.id}` : "",
  };
}

function initialState(): AppState {
  const persisted = loadPersisted();
  if (persisted) return persisted;
  return {
    model: batteryLine,
    selectedId: "P_CAP",
    mode: "build",
    scenario: defaultScenario(batteryLine),
  };
}

function loadPersisted(): AppState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed.model?.variables) return null;
    return parsed;
  } catch {
    return null;
  }
}

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case "select":
      return { ...state, selectedId: action.id };
    case "setMode":
      return { ...state, mode: action.mode };
    case "moveVariable":
      return {
        ...state,
        model: mapVars(state.model, action.id, (v) => ({ ...v, position: action.position })),
      };
    case "updateVariable":
      return {
        ...state,
        model: mapVars(state.model, action.id, (v) => ({ ...v, ...action.patch })),
      };
    case "addVariable":
      return {
        ...state,
        model: { ...state.model, variables: [...state.model.variables, action.variable] },
        selectedId: action.variable.id,
      };
    case "removeVariable":
      return {
        ...state,
        selectedId: state.selectedId === action.id ? null : state.selectedId,
        model: {
          ...state.model,
          variables: state.model.variables.filter((v) => v.id !== action.id),
          links: state.model.links.filter(
            (l) => l.sourceId !== action.id && l.targetId !== action.id,
          ),
        },
      };
    case "addLink":
      return { ...state, model: { ...state.model, links: [...state.model.links, action.link] } };
    case "updateLink":
      return {
        ...state,
        model: {
          ...state.model,
          links: state.model.links.map((l) =>
            l.id === action.id ? { ...l, ...action.patch } : l,
          ),
        },
      };
    case "removeLink":
      return {
        ...state,
        model: { ...state.model, links: state.model.links.filter((l) => l.id !== action.id) },
      };
    case "setScenario":
      return { ...state, scenario: { ...state.scenario, ...action.patch } };
    case "setInjected": {
      const injected = { ...state.scenario.injected };
      if (action.value === 0) delete injected[action.key];
      else injected[action.key] = action.value;
      return { ...state, scenario: { ...state.scenario, injected } };
    }
    case "loadModel":
      return {
        ...state,
        model: action.model,
        selectedId: null,
        scenario: defaultScenario(action.model),
      };
    case "resetScenario":
      return { ...state, scenario: defaultScenario(state.model) };
    default:
      return state;
  }
}

function mapVars(model: SovModel, id: string, fn: (v: ProcessVariable) => ProcessVariable): SovModel {
  return { ...model, variables: model.variables.map((v) => (v.id === id ? fn(v) : v)) };
}

interface StoreValue {
  state: AppState;
  dispatch: React.Dispatch<Action>;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage may be unavailable; the app still works in-memory */
    }
  }, [state]);

  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreValue {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useStore must be used within StoreProvider");
  return ctx;
}
