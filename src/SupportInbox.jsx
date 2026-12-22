import React, { useEffect, useState } from "react";
import { RefreshCw, Save, ShieldCheck } from "lucide-react";
import { getPlatformSupportTickets, updatePlatformSupportTicket } from "./supabase.js";

const panel = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 18, boxShadow: "0 5px 18px rgba(15,23,42,.04)" };
const field = { width: "100%", boxSizing: "border-box", padding: 10, border: "1px solid #cbd5e1", borderRadius: 8, font: "inherit" };

export default function SupportInbox() {
  const [tickets, setTickets] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadTickets() {
    setLoading(true);
    setError("");
    try {
      const rows = await getPlatformSupportTickets();
      setTickets(rows);
      setDrafts(Object.fromEntries(rows.map(row => [row.id, { status: row.status, adminNote: row.admin_reply || "" }])));
    } catch (err) {
      setError(err.message || "Support tickets load nahi ho sakin.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadTickets(); }, []);

  async function saveTicket(id) {
    const draft = drafts[id];
    if (!draft) return;
    setBusyId(id);
    setError("");
    setNotice("");
    try {
      const updated = await updatePlatformSupportTicket({ ticketId: id, status: draft.status, adminNote: draft.adminNote });
      setTickets(current => current.map(ticket => ticket.id === id ? updated : ticket));
      setNotice("Ticket update save ho gayi.");
    } catch (err) {
      setError(err.message || "Ticket update nahi hui.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section style={{ padding: "18px 20px 30px", maxWidth: 1100, margin: "0 auto" }}>
      <div style={{ ...panel, marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, color: "#17243a" }}>Platform Support Inbox</h2>
          <p style={{ margin: "6px 0 0", color: "#64748b", fontSize: 13 }}>All businesses ki support requests. Access database RLS aur verified platform-admin claim se protected hai.</p>
        </div>
        <button type="button" onClick={loadTickets} disabled={loading} style={{ display: "inline-flex", gap: 7, alignItems: "center", padding: "10px 13px" }}><RefreshCw size={16} /> Refresh</button>
      </div>
      {error && <p role="alert" style={{ color: "#b91c1c", background: "#fef2f2", padding: 12, borderRadius: 9 }}>{error}</p>}
      {notice && <p role="status" style={{ color: "#166534", background: "#f0fdf4", padding: 12, borderRadius: 9 }}>{notice}</p>}
      {loading ? <div style={panel}>Support tickets load ho rahi hain...</div> : tickets.length === 0 ? (
        <div style={{ ...panel, textAlign: "center", color: "#64748b" }}><ShieldCheck size={28} /><h3 style={{ color: "#17243a" }}>No support tickets yet</h3><p>New customer requests yahan nazar aayengi.</p></div>
      ) : (
        <div style={{ display: "grid", gap: 14 }}>
          {tickets.map(ticket => {
            const draft = drafts[ticket.id] || { status: ticket.status, adminNote: ticket.admin_reply || "" };
            return (
              <article key={ticket.id} style={panel}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <span style={{ fontSize: 11, color: "#64748b" }}>Ticket {ticket.id}</span>
                    <h3 style={{ margin: "5px 0", color: "#17243a" }}>{ticket.subject}</h3>
                    <p style={{ margin: 0, color: "#475569", fontSize: 13 }}>{ticket.requester_name} · {ticket.requester_contact}</p>
                    <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 11 }}>{new Date(ticket.created_at).toLocaleString()}</p>
                  </div>
                  <span style={{ height: "fit-content", borderRadius: 20, padding: "5px 10px", background: ticket.status === "resolved" ? "#dcfce7" : ticket.status === "in_progress" ? "#fef3c7" : "#e0f2fe", color: "#334155", fontSize: 12 }}>{ticket.status.replace("_", " ")}</span>
                </div>
                <p style={{ whiteSpace: "pre-wrap", lineHeight: 1.6, color: "#334155", margin: "14px 0" }}>{ticket.message}</p>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(150px, .5fr) minmax(220px, 1fr)", gap: 12 }}>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Status
                    <select value={draft.status} onChange={e => setDrafts(current => ({ ...current, [ticket.id]: { ...draft, status: e.target.value } }))} style={{ ...field, display: "block", marginTop: 6 }}>
                      <option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12, fontWeight: 700 }}>Support reply (visible to requester)
                    <textarea maxLength={5000} value={draft.adminNote} onChange={e => setDrafts(current => ({ ...current, [ticket.id]: { ...draft, adminNote: e.target.value } }))} rows={2} style={{ ...field, display: "block", marginTop: 6, resize: "vertical" }} />
                  </label>
                </div>
                <button type="button" disabled={busyId === ticket.id} onClick={() => saveTicket(ticket.id)} style={{ display: "inline-flex", alignItems: "center", gap: 7, marginTop: 12, padding: "9px 13px" }}><Save size={15} /> {busyId === ticket.id ? "Saving..." : "Save ticket"}</button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
