import { useMemo } from "react";
import { Mode, useStore } from "./state/store";
import { Canvas, Highlight, Badges } from "./ui/Canvas";
import { BuildPanel } from "./ui/BuildPanel";
import { MeasurePanel } from "./ui/MeasurePanel";
import { PredictPanel } from "./ui/PredictPanel";
import { DiagnosePanel } from "./ui/DiagnosePanel";
import { CompensatePanel } from "./ui/CompensatePanel";
import { ControlPanel } from "./ui/ControlPanel";
import { msaGate, overallStatus, revalidationGate } from "./domain/gates";
import { sourceKeyToVariableId } from "./domain/sov";
import { signed } from "./ui/format";

const PHASES: { mode: Mode; dm: string; nm: string }[] = [
  { mode: "build", dm: "Define", nm: "Map SoV" },
  { mode: "measure", dm: "Measure", nm: "Qualify" },
  { mode: "predict", dm: "Analyze", nm: "Predict" },
  { mode: "diagnose", dm: "Analyze", nm: "Diagnose" },
  { mode: "compensate", dm: "Improve", nm: "Compensate" },
  { mode: "control", dm: "Control", nm: "Control" },
];

export function App() {
  const { state, dispatch } = useStore();
  const { model, mode, scenario } = state;

  const { highlight, badges } = useMemo<{ highlight: Highlight; badges: Badges }>(() => {
    const hl: Highlight = {};
    const bd: Badges = {};
    const injectedVarIds = Object.keys(scenario.injected).map(sourceKeyToVariableId);
    if (mode === "predict") {
      for (const id of scenario.measuredUpstream) hl[id] = "measured";
      hl[scenario.targetId] = "target";
    } else if (mode === "diagnose") {
      for (const id of scenario.sensorSet) hl[id] = "sensor";
      for (const id of injectedVarIds) { hl[id] = "suspect"; bd[id] = { text: "fault", color: "var(--bad)" }; }
    } else if (mode === "compensate") {
      hl[sourceKeyToVariableId(scenario.compensatorKey)] = "comp";
      hl[scenario.targetId] = "target";
      for (const id of injectedVarIds) bd[id] = { text: "fault", color: "var(--bad)" };
    }
    return { highlight: hl, badges: bd };
  }, [mode, scenario]);

  const gaugePhase = overallStatus(model.variables.filter((v) => v.kind === "KPC" || v.msa).map((v) => msaGate(v)));
  const controlPhase = revalidationGate(model).status;
  const phaseStatus: Partial<Record<Mode, string>> = { measure: gaugePhase, control: controlPhase };

  return (
    <div className="app">
      <div className="topbar">
        <div className="brand">
          <h1>IPQI Workbench</h1>
          <span className="sub">Stream-of-Variation · {model.name}</span>
        </div>
        <div className="ribbon">
          {PHASES.map((p, i) => (
            <div key={p.mode} className={`phase ${mode === p.mode ? "active" : ""}`} onClick={() => dispatch({ type: "setMode", mode: p.mode })}>
              <span className="dm">{i + 1}. {p.dm}</span>
              <span className="nm">
                {p.nm}
                {phaseStatus[p.mode] && (
                  <span className="gate" style={{ marginLeft: 6, color: dotColor(phaseStatus[p.mode]!) }}>●</span>
                )}
              </span>
            </div>
          ))}
        </div>
        <div className="spacer" />
        <span className="sub" style={{ marginRight: 8 }}>
          {Object.keys(scenario.injected).length > 0
            ? `sim: ${Object.entries(scenario.injected).map(([k, v]) => `${k.split(":")[1]} ${signed(v as number, 2)}`).join(", ")}`
            : "sim: line on-nominal"}
        </span>
        <button className="ghost" onClick={() => dispatch({ type: "setMode", mode: "control" })}>Sources</button>
      </div>

      <div className="workspace">
        <div className="canvas-wrap">
          <Canvas highlight={highlight} badges={badges} />
        </div>
        <div className={`side ${mode === "measure" || mode === "control" ? "wide" : ""}`}>
          {mode === "build" && <BuildPanel />}
          {mode === "measure" && <MeasurePanel />}
          {mode === "predict" && <PredictPanel />}
          {mode === "diagnose" && <DiagnosePanel />}
          {mode === "compensate" && <CompensatePanel />}
          {mode === "control" && <ControlPanel />}
        </div>
      </div>
    </div>
  );
}

function dotColor(status: string): string {
  return status === "pass" ? "var(--good)" : status === "warn" ? "var(--warn)" : status === "fail" ? "var(--bad)" : "var(--na)";
}
