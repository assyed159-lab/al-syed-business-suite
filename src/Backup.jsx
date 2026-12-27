
import React, { useRef, useState } from "react";
import {
  collectBusinessData,
  makeBackup,
  makeCloudBackup,
  validateBackup,
  analyzeLegacyBackup,
  buildLegacyImportPlan,
  downloadJSON,
  restoreBusinessData,
  MAX_FILE_SIZE
} from "./backupUtils.js";
import { getCloudBusinessBackup } from "./supabase.js";
import CloudBackupInspector from "./CloudBackupInspector.jsx";
import {
  Database,
  Download,
  Upload,
  ShieldCheck,
  FileJson,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  LockKeyhole,
  HardDrive,
  Clock3
} from "lucide-react";

export default function Backup({ user }) {
  const fileRef = useRef(null);
  const auditFileRef = useRef(null);

  const [backupInfo, setBackupInfo] = useState(null);
  const [cloudBackupInfo, setCloudBackupInfo] = useState(null);
  const [restoreData, setRestoreData] = useState(null);
  const [legacyAudit, setLegacyAudit] = useState(null);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("info");
  const [busy, setBusy] = useState(false);

  const isAdmin = user?.role === "admin";

  function showMessage(text, type = "info") {
    setMessage(text);
    setMessageType(type);
  }

  function createBackup() {
    try {
      const data = collectBusinessData();
      const backup = makeBackup(data);
      const date = new Date();

      downloadJSON(
        backup,
        `Al-Syed-Backup-${date.toISOString().slice(0, 10)}.json`
      );

      setBackupInfo({
        date: date.toLocaleString(),
        records: Object.keys(data).length
      });

      showMessage(
        "Backup file download ke liye tayyar hai. Downloads folder mein file check karein.",
        "success"
      );
    } catch (error) {
      console.error("Backup failed:", error);
      showMessage(
        error.message || "Backup nahi ban saki.",
        "error"
      );
    }
  }

  async function createCloudBackup() {
    if (busy) return;
    setBusy(true);
    showMessage("");
    try {
      const result = await getCloudBusinessBackup();
      const backup = makeCloudBackup(
        result.data,
        result.business,
        new Date(result.exportedAt)
      );
      const safeName = String(result.business.name || "Business")
        .replace(/[^a-z0-9_-]+/gi, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 40) || "Business";
      downloadJSON(
        backup,
        `Al-Syed-Cloud-Backup-${safeName}-${new Date().toISOString().slice(0, 10)}.json`
      );
      setCloudBackupInfo({
        date: new Date(backup.exportedAt).toLocaleString(),
        records: backup.totalRecords,
        tables: Object.keys(backup.data).length
      });
      showMessage(
        `Supabase cloud export download ke liye tayyar hai: ${backup.totalRecords} records, ${Object.keys(backup.data).length} tables. Ye archive local Restore button se restore nahi hota.`,
        "success"
      );
    } catch (error) {
      console.error("Cloud backup failed:", error);
      showMessage(error.message || "Supabase cloud export complete nahi ho saka.", "error");
    } finally {
      setBusy(false);
    }
  }

  function handleFileSelect(event) {
    showMessage("");
    setRestoreData(null);

    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_SIZE) {
      showMessage("Backup file 20 MB se bari hai.", "error");
      event.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const entries = validateBackup(parsed);

        setRestoreData({
          backup: parsed,
          fileName: file.name,
          count: entries.length
        });

        showMessage(
          "Backup verify ho gayi. Restore se pehle details check karein.",
          "success"
        );
      } catch (error) {
        console.error("Backup verification failed:", error);
        showMessage(
          error.message || "Ye valid backup file nahi hai.",
          "error"
        );
      }
    };

    reader.onerror = () => {
      showMessage("File read nahi ho saki.", "error");
    };

    reader.readAsText(file);
  }


  function handleLegacyAuditFile(event) {
    setLegacyAudit(null);
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      showMessage("Backup file 20 MB se bari hai.", "error");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const report = analyzeLegacyBackup(parsed);
        const importPlan = buildLegacyImportPlan(parsed);
        setLegacyAudit({ fileName: file.name, report, importPlan });
        showMessage("Legacy backup ka read-only inspection complete ho gaya. Koi data change nahi hua.", "success");
      } catch (error) {
        showMessage(error.message || "Is file ka safe inspection nahi ho saka.", "error");
      }
    };
    reader.onerror = () => showMessage("File read nahi ho saki.", "error");
    reader.readAsText(file);
  }

  function restoreBackup() {
    if (!restoreData || busy) return;

    const confirmed = window.confirm(
      "WARNING: Restore current business data replace kar sakta hai. Pehle safety backup download hogi. Kya aap waqai continue karna chahte hain?"
    );
    if (!confirmed) return;

    setBusy(true);
    showMessage("");

    try {
      const previousData = collectBusinessData();
      const safetyBackup = makeBackup(previousData);
      downloadJSON(
        safetyBackup,
        `Al-Syed-Safety-Backup-${Date.now()}.json`
      );

      const result = restoreBusinessData(restoreData.backup);
      if (!result.success) {
        if (result.rollbackSucceeded) {
          showMessage(
            "Restore fail hua. Purana business data successfully wapas aa gaya. Safety backup file bhi sambhal kar rakhein. Error: " + result.error,
            "error"
          );
        } else {
          showMessage(
            "Restore aur automatic recovery dono fail hue. Safety backup file ko delete na karein. Error: " + result.error,
            "error"
          );
        }
        return;
      }

      setRestoreData(null);
      if (fileRef.current) fileRef.current.value = "";
      showMessage(
        `Restore complete: ${result.restoredSections} data sections restore huay. Login account aur Supabase session preserve rahe. App refresh karein.`,
        "success"
      );
    } catch (error) {
      console.error("Restore failed:", error);
      showMessage(error.message || "Restore complete nahi ho saka. Existing data ko change nahi kiya gaya.", "error");
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <div className="p-6 rounded-2xl border bg-white">
        <h2 className="text-xl font-bold">Access Denied</h2>
        <p>Backup & Restore sirf Admin use kar sakta hai.</p>
      </div>
    );
  }

  const cardStyle = {
    background: "#ffffff",
    border: "1px solid #e2e8f0",
    borderRadius: 20,
    padding: 24,
    boxShadow: "0 5px 20px rgba(15,23,42,0.04)"
  };

  const primaryButton = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: "13px 20px",
    border: "none",
    borderRadius: 12,
    background: "linear-gradient(135deg,#1d4ed8,#2563eb)",
    color: "#ffffff",
    fontWeight: 700,
    cursor: "pointer"
  };

  return (
    <div style={{
      padding: 24,
      maxWidth: 1100,
      margin: "0 auto",
      color: "#0f172a"
    }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: 16,
        marginBottom: 28,
        flexWrap: "wrap"
      }}>
        <div style={{
          width: 58,
          height: 58,
          borderRadius: 17,
          background: "linear-gradient(135deg,#1e3a8a,#3b82f6)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "white"
        }}>
          <Database size={29} />
        </div>

        <div>
          <h1 style={{ fontSize: 27, fontWeight: 800, margin: 0 }}>
            Backup & Restore
          </h1>
          <p style={{ color: "#64748b", margin: "5px 0 0", fontSize: 14 }}>
            Al Syed Business Suite · Data Protection Center
          </p>
        </div>

        <div style={{
          marginLeft: "auto",
          display: "flex",
          alignItems: "center",
          gap: 7,
          background: "#ecfdf5",
          color: "#047857",
          padding: "9px 13px",
          borderRadius: 30,
          fontSize: 12,
          fontWeight: 700
        }}>
          <ShieldCheck size={17} />
          ADMIN ACCESS
        </div>
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))",
        gap: 16,
        marginBottom: 22
      }}>
        <div style={cardStyle}>
          <div style={{ color: "#2563eb", marginBottom: 12 }}>
            <HardDrive size={25} />
          </div>
          <p style={{ color: "#64748b", fontSize: 13, margin: 0 }}>
            Local Data Sections
          </p>
          <h2 style={{ fontSize: 27, margin: "7px 0 0" }}>
            {backupInfo?.records ?? "—"}
          </h2>
        </div>

        <div style={cardStyle}>
          <div style={{ color: "#059669", marginBottom: 12 }}>
            <Clock3 size={25} />
          </div>
          <p style={{ color: "#64748b", fontSize: 13, margin: 0 }}>
            Last Local Backup
          </p>
          <h2 style={{ fontSize: 17, margin: "10px 0 0" }}>
            {backupInfo?.date || "Not created yet"}
          </h2>
        </div>

        <div style={cardStyle}>
          <div style={{ color: "#7c3aed", marginBottom: 12 }}>
            <LockKeyhole size={25} />
          </div>
          <p style={{ color: "#64748b", fontSize: 13, margin: 0 }}>
            Login Security
          </p>
          <h2 style={{ fontSize: 17, margin: "10px 0 0" }}>
            Accounts and sessions excluded
          </h2>
        </div>
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))",
        gap: 20
      }}>
        <section style={cardStyle}>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: "#eff6ff",
            color: "#2563eb",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 18
          }}>
            <Download size={25} />
          </div>

          <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>
            Create Backup
          </h2>

          <p style={{
            color: "#64748b",
            fontSize: 14,
            lineHeight: 1.7,
            margin: "12px 0 22px"
          }}>
            Is browser mein saved local business data ki JSON backup file download karein.
          </p>

          <button
            onClick={createBackup}
            style={{ ...primaryButton, width: "100%" }}
          >
            <Download size={19} />
            Download Backup
          </button>

          <p style={{ color: "#94a3b8", fontSize: 12, marginTop: 15 }}>
            Login accounts, passwords aur Supabase session tokens backup mein shamil nahi honge.
          </p>
        </section>

        <section style={cardStyle}>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: "#ecfdf5",
            color: "#047857",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 18
          }}>
            <Database size={25} />
          </div>

          <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>
            Supabase Cloud Export
          </h2>

          <p style={{
            color: "#64748b",
            fontSize: 14,
            lineHeight: 1.7,
            margin: "12px 0 14px"
          }}>
            Online admin login ke zariye is business ka cloud data JSON archive mein download karein. Sales, purchases, inventory, customers, suppliers, branches, cash ledger aur related records shamil honge.
          </p>

          {cloudBackupInfo && (
            <div style={{ background: "#f8fafc", borderRadius: 10, padding: 12, marginBottom: 14, fontSize: 13, color: "#475569" }}>
              <strong>Last cloud export:</strong> {cloudBackupInfo.date}
              <div>{cloudBackupInfo.records} records · {cloudBackupInfo.tables} tables</div>
            </div>
          )}

          <button
            onClick={createCloudBackup}
            disabled={busy}
            style={{ ...primaryButton, width: "100%", opacity: busy ? 0.6 : 1 }}
          >
            <Download size={19} />
            {busy ? "Preparing Cloud Export..." : "Download Cloud Backup"}
          </button>

          <p style={{ color: "#94a3b8", fontSize: 12, marginTop: 15, lineHeight: 1.6 }}>
            Auth passwords, login sessions aur Storage files shamil nahi. Ye export archive hai, one-click cloud restore nahi. Export ke waqt sales/stock changes rok dein.
          </p>
        </section>


        <div style={{ gridColumn: "1 / -1" }}><CloudBackupInspector /></div>

        <section style={{ ...cardStyle, gridColumn: "1 / -1" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
            <div style={{ width: 46, height: 46, borderRadius: 13, background: "#fffbeb", color: "#b45309", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <ShieldCheck size={24} />
            </div>
            <div>
              <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>Legacy Backup Dry-Run</h2>
              <p style={{ color: "#64748b", fontSize: 13, margin: "4px 0 0" }}>Purani local backup ko import kiye baghair inspect karein.</p>
            </div>
          </div>
          <p style={{ color: "#64748b", fontSize: 14, lineHeight: 1.7 }}>
            Apni purani Al Syed browser backup JSON file select karein. Report data sections, records, branch-scoped sections aur possible ID conflicts dikhayegi. Is inspection mein local data ya Supabase par koi write, delete ya overwrite nahi hota.
          </p>
          <input ref={auditFileRef} type="file" accept=".json,application/json" onChange={handleLegacyAuditFile} style={{ display: "none" }} />
          <button onClick={() => auditFileRef.current?.click()} style={{ ...primaryButton, background: "linear-gradient(135deg,#92400e,#d97706)" }}>
            <FileJson size={18} /> Inspect Local Backup (Read-only)
          </button>
          {legacyAudit && (
            <div style={{ marginTop: 18, padding: 16, borderRadius: 12, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
              <strong>{legacyAudit.fileName}</strong>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))", gap: 12, marginTop: 14 }}>
                {[
                  ["Sections", legacyAudit.report.sectionCount],
                  ["Array records", legacyAudit.report.totalArrayRecords],
                  ["Possible duplicate IDs", legacyAudit.report.duplicateStableIds],
                  ["Records without ID", legacyAudit.report.recordsWithoutStableId],
                  ["Branch-scoped sections", legacyAudit.report.branchScopedSections],
                  ["Unscoped sections", legacyAudit.report.legacyUnscopedSections]
                ].map(([label, value]) => (
                  <div key={label} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
                    <div style={{ color: "#64748b", fontSize: 12 }}>{label}</div>
                    <strong style={{ fontSize: 22 }}>{value}</strong>
                  </div>
                ))}
              </div>
              <div style={{ overflowX: "auto", marginTop: 16 }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, textAlign: "left" }}>
                  <thead><tr style={{ background: "#e2e8f0" }}>
                    {["Local key", "Shape", "Records", "Duplicate IDs", "Missing IDs", "Branch scope"].map(label => <th key={label} style={{ padding: 9 }}>{label}</th>)}
                  </tr></thead>
                  <tbody>
                    {legacyAudit.report.sections.map(section => (
                      <tr key={section.key} style={{ borderBottom: "1px solid #e2e8f0" }}>
                        <td style={{ padding: 9, wordBreak: "break-all" }}>{section.key}</td>
                        <td style={{ padding: 9 }}>{section.shape}</td>
                        <td style={{ padding: 9 }}>{section.recordCount ?? "—"}</td>
                        <td style={{ padding: 9 }}>{section.duplicateStableIds}</td>
                        <td style={{ padding: 9 }}>{section.recordsWithoutStableId ?? "—"}</td>
                        <td style={{ padding: 9 }}>{section.branchScoped ? "Yes" : "No / legacy"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <section style={{ marginTop: 20, paddingTop: 18, borderTop: "1px solid #e2e8f0" }}>
                <h3 style={{ margin: "0 0 6px", fontSize: 16 }}>Cloud Migration Mapping Preview</h3>
                <p style={{ color: "#64748b", fontSize: 12, lineHeight: 1.6, margin: "0 0 12px" }}>
                  Ye sirf candidate mapping aur review blockers dikhata hai. Abhi koi Import button nahi hai; koi local ya cloud record change nahi hota.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 9, marginBottom: 14 }}>
                  {[
                    ["Mapped candidates", legacyAudit.importPlan.mappedSectionCount],
                    ["Manual review", legacyAudit.importPlan.unmappedSectionCount],
                    ["ID conflict sections", legacyAudit.importPlan.blockedSectionCount],
                    ["Financial sections", legacyAudit.importPlan.financialSectionCount]
                  ].map(([label, value]) => (
                    <div key={label} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 9, padding: 10 }}>
                      <div style={{ color: "#64748b", fontSize: 11 }}>{label}</div>
                      <strong style={{ fontSize: 20 }}>{value}</strong>
                    </div>
                  ))}
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", minWidth: 760, borderCollapse: "collapse", fontSize: 11, textAlign: "left", background: "#fff" }}>
                    <thead>
                      <tr style={{ background: "#e2e8f0" }}>
                        {["Local section", "Candidate cloud destination", "Records", "Branch scope", "Readiness", "Review checks"].map(label => (
                          <th key={label} style={{ padding: 9, verticalAlign: "top" }}>{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {legacyAudit.importPlan.sections.map(section => (
                        <tr key={section.sourceKey} style={{ borderTop: "1px solid #e2e8f0" }}>
                          <td style={{ padding: 9, verticalAlign: "top", overflowWrap: "anywhere" }}>{section.sourceKey}</td>
                          <td style={{ padding: 9, verticalAlign: "top" }}>{section.candidateTarget}</td>
                          <td style={{ padding: 9, verticalAlign: "top" }}>{section.recordCount ?? "—"}</td>
                          <td style={{ padding: 9, verticalAlign: "top" }}>
                            {section.sourceScope === "branch"
                              ? (section.sourceBranchId || "Unknown branch")
                              : "Unscoped / legacy"}
                          </td>
                          <td style={{ padding: 9, verticalAlign: "top" }}>
                            <strong style={{
                              display: "inline-block",
                              borderRadius: 20,
                              padding: "4px 7px",
                              color: section.status === "blocked" ? "#b91c1c" : section.status === "manual-review" ? "#92400e" : "#1d4ed8",
                              background: section.status === "blocked" ? "#fef2f2" : section.status === "manual-review" ? "#fffbeb" : "#eff6ff",
                              whiteSpace: "nowrap"
                            }}>
                              {section.status.replace(/-/g, " ")}
                            </strong>
                          </td>
                          <td style={{ padding: 9, verticalAlign: "top" }}>
                            <ul style={{ margin: 0, paddingLeft: 16 }}>
                              {section.reviewItems.map((item, index) => <li key={`${section.sourceKey}-${index}`} style={{ marginBottom: 4 }}>{item}</li>)}
                            </ul>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p style={{ color: "#92400e", fontSize: 12, lineHeight: 1.6, margin: "12px 0 0" }}>
                  <strong>Import remains disabled.</strong> Financial, branch, identity and settings reconciliation must be completed and tested against an isolated cloud database before any production migration.
                </p>
              </section>
              <ul style={{ color: "#92400e", fontSize: 12, lineHeight: 1.7, marginTop: 14 }}>
                {legacyAudit.report.warnings.map(warning => <li key={warning}>{warning}</li>)}
              </ul>
            </div>
          )}
        </section>

        <section style={cardStyle}>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: "#fef2f2",
            color: "#dc2626",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 18
          }}>
            <RefreshCw size={25} />
          </div>

          <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>
            Restore Backup
          </h2>

          <p style={{
            color: "#64748b",
            fontSize: 14,
            lineHeight: 1.7,
            margin: "12px 0 18px"
          }}>
            Pehle se saved Al Syed JSON backup select karke verify karein.
          </p>

          <button
            onClick={() => fileRef.current?.click()}
            style={{
              width: "100%",
              padding: 19,
              borderRadius: 14,
              border: "2px dashed #cbd5e1",
              background: "#f8fafc",
              cursor: "pointer",
              color: "#334155",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 9
            }}
          >
            <Upload size={27} color="#2563eb" />
            <strong>Choose Backup File</strong>
            <span style={{ color: "#94a3b8", fontSize: 12 }}>
              JSON file · Maximum 20 MB
            </span>
          </button>

          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileSelect}
            style={{ display: "none" }}
          />

          {restoreData && (
            <div style={{
              marginTop: 17,
              padding: 15,
              background: "#f1f5f9",
              borderRadius: 13
            }}>
              <div style={{
                display: "flex",
                gap: 9,
                alignItems: "center",
                marginBottom: 10
              }}>
                <FileJson color="#2563eb" size={22} />
                <strong style={{ fontSize: 14 }}>
                  Backup Verified
                </strong>
              </div>

              <p style={{ fontSize: 13, margin: "6px 0" }}>
                File: {restoreData.fileName}
              </p>
              <p style={{ fontSize: 13, margin: "6px 0" }}>
                Sections: {restoreData.count}
              </p>
              <p style={{ fontSize: 13, margin: "6px 0" }}>
                Date: {restoreData.backup.exportedAt || "Not available"}
              </p>

              <button
                onClick={restoreBackup}
                disabled={busy}
                style={{
                  ...primaryButton,
                  width: "100%",
                  marginTop: 12,
                  background: "linear-gradient(135deg,#b91c1c,#ef4444)",
                  opacity: busy ? 0.6 : 1
                }}
              >
                <RefreshCw size={18} />
                {busy ? "Restoring..." : "Confirm Restore"}
              </button>
            </div>
          )}
        </section>
      </div>

      {message && (
        <div style={{
          marginTop: 20,
          padding: 16,
          borderRadius: 13,
          display: "flex",
          alignItems: "flex-start",
          gap: 11,
          background: messageType === "success"
            ? "#ecfdf5"
            : messageType === "error"
            ? "#fef2f2"
            : "#eff6ff",
          color: messageType === "success"
            ? "#047857"
            : messageType === "error"
            ? "#b91c1c"
            : "#1d4ed8"
        }}>
          {messageType === "success"
            ? <CheckCircle2 size={21} />
            : <AlertTriangle size={21} />}
          <span style={{ fontSize: 14, lineHeight: 1.6 }}>
            {message}
          </span>
        </div>
      )}

      <div style={{
        marginTop: 22,
        padding: 18,
        borderRadius: 15,
        background: "#fffbeb",
        border: "1px solid #fde68a",
        display: "flex",
        gap: 12,
        alignItems: "flex-start"
      }}>
        <AlertTriangle size={22} color="#b45309" />
        <div>
          <strong style={{ color: "#92400e", fontSize: 14 }}>
            Important Data Safety Notice
          </strong>
          <p style={{
            color: "#92400e",
            fontSize: 13,
            lineHeight: 1.7,
            margin: "6px 0 0"
          }}>
            Local Backup sirf isi browser ka data save karti hai. Supabase Cloud Export alag file hoti hai aur local Restore button se restore nahi hoti. Cloud export mein Auth passwords, sessions aur Storage files shamil nahi. Dono backup files ko secure jagah par rakhein; business data sensitive hota hai.
          </p>
        </div>
      </div>

      <div style={{
        textAlign: "center",
        color: "#94a3b8",
        fontSize: 12,
        marginTop: 24
      }}>
        Al Syed Group · Al Syed Business Suite
      </div>
    </div>
  );
}
