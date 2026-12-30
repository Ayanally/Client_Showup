import React from "react";
import { logClientFailure } from "../utils/monitoring";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    logClientFailure(error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="error-fallback-shell">
          <div className="error-fallback-card">
            <p className="sheet-eyebrow">ONE4ALL</p>
            <h1 className="error-fallback-title">Menu paused briefly</h1>
            <p className="error-fallback-copy">
              Something interrupted this page. Tap below to reload the cookbook.
            </p>
            <button
              type="button"
              className="sheet-primary-btn"
              onClick={() => window.location.reload()}
            >
              Reload Cookbook
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
