import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/be-vietnam-pro/700.css";
import "@fontsource/be-vietnam-pro/800.css";
import "./styles.css";
import { App } from "./App";
import { Capture } from "./Capture";
import { Pill } from "./Pill";

createRoot(document.getElementById("root")!).render(
  <StrictMode>{location.hash === "#capture" ? <Capture /> : location.hash === "#pill" ? <Pill /> : <App />}</StrictMode>,
);
