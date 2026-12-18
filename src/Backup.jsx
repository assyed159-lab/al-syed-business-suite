
import React, { useRef, useState } from "react";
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

const PREFIX = "alsyed_suite_";
const BACKUP_FORMAT = "alsyed-business-backup";
const BACKUP_VERSION = 1;
const MAX_FILE_SIZE = 20 * 1024 * 1024;

const PROTECTED_KEYS = new Set([
  "alsyed_suite_users",
  "alsyed_suite_session",
  "alsyed_suite_supabase_session",
  "alsyed_suite_local_recovery_journal"
]);

function isBackupKey(key) {
  return (
    typeof key === "string" &&
    key.startsWith(PREFIX) &&
    !PROTECTED_KEYS.has(key)
  );
}

function collectBusinessData() {
  const data = {};

  Object.keys(localStorage).forEach(key => {
    if (isBackupKey(key)) {
      const value = localStorage.getItem(key);

      if (value !== null) {
        data[key] = value;
      }
    }
  });

  return data;
}

function makeBackup(data) {
  return {
    app: "Al Syed Business Suite",
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data
  };
}

function downloadJSON(data, filename) {
  const blob = new Blob(
    [JSON.stringify(data, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function validateBackup(parsed) {
  if (
    !parsed ||
    parsed.format !== BACKUP_FORMAT ||
    parsed.version !== BACKUP_VERSION ||
    !parsed.data ||
    typeof parsed.data !== "object" ||
    Array.isArray(parsed.data)
  ) {
    throw new Error("Backup format valid nahi hai.");
  }

  const entries = Object.entries(parsed.data);

  for (const [key, value] of entries) {
    if (!isBackupKey(key) || typeof value !== "string") {
      throw new Error("Backup mein invalid ya protected data mila.");
    }

    try {
      JSON.parse(value);
    } catch {
      throw new Error("Backup ke andar data corrupt hai.");
    }
  }

  return entries;
}

export default function Backup({ user }) {
  const fileRef = useRef(null);

  const [backupInfo, setBackupInfo] = useState(null);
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

    let oldData = {};

    try {
      oldData = collectBusinessData();

      const safetyBackup = makeBackup(oldData);

      downloadJSON(
        safetyBackup,
        `Al-Syed-Safety-Backup-${Date.now()}.json`
      );

      const incoming = restoreData.backup.data;

      // Remove only application business data.
      // Login accounts and Supabase sessions are preserved.
      Object.keys(localStorage).forEach(key => {
        if (isBackupKey(key)) {
          localStorage.removeItem(key);
        }
      });

      Object.entries(incoming).forEach(([key, value]) => {
        localStorage.setItem(key, value);
      });

      setRestoreData(null);

      if (fileRef.current) {
        fileRef.current.value = "";
      }

      showMessage(
        "Restore complete. Login account aur Supabase session preserve rahe. App refresh karein.",
        "success"
      );
    } catch (error) {
      console.error("Restore failed:", error);

      // Attempt to recover the previous business data.
      try {
        Object.keys(localStorage).forEach(key => {
          if (isBackupKey(key)) {
            localStorage.removeItem(key);
          }
        });

        Object.entries(oldData).forEach(([key, value]) => {
          localStorage.setItem(key, value);
        });

        showMessage(
          "Restore fail hua. Purana browser data wapas restore karne ki koshish ki gayi. Safety backup file bhi check karein.",
          "error"
        );
      } catch (rollbackError) {
        console.error("Recovery failed:", rollbackError);

        showMessage(
          "Restore aur recovery dono mein error aaya. Safety backup file ko delete na karein.",
          "error"
        );
      }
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
            Saved Data Sections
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
            Last Backup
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
            Is browser mein saved business data ki JSON backup file download karein.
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
            Ye backup isi browser ke local business data ki copy hai.
            Supabase cloud database ka backup nahi hai.
            Doosre mobile ya computer ka data is mein automatically nahi aata.
            Restore current browser business data replace kar sakta hai.
            Backup file ko safe jagah par rakhein.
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
