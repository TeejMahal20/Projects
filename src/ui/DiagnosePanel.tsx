import { useStore } from "../state/store";
import { ScenarioInjector } from "./ScenarioInjector";
import { useDiagnosis, suggestSensorForPair } from "./diagnosisModel";
import { fmt, signed } from "./format";

export function DiagnosePanel() {
  const { state, dispatch } = useStore();
  const { model, scenario } = state;
  const { result, report, injectedKeys } = useDiagnosis();

  const kpcs = model.variables.filter((v) => v.kind === "KPC");
  const toggleSensor = (id: string) => {
    const set = new Set(scenario.sensorSet);
    set.has(id) ? set.delete(id) : set.add(id);
    dispatch({ type: "setScenario", patch: { sensorSet: [...set] } });
  };

  const top = result.ranked.filter((h) => h.patternMatch > 0.05).slice(0, 6);
  // Which sources are aliased with the top hit (its confound cluster)?
  const topKey = top[0]?.source.key;
  const cluster = new Set<string>(topKey ? [topKey] : []);
  for (const p of report.aliasedPairs) {
    if (p.a.key === topKey) cluster.add(p.b.key);
    if (p.b.key === topKey) cluster.add(p.a.key);
  }
  const foundTruth = injectedKeys.length > 0 && injectedKeys.every((k) => cluster.has(k));
  const truthObservable = injectedKeys.every((k) => !report.unobservable.some((s) => s.key === k));

  return (
    <div className="panel">
      <h2>Diagnose by signature</h2>
      <p className="lead">
        Each independent fault leaves a distinct <b>multivariate signature</b> across the sensors. We
        match the observed pattern to those signatures — which separates a fault that arose <i>here</i>
        from variation that <i>propagated in</i> from upstream, and tells you honestly when two causes
        cannot be told apart with the sensors you have.
      </p>

      <ScenarioInjector />

      <h3>Sensor set (what is instrumented)</h3>
      <div className="chiprow">
        {kpcs.map((v) => (
          <span key={v.id} className={`chip ${scenario.sensorSet.includes(v.id) ? "on" : ""}`} onClick={() => toggleSensor(v.id)}>
            {v.tag}
          </span>
        ))}
      </div>
      <div className="footnote">Toggle sensors to watch diagnosability change. The diagnosis only sees these.</div>

      {injectedKeys.length > 0 && (
        <div className={`banner ${foundTruth ? "good" : truthObservable ? "warn" : "bad"}`}>
          {foundTruth
            ? `Diagnosis recovered the injected cause${cluster.size > 1 ? " — but it is confounded with " + (cluster.size - 1) + " other source(s) (see aliasing)." : "."}`
            : truthObservable
              ? "Top suspect is not the injected cause — the signature is ambiguous given these sensors."
              : "The injected cause is INVISIBLE to the current sensors (zero signature). Add a sensor on its path."}
        </div>
      )}

      <h3>Ranked suspects (single-fault pattern match)</h3>
      <div className="card tight">
        <table className="tbl">
          <thead><tr><th>Source</th><th>Match</th><th>Est.</th><th>Explains</th></tr></thead>
          <tbody>
            {top.map((h) => (
              <tr key={h.source.key} style={{ background: cluster.has(h.source.key) ? "#eef4ff" : undefined }}>
                <td style={{ whiteSpace: "normal" }}>
                  {h.source.label}
                  {injectedKeys.includes(h.source.key) && <span className="pill good" style={{ marginLeft: 6 }}>truth</span>}
                </td>
                <td>{(h.patternMatch * 100).toFixed(0)}%</td>
                <td>{signed(h.estimate, 2)}</td>
                <td>{(h.explained * 100).toFixed(0)}%</td>
              </tr>
            ))}
            {top.length === 0 && <tr><td colSpan={4} className="muted">No deviation to diagnose — inject a fault above.</td></tr>}
          </tbody>
        </table>
        <div className="footnote">Match = |cosine| of residual vs the source's signature (scale-free direction agreement).</div>
      </div>

      <h3>Diagnosability (can we even tell them apart?)</h3>
      <div className="card">
        <div className="row"><span className="k">Sensors</span><span className="v">{report.outputIds.length}</span></div>
        <div className="row"><span className="k">Independent fault sources</span><span className="v">{report.sourceCount}</span></div>
        <div className="row"><span className="k">Signature-matrix rank</span><span className="v">{report.rank} / {report.sourceCount}</span></div>
        <div className="row">
          <span className="k">Fully diagnosable</span>
          <span className={`pill ${report.fullyDiagnosable ? "good" : "warn"}`}>{report.fullyDiagnosable ? "yes" : "no"}</span>
        </div>
      </div>

      {report.aliasedPairs.length > 0 && (
        <>
          <h3>Confounded pairs &amp; the sensing gap</h3>
          {report.aliasedPairs.slice(0, 8).map((p, i) => {
            const fix = suggestSensorForPair(model, p, report.outputIds);
            return (
              <div key={i} className="card tight">
                <div style={{ fontSize: 12.5 }}>
                  <b>{p.a.label}</b> ≡ <b>{p.b.label}</b> <span className="muted">(|cos| {fmt(p.similarity, 4)})</span>
                </div>
                <div className="gdetail" style={{ marginTop: 4 }}>
                  Indistinguishable with the current sensors — an observed pattern could be either.{" "}
                  {fix
                    ? <>Break it by {fix.isKcc ? <>instrumenting the input <b>{fix.tag}</b> directly</> : <>adding a sensor at <b>{fix.tag}</b></>}.</>
                    : "No additional sensor in this model separates them."}
                </div>
                {fix && (
                  <button className="small" style={{ marginTop: 6 }}
                    onClick={() => fix.isKcc ? alert(`In a real line you would add metrology on the input ${fix.tag} (a KCC).`) : toggleSensor(fix.id)}>
                    {fix.isKcc ? `instrument ${fix.tag}` : `+ add ${fix.tag} sensor`}
                  </button>
                )}
              </div>
            );
          })}
        </>
      )}

      {report.unobservable.length > 0 && (
        <div className="banner warn">
          <b>Invisible to the current sensors:</b> {report.unobservable.map((s) => s.label).join(", ")}. These leave no trace
          in the measured outputs — they cannot be detected, let alone diagnosed, until a sensor sees their path.
        </div>
      )}
    </div>
  );
}
