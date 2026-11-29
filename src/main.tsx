import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./styles/tokens.css";
import "./index.css";
import { initAnalytics } from "./lib/analytics.ts";
import { installErrorReporting } from "./lib/errorReporting.ts";

initAnalytics();
installErrorReporting();

createRoot(document.getElementById("root")!).render(<App />);
