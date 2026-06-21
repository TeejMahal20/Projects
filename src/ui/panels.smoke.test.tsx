// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import type { ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { StoreProvider } from "../state/store";
import { BuildPanel } from "./BuildPanel";
import { MeasurePanel } from "./MeasurePanel";
import { PredictPanel } from "./PredictPanel";
import { DiagnosePanel } from "./DiagnosePanel";
import { CompensatePanel } from "./CompensatePanel";
import { ControlPanel } from "./ControlPanel";

afterEach(cleanup);

// Render each side panel against the default battery-line scenario and confirm
// it mounts without throwing and produces its headline. The Canvas (React Flow)
// needs real layout and is excluded here; its logic is covered elsewhere.
function mount(node: ReactNode) {
  return render(<StoreProvider>{node}</StoreProvider>);
}

describe("side panels render without crashing", () => {
  it("Build", () => { mount(<BuildPanel />); expect(screen.getByText(/Map the Stream of Variation/i)).toBeTruthy(); });
  it("Measure", () => { mount(<MeasurePanel />); expect(screen.getByText(/qualify the gauges/i)).toBeTruthy(); });
  it("Predict", () => { mount(<PredictPanel />); expect(screen.getByText(/Predict forward/i)).toBeTruthy(); });
  it("Diagnose", () => { mount(<DiagnosePanel />); expect(screen.getByText(/Diagnose by signature/i)).toBeTruthy(); });
  it("Compensate", () => { mount(<CompensatePanel />); expect(screen.getByText(/model-based feed-forward/i)).toBeTruthy(); });
  it("Control", () => { mount(<ControlPanel />); expect(screen.getByText(/gates, drivers, provenance/i)).toBeTruthy(); });
});

describe("Diagnose surfaces the honest aliasing result", () => {
  it("shows the confounded-pairs section for the default scenario", () => {
    mount(<DiagnosePanel />);
    // The default injected local:P_DENS is aliased with the roll-temp knob.
    expect(screen.getByText(/Confounded pairs/i)).toBeTruthy();
  });
});
