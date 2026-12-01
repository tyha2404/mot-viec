import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/eb-garamond/index.css";
import "./styles.css";
import { App } from "./App";
import { Capture } from "./Capture";
import { Pill } from "./Pill";

createRoot(document.getElementById("root")!).render(
  <StrictMode>{location.hash === "#capture" ? <Capture /> : location.hash === "#pill" ? <Pill /> : <App />}</StrictMode>,
);
