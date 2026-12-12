import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import StockBoutique from "./components/StockBoutique";
import "./index.css";

const root = createRoot(document.getElementById("root")!);
root.render(
  <React.StrictMode>
    {/^\/boutique\/?$/.test(window.location.pathname) ? <StockBoutique /> : <App />}
  </React.StrictMode>
);
