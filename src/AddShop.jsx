import React, { useState } from "react";
import { createAdditionalBusiness } from "./supabase.js";

function makeRequestId() {
  if (window.crypto?.randomUUID) return window.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, char => {
    const random = Math.random() * 16 | 0;
    return (char === "x" ? random : (random & 3 | 8)).toString(16);
  });
}

const field = {
  width: "100%",
  boxSizing: "border-box",
  padding: 12,
  border: "1px solid #cbd5e1",
  borderRadius: 9,
  background: "#fff"
};

export default function AddShop({ groupId, onCreated }) {
  const [businessName, setBusinessName] = useState("");
  const [planCode, setPlanCode] = useState("basic");
  const [requestId, setRequestId] = useState(makeRequestId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await createAdditionalBusiness({
        groupId,
        businessName,
        planCode,
        requestId
      });
      await onCreated?.(result.business_id, result.status);
      setRequestId(makeRequestId());
    } catch (err) {
      setError(err.message || "Shop create nahi ho saka. Retry karein; same request ID duplicate shop banne se bachayegi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: 22, color: "#0f172a" }}>
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 22 }}>
        <h2 style={{ margin: "0 0 8px" }}>Add Another Shop</h2>
        <p style={{ margin: "0 0 18px", color: "#64748b", lineHeight: 1.6 }}>
          Naya shop isi Al Syed Group ke andar alag business license ke saath create hoga. Is additional shop par 14-day free trial nahi milega; payment verify hone tak shop pending rahega.
        </p>
        <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
          <label style={{ display: "grid", gap: 6, fontWeight: 700, fontSize: 13 }}>
            New Shop / Business Name
            <input
              value={businessName}
              onChange={event => setBusinessName(event.target.value)}
              required minLength={2} maxLength={120}
              placeholder="Misal: HS Cosmetics - Branch 2"
              style={field}
            />
          </label>
          <label style={{ display: "grid", gap: 6, fontWeight: 700, fontSize: 13 }}>
            Paid Shop Plan
            <select value={planCode} onChange={event => setPlanCode(event.target.value)} style={field}>
              <option value="basic">Basic</option>
              <option value="pro">Pro</option>
            </select>
          </label>
          <div role="note" style={{ background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", borderRadius: 9, padding: 12, fontSize: 12, lineHeight: 1.6 }}>
            Official plan prices aur payment account details app mein abhi configured nahi hain. Al Syed Group se official amount aur verified payment instructions milne se pehle paisay transfer na karein. Shop create hone ke baad Subscription & Payments mein transaction reference submit hoga; activation sirf manual verification ke baad hogi.
          </div>
          {error && <p role="alert" style={{ color: "#b91c1c", margin: 0 }}>{error}</p>}
          <button type="submit" disabled={busy || !groupId} style={{ border: 0, borderRadius: 9, padding: 13, background: "#0f172a", color: "#fff", fontWeight: 800, cursor: busy ? "wait" : "pointer" }}>
            {busy ? "Creating shop..." : "Create Pending Paid Shop"}
          </button>
        </form>
      </section>
    </main>
  );
}
