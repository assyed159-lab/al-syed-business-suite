import React, { useCallback, useEffect, useState } from "react";
import { Building2, CheckCircle2, CircleOff, Code2, Pencil, Plus, RefreshCw, Store } from "lucide-react";
import {
  createBusinessBranch,
  getBusinessBranches,
  setBusinessBranchActive,
  updateBusinessBranch
} from "./supabase.js";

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

  const activeCount = branches.filter(branch => branch.is_active).length;
  const inactiveCount = branches.length - activeCount;

  return (
    <div className="workspace-page branch-page">
      <header className="workspace-page-heading">
        <div className="workspace-page-heading-icon"><Building2 size={22} /></div>
        <div className="workspace-page-heading-copy">
          <span className="workspace-eyebrow">BUSINESS STRUCTURE</span>
          <h2>Branch Management</h2>
          <p>Apne business ki branches ko ek jagah se manage karein.</p>
        </div>
        <button type="button" className="workspace-button workspace-button-secondary branch-refresh" onClick={load} disabled={loading || busy}>
          <RefreshCw size={15} className={loading ? "branch-spin" : ""} />
          Refresh
        </button>
      </header>

      <div className="branch-summary-grid">
        <article className="branch-summary-card">
          <span className="branch-summary-icon"><Store size={18} /></span>
          <div><small>Total branches</small><strong>{branches.length}</strong></div>
        </article>
        <article className="branch-summary-card">
          <span className="branch-summary-icon branch-summary-icon-success"><CheckCircle2 size={18} /></span>
          <div><small>Active branches</small><strong>{activeCount}</strong></div>
        </article>
        <article className="branch-summary-card">
          <span className="branch-summary-icon branch-summary-icon-muted"><CircleOff size={18} /></span>
          <div><small>Inactive branches</small><strong>{inactiveCount}</strong></div>
        </article>
      </div>

      {(error || message) && (
        <div role="status" className={`workspace-alert ${error ? "workspace-alert-error" : "workspace-alert-success"}`}>
          {error || message}
        </div>
      )}

      <section className="workspace-card branch-form-card">
        <div className="workspace-card-heading">
          <div className="workspace-card-heading-icon"><Plus size={18} /></div>
          <div>
            <h3>{editingId ? "Edit branch details" : "Add a new branch"}</h3>
            <p>{editingId ? "Branch ka naam aur code update karein." : "Apne business ke liye ek nayi location add karein."}</p>
          </div>
        </div>
        <form className="branch-form-grid" onSubmit={editingId ? saveBranchEdit : addBranch}>
          <label>
            Branch name
            <input required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Sahiwal Branch" />
          </label>
          <label>
            Branch code <span className="workspace-optional">(optional)</span>
            <span className="branch-code-field"><Code2 size={16} /><input maxLength={20} value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="e.g. SWL-01" /></span>
          </label>
          <div className="branch-form-actions">
            <button type="submit" className="workspace-button workspace-button-primary" disabled={busy}>
              <Plus size={16} /> {busy ? "Please wait..." : editingId ? "Save changes" : "Add branch"}
            </button>
            {editingId && <button type="button" className="workspace-button workspace-button-secondary" disabled={busy} onClick={() => { setEditingId(""); setName(""); setCode(""); }}>Cancel</button>}
          </div>
        </form>
      </section>

      <section className="branch-list-section">
        <div className="workspace-section-heading">
          <div><h3>Your branches</h3><p>Branch status aur details dekhein.</p></div>
          <span className="workspace-count-pill">{branches.length} {branches.length === 1 ? "branch" : "branches"}</span>
        </div>

        {loading ? (
          <div className="workspace-card branch-empty-state"><RefreshCw size={22} className="branch-spin" /><strong>Loading branches...</strong><p>Cloud se branch records load ho rahe hain.</p></div>
        ) : branches.length === 0 ? (
          <div className="workspace-card branch-empty-state"><Building2 size={28} /><strong>Abhi koi branch record nahi mila</strong><p>Database setup complete hone ke baad default branch yahan nazar aayegi.</p></div>
        ) : (
          <div className="branch-list-grid">
            {branches.map(branch => (
              <article key={branch.id} className="workspace-card branch-item-card">
                <div className="branch-item-main">
                  <span className="branch-item-icon"><Store size={19} /></span>
                  <div className="branch-item-copy">
                    <div className="branch-item-title-row"><h4>{branch.name}</h4><span className={`branch-status ${branch.is_active ? "is-active" : "is-inactive"}`}>{branch.is_active ? "Active" : "Inactive"}</span></div>
                    <p>{branch.code || "No branch code"} <span>·</span> {branch.is_default ? "Default branch" : "Additional branch"}</p>
                  </div>
                </div>
                <div className="branch-item-actions">
                  {!branch.is_default && <button type="button" className="workspace-button workspace-button-secondary" disabled={busy} onClick={() => startBranchEdit(branch)}><Pencil size={14} /> Edit</button>}
                  <button type="button" className={`workspace-button ${branch.is_active ? "workspace-button-danger" : "workspace-button-success"}`} disabled={busy || branch.is_default} onClick={() => toggleBranch(branch)}>
                    {branch.is_active ? "Deactivate" : "Activate"}
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <aside className="workspace-info-note">
        <span><Building2 size={17} /></span>
        <p>Branch-wise POS, inventory, purchases, sales, expenses, reports and local stock transfers are separated in this browser. Cloud synchronization, database-enforced branch isolation, cross-device transfers and branch-specific staff permissions are not enabled yet. Apply the Supabase branch migration only as part of the coordinated cloud rollout.</p>
      </aside>
    </div>
  );
}
