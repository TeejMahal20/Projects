import { useMemo, useRef, useState } from "react";
import { useStore } from "../state/store";
import { varianceContributions } from "../domain/sov";
import { revalidationGate, msaGate, overallStatus } from "../domain/gates";
import { actionPriority } from "../domain/stats";
import { gaugeVerdict } from "../domain/stats";
import { batteryFailureModes } from "../data/batteryLine";
import { citations } from "../data/citations";
import { SovModel } from "../domain/types";

export function ControlPanel() {
  const { state, dispatch } = useStore();
  const { model } = state;
  const fileRef = useRef<HTMLInputElement>(null);
  const [paretoTarget, setParetoTarget] = useState("P_CAP");

  const reval = revalidationGate(model);
  const gauges = model.variables.filter((v) => v.kind === "KPC" || v.msa);
  const gaugeStatus = overallStatus(gauges.map((v) => msaGate(v)));
  const acceptableGauges = gauges.filter((v) => v.msa && gaugeVerdict(v.msa.grrPercent, v.msa.ndc) === "acceptable").length;

  const defects = useMemo(() => [...batteryFailureModes].sort((a, b) => b.defectPpm - a.defectPpm), []);
  const maxPpm = defects[0]?.defectPpm ?? 1;
  const totalPpm = defects.reduce((s, d) => s + d.defectPpm, 0);

  const variance = useMemo(() => {
    const tgt = model.variables.find((v) => v.id === paretoTarget && v.kind === "KPC");
    if (!tgt) return null;
    return varianceContributions(model, paretoTarget);
  }, [model, paretoTarget]);
  const kpcs = model.variables.filter((v) => v.kind === "KPC");

  const exportModel = () => {
    const blob = new Blob([JSON.stringify(model, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${model.id || "sov-model"}.json`; a.click();
    URL.revokeObjectURL(url);
  };
  const importModel = (file: File) => {
    file.text().then((t) => {
      try {
        const m = JSON.parse(t) as SovModel;
        if (!m.variables || !m.links) throw new Error("not a model");
        dispatch({ type: "loadModel", model: m });
      } catch { alert("Could not parse that file as an SoV model."); }
    });
  };

  return (
    <div className="panel">
      <h2>Control — gates, drivers, provenance</h2>
      <p className="lead">
        The control view keeps the engagement honest: are the gates green, is the model fresh, and is the
        team working the drivers the SoV actually points at — not just the biggest defect tally?
      </p>

      <h3>Engagement gates</h3>
      <div className="card">
        <div className="gate">
          <span className={`dot ${gaugeStatus}`} />
          <div><div className="gtitle">Measurement systems qualified</div>
            <div className="gdetail">{acceptableGauges}/{gauges.length} instrumented characteristics have an acceptable gauge.</div>
            <div className="gbasis">AIAG MSA 4th ed.</div></div>
        </div>
        <div className="gate">
          <span className={`dot ${reval.status}`} />
          <div><div className="gtitle">{reval.title}</div>
            <div className="gdetail">{reval.detail}</div>
            <div className="gbasis">{reval.basis}</div></div>
        </div>
      </div>

      <h3>Defect Pareto (what is failing today)</h3>
      <div className="card tight">
        {defects.map((d) => {
          const ap = actionPriority(d.severity, d.occurrence, d.detection);
          return (
            <div key={d.id} style={{ padding: "5px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                <span>{d.failureMode} <span className="muted">· {d.item}</span></span>
                <span className="mono">{d.defectPpm} ppm <span className={`pill ${ap}`} style={{ marginLeft: 4 }}>{ap}</span></span>
              </div>
              <div className="bar"><span style={{ width: `${(100 * d.defectPpm) / maxPpm}%`, background: d.severity >= 9 ? "var(--bad)" : "var(--accent)" }} /></div>
            </div>
          );
        })}
        <div className="footnote">Total {totalPpm.toLocaleString()} ppm across {defects.length} modes · red bars = safety-critical (S ≥ 9). AP per AIAG-VDA 2019.</div>
      </div>

      <h3>Variance Pareto (what the SoV says drives a KPC)</h3>
      <select value={paretoTarget} onChange={(e) => setParetoTarget(e.target.value)}>
        {kpcs.map((v) => <option key={v.id} value={v.id}>{v.tag} — {v.name}</option>)}
      </select>
      {variance && (
        <div className="card tight" style={{ marginTop: 8 }}>
          {variance.contributions.slice(0, 8).map((c) => (
            <div key={c.source.key} style={{ padding: "5px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                <span>{c.source.label}</span>
                <span className="mono">{c.percent.toFixed(1)}%</span>
              </div>
              <div className="bar"><span style={{ width: `${c.percent}%`, background: c.source.kind === "kcc-setpoint" ? "var(--kcc)" : "var(--kpc)" }} /></div>
            </div>
          ))}
          <div className="footnote">
            Decomposes Var({paretoTarget}) into independent source contributions (gain·σ)². This is the insight SPC misses:
            the dominant driver is often an upstream knob, not the characteristic you chart.
          </div>
        </div>
      )}

      <h3>Model provenance &amp; persistence</h3>
      <div className="card">
        <div className="row"><span className="k">Coefficients last fit</span><span className="v">{model.coefficientsFitAt ? new Date(model.coefficientsFitAt).toLocaleDateString() : "—"}</span></div>
        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          <button className="small" onClick={exportModel}>export model JSON</button>
          <button className="small" onClick={() => fileRef.current?.click()}>import model JSON</button>
          <button className="small" onClick={() => { if (confirm("Reset to the example line? This discards local edits.")) { localStorage.removeItem("ipqi-workbench-v1"); location.reload(); } }}>reset to example</button>
          <input ref={fileRef} type="file" accept="application/json" style={{ display: "none" }}
            onChange={(e) => e.target.files?.[0] && importModel(e.target.files[0])} />
        </div>
        <div className="footnote">Edits autosave to this browser. Export/import moves a model between people; the JSON is the shareable artifact (a backend store can drop in behind the same interface).</div>
      </div>

      <h3>Sources</h3>
      <div className="card tight">
        {citations.map((c) => (
          <div key={c.id} style={{ padding: "7px 0", borderBottom: "1px solid var(--line)" }}>
            <div style={{ fontSize: 11.5 }}>{c.url ? <a className="src" href={c.url} target="_blank" rel="noreferrer">{c.ref}</a> : c.ref}</div>
            <div className="footnote" style={{ marginTop: 2 }}>{c.supports}</div>
          </div>
        ))}
        <div className="footnote" style={{ marginTop: 6 }}>Full research brief with skepticism flags: NOTES.md.</div>
      </div>
    </div>
  );
}
