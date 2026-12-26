import { Component, type ReactNode } from "react";
import { reportClientError } from "../lib/api";
import { t } from "../lib/i18n";
import { hideSplash } from "../lib/splash";
import { Icon } from "./Icon";

/**
 * Catches a crash inside one page and shows a calm "Something went wrong" instead of a blank
 * screen. Try again draws the page once more. Start over reloads the whole app and signs in
 * again with what Telegram gave at opening: within an hour that just works; after that the app
 * says to close it and open the shop again (Telegram's sign-in data is only trusted for an hour).
 */
export class ErrorBoundary extends Component<{ children: ReactNode; page?: string }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    hideSplash();
    reportClientError("crash", error, this.props.page);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const w = t();
    return (
      <div className="app">
        <div className="center">
          <div>
            <div className="ring solid grey">
              <Icon name="alert" size={32} stroke={2.4} />
            </div>
            <h1>{w.crashTitle}</h1>
            <p>{w.crashText}</p>
            <button
              className="pill blue"
              style={{ marginTop: 22, padding: "0 24px" }}
              onClick={() => this.setState({ failed: false })}
            >
              {w.tryAgain}
            </button>
            <button
              className="pill grey"
              style={{ marginTop: 10, padding: "0 24px" }}
              onClick={() => window.location.reload()}
            >
              {w.startOver}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
