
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
const PROTECTED_KEYS = new Set([
  "alsyed_suite_users",
  "alsyed_suite_session"
]);

function isBackupKey(key) {
  return key.startsWith(PREFIX) && !PROTECTED_KEYS.has(key);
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

  function collectBusinessData() {
    const data = {};

    Object.keys(localStorage).forEach((key) => {
      if (isBackupKey(key)) {
        data[key] = localStorage.getItem(key);
      }
    });

    return data;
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

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function createBackup() {
    try {
      const data = collectBusinessData();

      const backup = {
        app: "Al Syed Business Suite",
        format: "alsyed-business-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        data
      };

      const date = new Date().toISOString().slice(0, 10);

      downloadJSON(
        backup,
        `Al-Syed-Backup-${date}.json`
      );

      setBackupInfo({
        date: new Date().toLocaleString(),
        records: Object.keys(data).length
      });

      showMessage(
        "Backup successfully download ke liye tayyar hai. File ko safe jagah par rakhein.",
        "success"
      );
    } catch (error) {
      console.error("Backup failed:", error);
      showMessage(
        "Backup nahi ban saki. Dobara koshish karein.",
        "error"
      );
    }
  }

  function handleFileSelect(event) {
    showMessage("");
    setRestoreData(null);

    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      showMessage(
        "File 20 MB se bari hai. Restore nahi ho sakta.",
        "error"
      );
      event.target.value = "";
      return;
    }

    const reader = new FileReader();

    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);

        if (
          parsed.format !== "alsyed-business-backup" ||
          parsed.version !== 1 ||
          !parsed.data ||
          typeof parsed.data !== "object" ||
          Array.isArray(parsed.data)
        ) {
          throw new Error("Invalid backup format");
        }

        const entries = Object.entries(parsed.data);

        if (
          entries.some(([key, value]) =>
            !isBackupKey(key) ||
            typeof value !== "string"
          )
        ) {
          throw new Error("Invalid backup data");
        }

        setRestoreData({
          backup: parsed,
          fileName: file.name,
          count: entries.length
        });

        showMessage(
          "Backup file verify ho gayi. Restore se pehle details check karein.",
          "success"
        );
      } catch (error) {
        console.error("Invalid backup:", error);
        showMessage(
          "Ye valid Al Syed Business Suite backup file nahi hai.",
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
      "Restore karne se current business data replace ho sakta hai. Pehle current data ki safety backup download hogi. Kya aap continue karna chahte hain?"
    );

    if (!confirmed) return;

    setBusy(true);
    showMessage("");

    try {
      const currentData = collectBusinessData();

      const safetyBackup = {
        app: "Al Syed Business Suite",
        format: "alsyed-business-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        data: currentData
      };

      downloadJSON(
        safetyBackup,
        `Al-Syed-Safety-Backup-${Date.now()}.json`
      );

      const incoming = restoreData.backup.data;

      Object.keys(localStorage).forEach((key) => {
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
        "Restore complete. Login users aur current session preserve rahe. App refresh karein.",
        "success"
      );
    } catch (error) {
      console.error("Restore failed:", error);
      showMessage(
        "Restore complete nahi ho saka. Safety backup file ko safe rakhein.",
        "error"
      );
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
    cursor: "pointer",
    boxShadow: "0 5px 14px rgba(37,99,235,0.22)"
  };

  return (
    <div style={{
      padding: "24px",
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
          <h1 style={{
            fontSize: 27,
            fontWeight: 800,
            margin: 0
          }}>
            Backup & Restore
          </h1>
          <p style={{
            color: "#64748b",
            margin: "5px 0 0",
            fontSize: 14
          }}>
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
            Accounts excluded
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
            Apne current browser mein saved business data ki JSON backup file download karein.
          </p>

          <button
            onClick={createBackup}
            style={{ ...primaryButton, width: "100%" }}
          >
            <Download size={19} />
            Download Backup
          </button>

          <p style={{
            color: "#94a3b8",
            fontSize: 12,
            marginTop: 15
          }}>
            Login users, PINs aur current session backup mein shamil nahi honge. Business settings backup mein shamil ho sakti hain.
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
            Pehle se saved Al Syed JSON backup select karke restore ke liye verify karein.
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
          {messageType === "success" ? (
            <CheckCircle2 size={21} />
          ) : (
            <AlertTriangle size={21} />
          )}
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
        <AlertTriangle
          size={22}
          color="#b45309"
          style={{ flexShrink: 0 }}
        />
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
            Doosre mobile ya computer ka data automatically is mein nahi aata.
            Restore current business data replace kar sakta hai.
            Restore se pehle safety backup download hoti hai.
            Backup file ko apne computer ya kisi safe external location par rakhein.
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
