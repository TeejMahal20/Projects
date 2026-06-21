import { useStore } from "../state/store";
import { useSources } from "./selectors";
import { signed } from "./format";

/**
 * Inject a simulated ground-truth fault: pick an independent source (a KCC
 * setpoint drift or a KPC local fault) and a magnitude. Everything downstream
 * (predict / diagnose / compensate) reads the propagated result of this, so the
 * whole loop is driven by one honest, labelled-as-simulated scenario.
 */
export function ScenarioInjector() {
  const { state, dispatch } = useStore();
  const sources = useSources();
  const injected = state.scenario.injected;
  const activeKey = Object.keys(injected)[0] ?? "";
  const activeVal = injected[activeKey] ?? 0;
  const activeVar = state.model.variables.find((v) => v.id === (activeKey ? activeKey.split(":")[1] : ""));
  const step = activeVar ? Math.max(activeVar.localSigma, activeVar.tolerance / 20) : 0.01;

  const setKey = (key: string) => {
    dispatch({ type: "setScenario", patch: { injected: key ? { [key]: activeVal || step * 3 } : {} } });
  };

  return (
    <div className="card" style={{ borderColor: "var(--line-strong)" }}>
      <div className="row" style={{ alignItems: "center" }}>
        <span className="k" style={{ fontWeight: 600 }}>Injected fault (simulation)</span>
        <button className="small" onClick={() => dispatch({ type: "resetScenario" })}>reset</button>
      </div>
      <label className="field">
        <span className="lbl">Ground-truth source</span>
        <select value={activeKey} onChange={(e) => setKey(e.target.value)}>
          <option value="">— none (line on-nominal) —</option>
          <optgroup label="KCC setpoint drift (cause)">
            {sources.filter((s) => s.kind === "kcc-setpoint").map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </optgroup>
          <optgroup label="Local station fault">
            {sources.filter((s) => s.kind === "local-fault").map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </optgroup>
        </select>
      </label>
      {activeKey && (
        <label className="field">
          <span className="lbl">Magnitude: {signed(activeVal)} {activeVar?.unit}</span>
          <input type="range" min={-step * 10} max={step * 10} step={step / 5} value={activeVal}
            onChange={(e) => dispatch({ type: "setInjected", key: activeKey, value: +e.target.value })} />
        </label>
      )}
    </div>
  );
}
