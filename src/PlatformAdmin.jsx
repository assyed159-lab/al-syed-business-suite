import React, { useState } from "react";
import { inviteBusinessOwner } from "./supabase.js";

const fieldStyle = {
  width: "100%",
  boxSizing: "border-box",
  border: "1px solid var(--border-color, #d8dee8)",
  borderRadius: 10,
  padding: "12px 13px",
  background: "var(--input-bg, #fff)",
  color: "var(--text-primary, #172033)",
  fontSize: 15
};

export default function PlatformAdmin({ online = true }) {
  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!online) {
      setError("Owner invitation ke liye internet connection zaroori hai.");
      return;
    }
    setBusy(true);
    try {
      const result = await inviteBusinessOwner({ ownerName, businessName, email });
      setSuccess(result?.message || "Owner invitation bhej di gayi hai.");
      setOwnerName("");
      setBusinessName("");
      setEmail("");
    } catch (inviteError) {
      setError(inviteError?.message || "Owner invitation nahi bheji ja saki.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ maxWidth: 760, margin: "0 auto", padding: "8px 4px 28px" }}>
      <div style={{ marginBottom: 22 }}>
        <span style={{ color: "var(--text-muted, #667085)", fontSize: 12, fontWeight: 700, letterSpacing: 1.1 }}>
          AL SYED GROUP · PLATFORM CONTROL
        </span>
        <h1 style={{ margin: "7px 0", color: "var(--text-primary, #172033)" }}>Super Admin</h1>
        <p style={{ margin: 0, color: "var(--text-muted, #667085)", lineHeight: 1.6 }}>
          Naye shop owner ko secure email invitation bhejein. Owner email confirm karega; uske baad server business aur 14-day trial provision karega.
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{
        display: "grid", gap: 15, padding: 20, borderRadius: 16,
        border: "1px solid var(--border-color, #e1e6ee)",
        background: "var(--card-bg, #fff)",
        boxShadow: "0 8px 28px rgba(16,24,40,0.06)"
      }}>
        <label style={{ display: "grid", gap: 7, color: "var(--text-primary, #172033)", fontWeight: 600 }}>
          Owner ka naam
          <input required minLength={2} maxLength={120} autoComplete="name"
            value={ownerName} onChange={event => setOwnerName(event.target.value)}
            placeholder="Owner full name" style={fieldStyle} />
        </label>
        <label style={{ display: "grid", gap: 7, color: "var(--text-primary, #172033)", fontWeight: 600 }}>
          Shop / business ka naam
          <input required minLength={2} maxLength={120}
            value={businessName} onChange={event => setBusinessName(event.target.value)}
            placeholder="Business name" style={fieldStyle} />
        </label>
        <label style={{ display: "grid", gap: 7, color: "var(--text-primary, #172033)", fontWeight: 600 }}>
          Owner email
          <input required type="email" maxLength={254} autoComplete="email"
            value={email} onChange={event => setEmail(event.target.value)}
            placeholder="owner@example.com" style={fieldStyle} />
        </label>

        {error ? <p role="alert" style={{ margin: 0, color: "#b42318", lineHeight: 1.5 }}>{error}</p> : null}
        {success ? <p role="status" style={{ margin: 0, color: "#067647", lineHeight: 1.5 }}>{success}</p> : null}

        <button type="submit" disabled={busy || !online} style={{
          border: 0, borderRadius: 10, padding: "13px 16px",
          background: busy || !online ? "#98a2b3" : "var(--primary-color, #155eef)",
          color: "#fff", fontWeight: 700, fontSize: 15,
          cursor: busy || !online ? "not-allowed" : "pointer"
        }}>
          {busy ? "Invitation bheji ja rahi hai…" : "Send Owner Invitation"}
        </button>
      </form>

      <div style={{ marginTop: 16, padding: 15, borderRadius: 12, background: "var(--surface-muted, #f5f7fa)", color: "var(--text-muted, #667085)", lineHeight: 1.6, fontSize: 13 }}>
        <strong>Security:</strong> Browser se admin role, trial duration, payment status ya device limit set nahi hoti. Yeh screen sirf trusted platform-admin session ke liye hai. Manual cash subscription activation aur device licensing abhi available nahi.
      </div>
    </section>
  );
}
