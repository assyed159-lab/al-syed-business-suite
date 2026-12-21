import React, { useCallback, useEffect, useState } from "react";
import {
  createBusinessBranch,
  getBusinessBranches,
  setBusinessBranchActive,
  updateBusinessBranch
} from "./supabase.js";

const field = {
  width: "100%", boxSizing: "border-box", padding: "11px 12px",
  border: "1px solid #cbd5e1", borderRadius: 9, fontSize: 14
};
const button = {
  border: 0, borderRadius: 9, padding: "10px 14px",
  background: "#0f172a", color: "#fff", fontWeight: 700, cursor: "pointer"
};

export default function BranchManagement() {
  const [branches, setBranches] = useState([]);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const rows = await getBusinessBranches();
      setBranches(Array.isArray(rows) ? rows : []);
    } catch (e) {
      setError(e.message || "Branches load nahi ho sakin.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function addBranch(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      await createBusinessBranch({ name, code });
      setName(""); setCode("");
      setMessage("New branch successfully add ho gayi.");
      await load();
    } catch (e) {
      setError(e.message || "Branch add nahi hui.");
    } finally { setBusy(false); }
  }

  async function saveBranchEdit(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      await updateBusinessBranch(editingId, { name, code });
      setEditingId(""); setName(""); setCode("");
      setMessage("Branch details update ho gayi hain.");
      await load();
    } catch (e) {
      setError(e.message || "Branch details update nahi huin.");
    } finally { setBusy(false); }
  }

  function startBranchEdit(branch) {
    setEditingId(branch.id);
    setName(branch.name || "");
    setCode(branch.code || "");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function toggleBranch(branch) {
    setBusy(true); setError(""); setMessage("");
    try {
      await setBusinessBranchActive(branch.id, !branch.is_active);
      setMessage(branch.is_active ? "Branch deactivate ho gayi." : "Branch activate ho gayi.");
      await load();
    } catch (e) {
      setError(e.message || "Branch status update nahi hua.");
    } finally { setBusy(false); }
  }

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: 22, color: "#0f172a" }}>
      <div style={{ marginBottom: 22 }}>
        <h2 style={{ margin: 0 }}>Branch Management</h2>
        <p style={{ color: "#64748b", margin: "6px 0 0" }}>Apne business ki branches manage karein.</p>
      </div>

      {(error || message) && <div role="status" style={{ padding: 12, borderRadius: 9, marginBottom: 16, background: error ? "#fef2f2" : "#ecfdf5", color: error ? "#b91c1c" : "#047857" }}>{error || message}</div>}

      <form onSubmit={editingId ? saveBranchEdit : addBranch} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 18, marginBottom: 22 }}>
        <h3 style={{ marginTop: 0 }}>{editingId ? "Edit Branch" : "Add New Branch"}</h3>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
          <label>Branch Name<input required maxLength={80} value={name} onChange={e => setName(e.target.value)} style={{ ...field, display: "block", marginTop: 6 }} placeholder="e.g. Sahiwal Branch" /></label>
          <label>Branch Code (optional)<input maxLength={20} value={code} onChange={e => setCode(e.target.value.toUpperCase())} style={{ ...field, display: "block", marginTop: 6 }} placeholder="e.g. SWL-01" /></label>
        </div>
        <button disabled={busy} style={{ ...button, marginTop: 14, opacity: busy ? .55 : 1 }}>{busy ? "Please wait..." : editingId ? "Save Changes" : "Add Branch"}</button>
        {editingId && <button type="button" disabled={busy} onClick={() => { setEditingId(""); setName(""); setCode(""); }} style={{ ...button, marginLeft: 8, background: "#64748b" }}>Cancel</button>}
      </form>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
        <h3 style={{ margin: 0 }}>Your Branches</h3>
        <button type="button" onClick={load} disabled={loading || busy} style={{ ...button, background: "#475569" }}>Refresh</button>
      </div>

      {loading ? <p>Loading branches...</p> : branches.length === 0 ? <p style={{ color: "#64748b" }}>Abhi branch record nahi mila. Database migration apply hone ke baad default branch nazar aayegi.</p> : (
        <div style={{ display: "grid", gap: 10 }}>
          {branches.map(branch => (
            <article key={branch.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", background: "#fff", border: "1px solid #e2e8f0", borderRadius: 12, padding: 16 }}>
              <div>
                <strong>{branch.name}</strong>
                <p style={{ margin: "5px 0", color: "#64748b" }}>{branch.code || "No branch code"} · {branch.is_default ? "Default branch" : "Additional branch"}</p>
                <small style={{ color: branch.is_active ? "#047857" : "#b91c1c" }}>{branch.is_active ? "Active" : "Inactive"}</small>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {!branch.is_default && <button type="button" disabled={busy} onClick={() => startBranchEdit(branch)} style={{ ...button, background: "#475569" }}>Edit</button>}
                <button type="button" disabled={busy || branch.is_default} onClick={() => toggleBranch(branch)} style={{ ...button, background: branch.is_active ? "#b91c1c" : "#047857", opacity: busy || branch.is_default ? .5 : 1 }}>
                  {branch.is_active ? "Deactivate" : "Activate"}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      <p style={{ color: "#64748b", fontSize: 12, marginTop: 16 }}>Branch-wise POS, inventory, purchases, sales, expenses and reports use Supabase. Stock transfers now use an atomic cloud transaction and sync across authorized devices. Detailed staff module/action permissions are awaiting the reviewed security rollout; do not rely on those expanded staff controls as production-ready until that rollout is completed.</p>
    </div>
  );
}
