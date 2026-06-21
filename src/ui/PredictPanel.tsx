import { useMemo } from "react";
import { useStore } from "../state/store";
import { predict, topoOrder } from "../domain/sov";
import { useTrueDeviations } from "./selectors";
import { ScenarioInjector } from "./ScenarioInjector";
import { fmt, signed } from "./format";

export function PredictPanel() {
  const { state, dispatch } = useStore();
  const { model, scenario } = state;
  const trueDev = useTrueDeviations();

  const kpcs = model.variables.filter((v) => v.kind === "KPC");
  const target = model.variables.find((v) => v.id === scenario.targetId) ?? kpcs[0];

  // Variables that are eligible to be "measured upstream" of the target: those
  // strictly before it in process order (so this is genuine soft-sensing).
  const order = useMemo(() => {
    try { return topoOrder(model); } catch { return model.variables.map((v) => v.id); }
  }, [model]);
  const tIdx = order.indexOf(target?.id ?? "");
  const upstreamCandidates = model.variables.filter((v) => order.indexOf(v.id) < tIdx);

  const measured = Object.fromEntries(
    scenario.measuredUpstream.filter((id) => upstreamCandidates.some((v) => v.id === id)).map((id) => [id, trueDev[id] ?? 0]),
  );
  const [prediction] = target ? predict(model, measured, [target.id]) : [undefined];

  const actual = trueDev[target?.id ?? ""] ?? 0;
  const error = prediction ? prediction.predicted - actual : 0;
  const tol = target?.tolerance ?? 1;
  const predRatio = prediction ? Math.abs(prediction.predicted) / tol : 0;

  const toggle = (id: string) => {
    const set = new Set(scenario.measuredUpstream);
    set.has(id) ? set.delete(id) : set.add(id);
    dispatch({ type: "setScenario", patch: { measuredUpstream: [...set] } });
  };

  return (
    <div className="panel">
      <h2>Predict forward (soft sensing)</h2>
      <p className="lead">
        Estimate a downstream characteristic from <b>upstream measurements</b> before the part reaches
        final test — virtual metrology that plain SPC cannot do. The estimate is the SoV terms summed,
        shown explicitly below so nothing hides behind a slider.
      </p>

      <ScenarioInjector />

      <h3>Target characteristic</h3>
      <select value={target?.id} onChange={(e) => dispatch({ type: "setScenario", patch: { targetId: e.target.value } })}>
        {kpcs.map((v) => <option key={v.id} value={v.id}>{v.tag} — {v.name}</option>)}
      </select>

      <h3>Instrumented upstream inputs</h3>
      <div className="chiprow">
        {upstreamCandidates.map((v) => (
          <span key={v.id} className={`chip ${v.kind === "KCC" ? "kcc" : ""} ${scenario.measuredUpstream.includes(v.id) ? "on" : ""}`} onClick={() => toggle(v.id)}>
            {v.tag}
          </span>
        ))}
        {upstreamCandidates.length === 0 && <span className="muted">No upstream variables — pick a downstream target.</span>}
      </div>

      {prediction && target && (
        <>
          <h3>The estimate, term by term</h3>
          <div className="card">
            <div className="mathline">
              δ̂{target.tag} ={" "}
              {prediction.terms.map((t, i) => (
                <span key={i}>
                  <span className="coef">{fmt(t.coefficient)}</span>·
                  <span className={`term ${t.measured ? "meas" : "pred"}`}>{t.measured ? "" : "≈"}{signed(t.value, 2)}</span>
                  <span className="muted">({signed(t.product, 2)})</span>
                  {i < prediction.terms.length - 1 ? " + " : ""}
                </span>
              ))}
              {" = "}<b>{signed(prediction.predicted)}</b> {target.unit}
            </div>
            <div className="footnote">
              <span className="term meas">green</span> = a value you measured · <span className="term pred">grey ≈</span> = inferred (assumed on-nominal / propagated)
            </div>
          </div>

          <div className="card">
            <div className="row"><span className="k">Predicted deviation</span><span className="v">{signed(prediction.predicted)} {target.unit}</span></div>
            <div className="row"><span className="k">Predicted value</span><span className="v">{fmt(target.nominal + prediction.predicted)} {target.unit}</span></div>
            <div className="row"><span className="k">Spec window</span><span className="v">{fmt(target.nominal)} ± {fmt(tol)}</span></div>
            <div className="row"><span className="k">Fraction of tolerance used</span><span className="v">{(predRatio * 100).toFixed(0)}%</span></div>
            <div className="bar" style={{ marginTop: 4 }}>
              <span style={{ width: `${Math.min(100, predRatio * 100)}%`, background: predRatio > 1 ? "var(--bad)" : predRatio > 0.75 ? "var(--warn)" : "var(--good)" }} />
            </div>
          </div>

          {!prediction.fullyGrounded && (
            <div className="banner warn">
              This estimate leans on at least one input you did <b>not</b> measure (shown with ≈). It assumes those are on-nominal,
              so it can miss a fault that enters through an un-instrumented path. Residual error vs the true outcome below quantifies that blind spot.
            </div>
          )}

          <div className={`banner ${Math.abs(error) < 1e-6 ? "good" : Math.abs(error) / tol > 0.1 ? "warn" : "info"}`}>
            <b>Soft-sensor check (simulation):</b> the true (fully-propagated) outcome is {signed(actual)} {target.unit}.
            Prediction error = {signed(error)} {target.unit}{" "}
            {Math.abs(error) < 1e-6
              ? "— the instrumented inputs fully explain the target."
              : `— ${(100 * Math.abs(error) / Math.max(Math.abs(actual), 1e-9)).toFixed(0)}% of the true deviation enters through un-instrumented paths.`}
          </div>
        </>
      )}
    </div>
  );
}
