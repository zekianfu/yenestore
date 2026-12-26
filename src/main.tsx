import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ApiError, reportClientError } from "./lib/api";
import { startSplash } from "./lib/splash";
import { startTheme } from "./lib/theme";
import "./styles.css";

// Light or dark before the first frame, so a dark Telegram never flashes white.
startTheme();
startSplash();

// iPhone browsers only show :active (the grey of a tapped row) when a touch listener exists.
document.addEventListener("touchstart", () => {}, { passive: true });

// Errors outside React's drawing (timers, handlers, promises nobody awaited) are reported too.
// Answers the server gave on purpose (ApiError: a refusal, no connection) are not crashes.
window.addEventListener("error", (e) => reportClientError("error", e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => {
  if (!(e.reason instanceof ApiError)) reportClientError("rejection", e.reason);
});

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing from index.html");

createRoot(root).render(
  <StrictMode>
    <ErrorBoundary page="app">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
