import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { registerSW } from "virtual:pwa-register";
import { App } from "./App";
import { NoSuchMatch } from "./components/NoSuchMatch";
import { routeAt } from "./cricket/router";
import { matchAt, storyAt } from "./lib/currentMatch";
import { roomAt } from "./lib/room";
import "./styles.css";

// Few fans open this page, so its code is loaded only there.
const ProofPage = lazy(() => import("./proof/ProofPage"));
const AccountPage = lazy(() => import("./account/AccountPage"));
const StoryApp = lazy(() => import("./story/StoryApp"));
const RoomApp = lazy(() => import("./rooms/RoomApp"));
const CricketApp = lazy(() => import("./cricket/CricketApp"));

registerSW({ immediate: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {location.pathname === "/proof" ? (
      <Suspense>
        <ProofPage />
      </Suspense>
    ) : location.pathname === "/account" ? (
      <Suspense>
        <AccountPage />
      </Suspense>
    ) : routeAt(location.pathname) ? (
      <Suspense>
        <CricketApp />
      </Suspense>
    ) : storyAt(location.pathname) ? (
      <Suspense>
        <StoryApp />
      </Suspense>
    ) : roomAt(location.pathname) ? (
      <Suspense>
        <RoomApp />
      </Suspense>
    ) : matchAt(location.pathname) ? (
      <App />
    ) : (
      <NoSuchMatch />
    )}
  </StrictMode>,
);
