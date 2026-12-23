import React, { useRef, useState } from "react";
import { analyzeCloudBackup, MAX_CLOUD_BACKUP_SIZE } from "./backupUtils.js";
import { FileSearch, ShieldCheck, AlertTriangle } from "lucide-react";

const panel = { background: "#fff", border: "1px solid #cbd5e1", borderRadius: 14, padding: 20 };
const button = { display: "inline-flex", alignItems: "center", gap: 8, padding: "11px 15px", border: 0, borderRadius: 9, background: "#334155", color: "#fff", fontWeight: 700, cursor: "pointer" };

export default function CloudBackupInspector() {
  const inputRef = useRef(null);
  const [report, setReport] = useState(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function inspectFile(event) {
    const file = event.target.files?.[0];
    setReport(null);
    setError("");
    setFileName("");
    if (!file) return;
    if (file.size > MAX_CLOUD_BACKUP_SIZE) {
      setError("Cloud backup 50 MB se bari hai; is inspector ki limit 50 MB hai.");
      event.target.value = "";
      return;
    }
    setBusy(true);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const result = analyzeCloudBackup(parsed);
        setReport(result);
        setFileName(file.name);
      } catch (err) {
        setError(err.message || "Cloud backup inspect nahi ho saki.");
      } finally {
        setBusy(false);
      }
    };
    reader.onerror = () => {
      setError("File read nahi ho saki.");
      setBusy(false);
    };
    reader.readAsText(file);
  }

  return (
    <section style={{ ...panel, marginTop: 22 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 10 }}>
        <div style={{ width: 44, height: 44, borderRadius: 12, background: "#eef2ff", color: "#4338ca", display: "grid", placeItems: "center" }}>
          <FileSearch size={23} />
        </div>
        <div>
          <h2 style={{ margin: 0, fontSize: 20 }}>Cloud Backup Integrity Check</h2>
          <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13 }}>Export archive ko restore kiye baghair verify karein.</p>
        </div>
      </div>
      <p style={{ color: "#64748b", fontSize: 14, lineHeight: 1.65 }}>
        Apni Supabase Cloud Export JSON file select karein. Ye tool file format, business identity, table counts, duplicate IDs aur doosre business ke records ke mumkin mismatch check karta hai. Koi database ya browser business data change nahi hota.
      </p>
      <input ref={inputRef} type="file" accept=".json,application/json" onChange={inspectFile} style={{ display: "none" }} />
      <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} style={{ ...button, opacity: busy ? .6 : 1 }}>
        <FileSearch size={17} /> {busy ? "Inspecting..." : "Inspect Cloud Backup"}
      </button>
      {error && <p role="alert" style={{ color: "#b91c1c", marginBottom: 0 }}>{error}</p>}
      {report && (
        <div style={{ marginTop: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#047857", fontWeight: 700 }}>
            <ShieldCheck size={18} /> Read-only inspection complete
          </div>
          <p style={{ margin: "6px 0 12px", color: "#64748b", fontSize: 13 }}>{fileName} · {report.businessName} · {new Date(report.exportedAt).toLocaleString()}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10 }}>
            {[
              ["Tables", report.tableCount],
              ["Records", report.totalRecords],
              ["Duplicate IDs", report.duplicateStableIds],
              ["Missing IDs", report.recordsWithoutStableId],
              ["Business mismatches", report.businessIdMismatches]
            ].map(([label, value]) => (
              <div key={label} style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
                <div style={{ color: "#64748b", fontSize: 12 }}>{label}</div>
                <strong style={{ fontSize: 22 }}>{value.toLocaleString("en-PK")}</strong>
              </div>
            ))}
          </div>
          {report.warnings.length > 0 && (
            <div style={{ marginTop: 14, padding: 12, borderRadius: 10, background: "#fffbeb", color: "#92400e", fontSize: 13 }}>
              <strong style={{ display: "flex", alignItems: "center", gap: 7 }}><AlertTriangle size={16} /> Review notes</strong>
              <ul style={{ margin: "8px 0 0", paddingLeft: 20 }}>
                {report.warnings.map((warning, index) => <li key={index} style={{ marginTop: 4 }}>{warning}</li>)}
              </ul>
            </div>
          )}
          <div style={{ overflowX: "auto", marginTop: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead><tr style={{ textAlign: "left", background: "#f8fafc" }}>
                <th style={{ padding: 9 }}>Table</th><th style={{ padding: 9 }}>Records</th><th style={{ padding: 9 }}>Duplicate IDs</th><th style={{ padding: 9 }}>Missing IDs</th><th style={{ padding: 9 }}>Business mismatch</th>
              </tr></thead>
              <tbody>
                {report.tables.map(table => (
                  <tr key={table.name} style={{ borderTop: "1px solid #e2e8f0" }}>
                    <td style={{ padding: 9, fontWeight: 600 }}>{table.name}</td>
                    <td style={{ padding: 9 }}>{table.recordCount.toLocaleString("en-PK")}</td>
                    <td style={{ padding: 9 }}>{table.duplicateStableIds}</td>
                    <td style={{ padding: 9 }}>{table.recordsWithoutStableId}</td>
                    <td style={{ padding: 9 }}>{table.businessIdMismatches}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ color: "#64748b", fontSize: 12, lineHeight: 1.6, marginBottom: 0 }}>
            <strong>Important:</strong> A clean report is not proof that a cloud restore is safe. Foreign-key relationships, stock/cash reconciliation, file storage and Auth identities still need a separate restore plan and controlled recovery test. This archive is not restored by this screen.
          </p>
        </div>
      )}
    </section>
  );
}
