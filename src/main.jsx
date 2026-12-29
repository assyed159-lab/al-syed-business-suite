
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import PageErrorBoundary from "./PageErrorBoundary.jsx";
import "./style.css";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <PageErrorBoundary pageName="Al Syed Business Suite"><App /></PageErrorBoundary>
  </React.StrictMode>
);
