import { useStore } from "../state/store";
import { ScenarioInjector } from "./ScenarioInjector";
import { predict, compensate, enumerateSources } from "../domain/sov";
import { compensationGates, overallStatus } from "../domain/gates";
import { gaugeVerdict } from "../domain/stats";
import { batteryFailureModes } from "../data/batteryLine";
import { useDiagnosis } from "./diagnosisModel";
import { useTrueDeviations } from "./selectors";
import { fmt, signed } from "./format";

export function CompensatePanel() {
  const { state, dispatch } = useStore();
  const { model, scenario } = state;
  const trueDev = useTrueDeviations();
  const { report } = useDiagnosis();

  const kpcs = model.variables.filter((v) => v.kind === "KPC");
  const target = model.variables.find((v) => v.id === scenario.targetId) ?? kpcs[0];
  const sources = enumerateSources(model);
  const compensators = sources.filter((s) => s.kind === "kcc-setpoint");

  // Predict the target deviation from the instrumented upstream inputs.
  const measured = Object.fromEntries(scenario.measuredUpstream.map((id) => [id, trueDev[id] ?? 0]));
  const [prediction] = target ? predict(model, measured, [target.id]) : [undefined];
  const predictedDeviation = prediction?.predicted ?? 0;

  const comp = target ? compensate(model, predictedDeviation, scenario.compensatorKey, target.id) : undefined;

  const inputsMsaAcceptable = scenario.measuredUpstream.every((id) => {
    const v = model.variables.find((x) => x.id === id);
    return v?.msa ? gaugeVerdict(v.msa.grrPercent, v.msa.ndc) === "acceptable" : false;
  });
  const diagnosable = report.aliasedPairs.length === 0;
  const relatedFailureModes = batteryFailureModes.filter((f) => f.stationId === target?.stationId);

  const gates = target
    ? compensationGates({ model, target, predictedDeviation, inputsMsaAcceptable, diagnosable, relatedFailureModes, diagnosability: report })
    : [];
  const gateStatus = overallStatus(gates);
  const blocked = gateStatus === "fail";

  return (
    <div className="panel">
      <h2>Compensate (model-based feed-forward)</h2>
      <p className="lead">
        Use the SoV to compute a specific corrective adjustment that <b>cancels a predicted deviation</b> —
        not "re-center when out of control." Adjustment = −(predicted deviation) / gain(compensator → target).
        Then the gates decide whether it may actually be applied.
      </p>

      <ScenarioInjector />

      <div style={{ display: "flex", gap: 10 }}>
        <label className="field" style={{ flex: 1 }}>
          <span className="lbl">Target KPC</span>
          <select value={target?.id} onChange={(e) => dispatch({ type: "setScenario", patch: { targetId: e.target.value } })}>
            {kpcs.map((v) => <option key={v.id} value={v.id}>{v.tag}</option>)}
          </select>
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span className="lbl">Compensator (KCC knob)</span>
          <select value={scenario.compensatorKey} onChange={(e) => dispatch({ type: "setScenario", patch: { compensatorKey: e.target.value } })}>
            {compensators.map((s) => <option key={s.key} value={s.key}>{s.variableId}</option>)}
          </select>
        </label>
      </div>

      {comp && target && (
        <>
          <h3>The feed-forward calculation</h3>
          <div className="card">
            <div className="eq">
              predicted δ{target.tag} = {signed(predictedDeviation)} {target.unit}{"\n"}
              gain({comp.compensator.variableId} → {target.tag}) = {fmt(comp.gain, 4)}{"\n"}
              adjustment = −({signed(predictedDeviation)}) / {fmt(comp.gain, 4)} = <b>{signed(comp.adjustment)}</b>{"\n"}
              residual after = {signed(predictedDeviation)} + {fmt(comp.gain, 4)}·({signed(comp.adjustment)}) = {fmt(comp.residualAfter, 6)}
            </div>
            {!comp.feasible && <div className="banner bad" style={{ marginTop: 8 }}>{comp.reason}</div>}
            {comp.feasible && (
              <div className="banner good" style={{ marginTop: 8 }}>
                Applying {signed(comp.adjustment)} to {comp.compensator.variableId} drives the predicted residual to {fmt(comp.residualAfter, 6)} — the deviation is cancelled at the source-of-control.
              </div>
            )}
          </div>

          <h3>Gates — may this adjustment be applied?</h3>
          <div className={`banner ${blocked ? "bad" : gateStatus === "warn" ? "warn" : "good"}`}>
            {blocked
              ? "BLOCKED — at least one non-negotiable gate fails. Do not apply automatic compensation."
              : gateStatus === "warn"
                ? "Conditional — review the warnings before enabling automatic compensation."
                : "Clear — compensation is eligible to run automatically."}
          </div>
          <div className="card">
            {gates.map((g) => (
              <div key={g.id} className="gate">
                <span className={`dot ${g.status}`} />
                <div>
                  <div className="gtitle">{g.title}</div>
                  <div className="gdetail">{g.detail}</div>
                  <div className="gbasis">{g.basis}</div>
                </div>
              </div>
            ))}
          </div>
          <p className="footnote">
            The in-tolerance gate is the ethical core: feed-forward re-centers benign variation, it never makes a
            nonconforming part pass. Push the injected fault past ±{fmt(target.tolerance)} {target.unit} to watch it block.
          </p>
        </>
      )}
    </div>
  );
}
