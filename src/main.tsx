import React from "react";
import ReactDOM from "react-dom/client";
import "reactflow/dist/style.css";
import "./index.css";
import { App } from "./App";
import { StoreProvider } from "./state/store";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </React.StrictMode>,
);
