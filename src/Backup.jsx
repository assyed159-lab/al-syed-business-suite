
import React, { useRef, useState } from "react";
import {
  collectBusinessData,
  makeBackup,
  makeCloudBackup,
  validateBackup,
  downloadJSON,
  restoreBusinessData,
  collectLegacyRecoveryData,
  makeLegacyRecoveryBackup,
  validateLegacyRecoveryArchive,
  MAX_FILE_SIZE
} from "./backupUtils.js";
import { getCloudBusinessBackup } from "./supabase.js";
import { analyzeLegacyRecoveryArchive } from "./legacyRecoveryAnalysis.js";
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

  const [backupInfo, setBackupInfo] = useState(null);
  const [cloudBackupInfo, setCloudBackupInfo] = useState(null);
  const [legacyRecoveryInfo, setLegacyRecoveryInfo] = useState(null);
  const [legacyReview, setLegacyReview] = useState(null);
  const [restoreData, setRestoreData] = useState(null);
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

  function createLegacyRecoveryBackup() {
    try {
      const data = collectLegacyRecoveryData();
      if (Object.keys(data).length === 0) {
        setLegacyRecoveryInfo({ records: 0, date: new Date().toLocaleString() });
        showMessage("Koi purana unassigned local record nahi mila.", "info");
        return;
      }
      const backup = makeLegacyRecoveryBackup(data);
      const date = new Date();
      downloadJSON(
        backup,
        `Al-Syed-Legacy-Recovery-${date.toISOString().slice(0, 10)}.json`
      );
      setLegacyRecoveryInfo({
        records: backup.recordCount,
        date: date.toLocaleString()
      });
      showMessage(
        `Legacy recovery archive download ke liye tayyar hai: ${backup.recordCount} unassigned sections. Ye data kisi business mein import nahi hua.`,
        "success"
      );
    } catch (error) {
      console.error("Legacy recovery export failed:", error);
      showMessage(error.message || "Legacy recovery archive nahi ban saka.", "error");
    }
  }

  function handleLegacyArchiveSelect(event) {
    setLegacyReview(null);
    showMessage("");
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      showMessage("Legacy archive 20 MB se bari hai.", "error");
      event.target.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        const preview = validateLegacyRecoveryArchive(parsed);
        const analysis = analyzeLegacyRecoveryArchive(parsed);
        setLegacyReview({
          fileName: file.name,
          ...preview,
          analysis
        });
        showMessage(
          "Legacy archive verify ho gayi. Ye sirf preview hai; abhi koi data import ya change nahi hua.",
          "success"
        );
      } catch (error) {
        console.error("Legacy archive review failed:", error);
        showMessage(error.message || "Legacy archive verify nahi ho saki.", "error");
        event.target.value = "";
      }
    };
    reader.onerror = () => showMessage("Legacy archive file read nahi ho saki.", "error");
    reader.readAsText(file);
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

        <section style={cardStyle}>
          <div style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: "#fff7ed",
            color: "#c2410c",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 18
          }}>
            <HardDrive size={25} />
          </div>

          <h2 style={{ fontSize: 20, fontWeight: 800, margin: 0 }}>
            Legacy Data Recovery Archive
          </h2>
          <p style={{
            color: "#64748b",
            fontSize: 14,
            lineHeight: 1.7,
            margin: "12px 0 14px"
          }}>
            Purane local records jin ka business ya branch confirm nahi, unki alag protected file download karein. Ye archive sirf owner review ke liye hai; data automatically restore ya kisi shop mein import nahi hota.
          </p>

          {legacyRecoveryInfo && (
            <div style={{ background: "#fff7ed", borderRadius: 10, padding: 12, marginBottom: 14, fontSize: 13, color: "#9a3412" }}>
              <strong>Last recovery archive:</strong> {legacyRecoveryInfo.date}
              <div>{legacyRecoveryInfo.records} unassigned sections</div>
            </div>
          )}

          <button
            onClick={createLegacyRecoveryBackup}
            style={{ ...primaryButton, width: "100%", background: "linear-gradient(135deg,#c2410c,#ea580c)" }}
          >
            <Download size={19} />
            Download Legacy Recovery Archive
          </button>

          <p style={{ color: "#94a3b8", fontSize: 12, marginTop: 15, lineHeight: 1.6 }}>
            Original browser data untouched rahega. Archive ko normal Restore button se import nahi kiya ja sakta.
          </p>

          <div style={{ marginTop: 18, paddingTop: 18, borderTop: "1px solid #fed7aa" }}>
            <h3 style={{ fontSize: 15, fontWeight: 800, margin: "0 0 8px" }}>
              Review Existing Archive
            </h3>
            <p style={{ color: "#9a3412", fontSize: 12, lineHeight: 1.6, margin: "0 0 12px" }}>
              Pehle se download ki hui Legacy Recovery JSON file yahan select karein. System sirf file verify aur preview karega; import abhi available nahi.
            </p>
            <input
              type="file"
              accept=".json,application/json"
              onChange={handleLegacyArchiveSelect}
              style={{ width: "100%", fontSize: 12 }}
            />
            {legacyReview && (
              <div style={{ marginTop: 14, padding: 13, borderRadius: 10, background: "#fff7ed", color: "#7c2d12" }}>
                <strong style={{ fontSize: 13 }}>Archive Preview</strong>
                <div style={{ fontSize: 12, marginTop: 6, overflowWrap: "anywhere" }}>{legacyReview.fileName}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, margin: "10px 0", fontSize: 12 }}>
                  <span>{legacyReview.sectionCount} sections</span>
                  <span>{legacyReview.validSections} valid</span>
                  <span>{legacyReview.invalidSections} invalid JSON</span>
                </div>
                <div style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: 7 }}>
                  {legacyReview.preview.map(item => (
                    <div key={item.key} style={{ padding: 9, borderRadius: 8, background: "#ffffff", border: "1px solid #fed7aa", fontSize: 12 }}>
                      <div style={{ fontWeight: 700, overflowWrap: "anywhere" }}>{item.key}</div>
                      <div>{item.validJson ? `${item.recordCount} records · ${item.dataType}` : "Invalid JSON · manual review required"}</div>
                    </div>
                  ))}
                </div>
                <div style={{ marginTop: 12, padding: 11, borderRadius: 8, background: "#ffffff", border: "1px solid #fed7aa", fontSize: 12 }}>
                  <strong>Data quality review</strong>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 7 }}>
                    <span>Supported: {legacyReview.analysis.supportedSections}</span>
                    <span>Unmapped: {legacyReview.analysis.unmappedSections}</span>
                    <span style={{ color: legacyReview.analysis.blockingIssues ? "#b91c1c" : "#166534" }}>Blocking: {legacyReview.analysis.blockingIssues}</span>
                    <span>Warnings: {legacyReview.analysis.reviewWarnings}</span>
                  </div>
                  {legacyReview.analysis.issues.length > 0 ? (
                    <div style={{ display: "grid", gap: 6, marginTop: 9, maxHeight: 220, overflowY: "auto" }}>
                      {legacyReview.analysis.issues.slice(0, 20).map((issue, index) => (
                        <div key={`${issue.section}-${issue.code}-${index}`} style={{ padding: 8, borderRadius: 7, background: issue.severity === "blocking" ? "#fef2f2" : "#fffbeb", color: issue.severity === "blocking" ? "#991b1b" : "#92400e" }}>
                          <strong>{issue.severity === "blocking" ? "Needs correction" : "Owner review"} · {issue.section}</strong>
                          <div>{issue.message}</div>
                        </div>
                      ))}
                      {legacyReview.analysis.totalIssues > 20 && (
                        <div>Showing first 20 of {legacyReview.analysis.totalIssues} findings.</div>
                      )}
                    </div>
                  ) : (
                    <div style={{ marginTop: 8, color: "#166534" }}>Known sections ka local data structure check pass hua.</div>
                  )}
                </div>
                <p style={{ fontSize: 11, lineHeight: 1.5, margin: "10px 0 0" }}>
                  Ye archive unassigned hai. Preview kisi business ya branch ko ownership assign nahi karta aur koi record save, delete ya upload nahi karta.
                </p>
              </div>
            )}
          </div>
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
