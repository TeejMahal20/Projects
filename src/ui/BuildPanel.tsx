import { useStore } from "../state/store";
import { batteryFailureModes } from "../data/batteryLine";
import { validateModel } from "../domain/validation";
import { explainNode } from "../domain/sov";
import { actionPriority } from "../domain/stats";
import { ProcessVariable, CoefficientProvenance } from "../domain/types";
import { useTrueDeviations } from "./selectors";
import { fmt, signed } from "./format";
import { useMemo } from "react";

const PROVS: CoefficientProvenance[] = ["physics", "regression", "estimate", "simulation"];

export function BuildPanel() {
  const { state, dispatch } = useStore();
  const { model, selectedId } = state;
  const issues = useMemo(() => validateModel(model), [model]);
  const v = model.variables.find((x) => x.id === selectedId);

  return (
    <div className="panel">
      <h2>Map the Stream of Variation</h2>
      <p className="lead">
        Place each variable as a <b>KCC</b> (a process input you set) or <b>KPC</b> (a part feature you
        measure), then draw how variation propagates downstream. Only a KPC can be the driven end of a
        link — the engine enforces it. Drag to arrange; drag a node's right handle to a KPC to connect.
      </p>

      {issues.length > 0 && (
        <div className="card tight">
          <h3 style={{ marginTop: 0 }}>Model checks</h3>
          {issues.map((iss, i) => (
            <div key={i} className="gate" style={{ borderBottom: i === issues.length - 1 ? "none" : undefined }}>
              <span className={`dot ${iss.severity === "error" ? "fail" : "warn"}`} />
              <div><div className="gdetail" style={{ color: "var(--ink)" }}>{iss.message}</div></div>
            </div>
          ))}
        </div>
      )}
      {issues.length === 0 && <div className="banner good">No structural issues. KCC/KPC roles are consistent and the graph is acyclic.</div>}

      <button className="small" onClick={() => addVariable(dispatch, model.variables.length)}>+ Add variable</button>

      {!v && <p className="muted" style={{ marginTop: 16 }}>Select a node to inspect and edit it.</p>}

      {v && <VariableEditor v={v} />}
    </div>
  );
}

function VariableEditor({ v }: { v: ProcessVariable }) {
  const { state, dispatch } = useStore();
  const { model } = state;
  const incoming = model.links.filter((l) => l.targetId === v.id);
  const exp = explainNode(model, useTrueDeviations(), v.id, state.scenario.injected);
  const stationModes = batteryFailureModes.filter((f) => f.stationId === v.stationId);
  const station = model.stations.find((s) => s.id === v.stationId);

  const update = (patch: Partial<ProcessVariable>) => dispatch({ type: "updateVariable", id: v.id, patch });

  return (
    <>
      <h3>{v.tag} · <span className="muted">{station?.name}</span></h3>
      <div className="card">
        <label className="field">
          <span className="lbl">Name</span>
          <input value={v.name} onChange={(e) => update({ name: e.target.value })} />
        </label>
        <div style={{ display: "flex", gap: 10 }}>
          <label className="field" style={{ flex: 1 }}>
            <span className="lbl">Kind</span>
            <select value={v.kind} onChange={(e) => update({ kind: e.target.value as "KCC" | "KPC" })}>
              <option value="KCC">KCC — input (cause)</option>
              <option value="KPC">KPC — measured (effect)</option>
            </select>
          </label>
          <label className="field" style={{ width: 90 }}>
            <span className="lbl">Unit</span>
            <input value={v.unit} onChange={(e) => update({ unit: e.target.value })} />
          </label>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <label className="field" style={{ flex: 1 }}>
            <span className="lbl">Nominal</span>
            <input type="number" value={v.nominal} onChange={(e) => update({ nominal: +e.target.value })} />
          </label>
          <label className="field" style={{ flex: 1 }}>
            <span className="lbl">Tolerance ±</span>
            <input type="number" value={v.tolerance} onChange={(e) => update({ tolerance: +e.target.value })} />
          </label>
          <label className="field" style={{ flex: 1 }}>
            <span className="lbl">Local σ</span>
            <input type="number" value={v.localSigma} onChange={(e) => update({ localSigma: +e.target.value })} />
          </label>
        </div>
        <button className="small" onClick={() => { if (confirm(`Delete ${v.tag}?`)) dispatch({ type: "removeVariable", id: v.id }); }}>
          Delete variable
        </button>
      </div>

      <h3>How {v.tag} is formed (simulated deviation)</h3>
      <div className="card">
        {v.kind === "KCC" ? (
          <div className="mathline">
            δ{v.tag} = <span className="term meas">{signed(exp.localFault)}</span>{" "}
            <span className="muted">(setpoint input — a KCC is a root cause)</span>
          </div>
        ) : (
          <div className="mathline">
            δ{v.tag} ={" "}
            {exp.terms.map((t, i) => (
              <span key={i}>
                <span className="coef">{fmt(t.coefficient)}</span>·δ{t.sourceTag}
                <span className="muted">(={signed(t.product)})</span>
                {i < exp.terms.length - 1 || exp.localFault !== 0 ? " + " : ""}
              </span>
            ))}
            {exp.localFault !== 0 && <span className="term meas">{signed(exp.localFault)} local</span>}
            {" = "}<b>{signed(exp.total)}</b> {v.unit}
          </div>
        )}
        <div className="footnote">Deviations from the active injected scenario. Coefficients are the edge values (∂target/∂source).</div>
      </div>

      {v.kind === "KPC" && incoming.length > 0 && (
        <>
          <h3>Incoming propagation coefficients</h3>
          <div className="card">
            {incoming.map((l) => {
              const src = model.variables.find((x) => x.id === l.sourceId)!;
              return (
                <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0" }}>
                  <span className="tagchip kpc" style={{ minWidth: 64 }}>{src.tag}</span>
                  <span className="muted">→</span>
                  <input type="number" style={{ width: 90 }} value={l.coefficient}
                    onChange={(e) => dispatch({ type: "updateLink", id: l.id, patch: { coefficient: +e.target.value } })} />
                  <select value={l.provenance} style={{ width: 120 }}
                    onChange={(e) => dispatch({ type: "updateLink", id: l.id, patch: { provenance: e.target.value as CoefficientProvenance } })}>
                    {PROVS.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
              );
            })}
            <div className="footnote">Structure is human-authored; coefficients are fit from physics/data and re-estimated on a cadence.</div>
          </div>
        </>
      )}

      {stationModes.length > 0 && (
        <>
          <h3>PFMEA at {station?.name}</h3>
          <div className="card tight">
            <table className="tbl">
              <thead><tr><th>Failure mode</th><th>S</th><th>O</th><th>D</th><th>AP</th></tr></thead>
              <tbody>
                {stationModes.map((f) => {
                  const ap = actionPriority(f.severity, f.occurrence, f.detection);
                  return (
                    <tr key={f.id}>
                      <td style={{ whiteSpace: "normal" }}>{f.failureMode}</td>
                      <td>{f.severity}</td><td>{f.occurrence}</td><td>{f.detection}</td>
                      <td><span className={`pill ${ap}`}>{ap}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="footnote">Action Priority (AIAG-VDA 2019) replaces RPN — Severity-dominant.</div>
          </div>
        </>
      )}
    </>
  );
}

function addVariable(dispatch: ReturnType<typeof useStore>["dispatch"], n: number) {
  const id = `V${Date.now()}`;
  const variable: ProcessVariable = {
    id, tag: `NEW${n}`, name: "New variable", kind: "KPC", stationId: "final",
    unit: "", nominal: 0, tolerance: 1, localSigma: 0.1,
    position: { x: 200 + (n % 5) * 60, y: 380 + (n % 3) * 40 },
  };
  dispatch({ type: "addVariable", variable });
}
