import { useMemo } from "react";
import { useStore } from "../state/store";
import { varianceContributions } from "../domain/sov";
import { capability, capabilityVerdict, gaugeVerdict } from "../domain/stats";
import { fmt } from "./format";

export function MeasurePanel() {
  const { state, dispatch } = useStore();
  const { model } = state;

  // Model-based sigma: a KPC's total variation is the propagated variance of all
  // upstream sources (Sigma_y = Gamma Sigma_u Gamma^T diagonal); a KCC's is its
  // own local sigma. This ties capability to the SoV rather than a flat guess.
  const rows = useMemo(
    () =>
      model.variables.map((v) => {
        const sigma =
          v.kind === "KPC" ? Math.sqrt(varianceContributions(model, v.id).total) || v.localSigma : v.localSigma;
        const cap = capability({ mean: v.nominal, sigma, usl: v.nominal + v.tolerance, lsl: v.nominal - v.tolerance });
        const capV = capabilityVerdict(cap.cpk);
        const gaugeV = v.msa ? gaugeVerdict(v.msa.grrPercent, v.msa.ndc) : "unacceptable";
        return { v, sigma, cap, capV, gaugeV };
      }),
    [model],
  );

  const gaugeFails = rows.filter((r) => r.gaugeV !== "acceptable").length;
  const capFails = rows.filter((r) => r.capV !== "capable").length;

  return (
    <div className="panel">
      <h2>Measure — qualify the gauges, then the process</h2>
      <p className="lead">
        Before any number drives a decision its gauge must pass <b>MSA</b>, and before a characteristic is
        called controlled it must be <b>capable</b>. Capability here uses the SoV's own propagated variance,
        so improving an upstream driver visibly moves a downstream Cpk.
      </p>

      <div className="card">
        <div className="row"><span className="k">Gauges needing work (%GRR ≥ 10 or ndc &lt; 5)</span><span className={`pill ${gaugeFails ? "warn" : "good"}`}>{gaugeFails}</span></div>
        <div className="row"><span className="k">Characteristics below Cpk 1.33</span><span className={`pill ${capFails ? "warn" : "good"}`}>{capFails}</span></div>
      </div>

      <h3>Measurement systems &amp; capability</h3>
      <div className="card tight">
        <table className="tbl">
          <thead><tr><th>Var</th><th>%GRR</th><th>ndc</th><th>MSA</th><th>σ(model)</th><th>Cpk</th><th>cap.</th></tr></thead>
          <tbody>
            {rows.map(({ v, sigma, cap, capV, gaugeV }) => (
              <tr key={v.id} onClick={() => dispatch({ type: "select", id: v.id })} style={{ cursor: "pointer" }}>
                <td><span className={`tagchip ${v.kind === "KCC" ? "kcc" : "kpc"}`}>{v.tag}</span></td>
                <td>{v.msa ? fmt(v.msa.grrPercent, 1) : "—"}</td>
                <td>{v.msa ? v.msa.ndc : "—"}</td>
                <td><span className={`pill ${gaugeV === "acceptable" ? "good" : gaugeV === "marginal" ? "warn" : "bad"}`}>{gaugeV.slice(0, 4)}</span></td>
                <td>{fmt(sigma, 3)}</td>
                <td>{fmt(cap.cpk, 2)}</td>
                <td><span className={`pill ${capV === "capable" ? "good" : capV === "marginal" ? "warn" : "bad"}`}>{capV.slice(0, 4)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="footnote">
        MSA bands: AIAG MSA 4th ed. (%GRR &lt;10 / 10–30 / &gt;30; ndc ≥ 5). Capability: Cpk ≥ 1.33 (significant), ≥ 1.67 (safety-critical).
        σ(model) is the propagated standard deviation under the current coefficients (simulation).
      </p>
    </div>
  );
}
