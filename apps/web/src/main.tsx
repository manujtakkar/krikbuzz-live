import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { NoSuchMatch } from "./components/NoSuchMatch";
import { matchAt } from "./lib/currentMatch";
import "./styles.css";

// Few fans open this page, so its code is loaded only there.
const ProofPage = lazy(() => import("./proof/ProofPage"));

registerSW({ immediate: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {location.pathname === "/proof" ? (
      <Suspense>
        <ProofPage />
      </Suspense>
    ) : matchAt(location.pathname) ? (
      <App />
    ) : (
      <NoSuchMatch />
    )}
  </StrictMode>,
);
