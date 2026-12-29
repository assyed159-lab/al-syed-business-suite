import React from "react";

export default class PageErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    // Keep diagnostics local; never expose stack traces or business data in the UI.
    console.error("Al Syed Business Suite page render error:", error, errorInfo?.componentStack || "");
  }

  render() {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          aria-live="assertive"
          style={{
            margin: 20,
            padding: 24,
            border: "1px solid #fecaca",
            borderRadius: 14,
            background: "#fff",
            color: "#334155",
            boxShadow: "0 8px 24px rgba(15, 23, 42, 0.06)"
          }}
        >
          <h2 style={{ margin: "0 0 8px", color: "#991b1b", fontSize: 18 }}>
            {this.props.pageName || "This page"} could not be loaded
          </h2>
          <p style={{ margin: "0 0 16px", lineHeight: 1.6, fontSize: 14 }}>
            An unexpected screen error occurred. Your other app sections are still available from the navigation menu.
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            style={{
              minHeight: 42,
              padding: "10px 16px",
              border: 0,
              borderRadius: 9,
              background: "#4f46e5",
              color: "#fff",
              fontWeight: 700,
              cursor: "pointer"
            }}
          >
            Try this page again
          </button>
        </section>
      );
    }

    return this.props.children;
  }
}
