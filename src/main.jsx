import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import { reloadForNewBuild } from "./lib/stale-build";
import "./styles/base.css";
import "./styles/global.css";

window.addEventListener("vite:preloadError", () => reloadForNewBuild());

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
