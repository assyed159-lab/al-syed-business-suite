
import React, { useRef, useState } from "react";

const PREFIX = "alsyed_suite_";
const USERS_KEY = "alsyed_suite_users";

export default function Backup({ user }) {
  const fileRef = useRef(null);
  const [backupInfo, setBackupInfo] = useState(null);
  const [restoreData, setRestoreData] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const isAdmin = user?.role === "admin";

  function collectBusinessData() {
    const data = {};

    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith(PREFIX) && key !== USERS_KEY) {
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
    URL.revokeObjectURL(url);
  }

  function createBackup() {
    try {
      const data = collectBusinessData();

      const backup = {
        app: "Al Syed Business Suite",
        format: "alsyed-business-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        data,
      };

      const date = new Date().toISOString().slice(0, 10);
      downloadJSON(backup, `Al-Syed-Backup-${date}.json`);

      setBackupInfo({
        date: new Date().toLocaleString(),
        records: Object.keys(data).length,
      });

      setMessage("Backup file download ho gayi. Isay safe jagah par rakhain.");
    } catch (error) {
      console.error("Backup failed:", error);
      setMessage("Backup nahi ban saki. Dobara koshish karein.");
    }
  }

  function handleFileSelect(event) {
    setMessage("");
    setRestoreData(null);

    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      setMessage("File 20 MB se bari hai. Restore nahi ho sakta.");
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
            !key.startsWith(PREFIX) ||
            key === USERS_KEY ||
            typeof value !== "string"
          )
        ) {
          throw new Error("Invalid backup data");
        }

        setRestoreData({
          backup: parsed,
          fileName: file.name,
          count: entries.length,
        });

        setMessage("Backup file verify ho gayi. Restore se pehle details check karein.");
      } catch (error) {
        console.error("Invalid backup:", error);
        setMessage("Ye valid Al Syed backup file nahi hai.");
      }
    };

    reader.onerror = () => {
      setMessage("File read nahi ho saki.");
    };

    reader.readAsText(file);
  }

  function restoreBackup() {
    if (!restoreData || busy) return;

    const confirmed = window.confirm(
      "Restore karne se current business data replace ho sakta hai. Pehle current data ka safety backup download hoga. Kya aap continue karna chahte hain?"
    );

    if (!confirmed) return;

    setBusy(true);
    setMessage("");

    try {
      const currentData = collectBusinessData();

      const safetyBackup = {
        app: "Al Syed Business Suite",
        format: "alsyed-business-backup",
        version: 1,
        exportedAt: new Date().toISOString(),
        data: currentData,
      };

      downloadJSON(
        safetyBackup,
        `Al-Syed-Safety-Backup-${Date.now()}.json`
      );

      const incoming = restoreData.backup.data;

      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith(PREFIX) && key !== USERS_KEY) {
          localStorage.removeItem(key);
        }
      });

      Object.entries(incoming).forEach(([key, value]) => {
        localStorage.setItem(key, value);
      });

      setMessage(
        "Restore complete. App ko refresh karein. Login accounts preserve kiye gaye hain."
      );

      setRestoreData(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (error) {
      console.error("Restore failed:", error);
      setMessage(
        "Restore complete nahi ho saka. Safety backup file download hui ho to use safe rakhein."
      );
    } finally {
      setBusy(false);
    }
  }

  if (!isAdmin) {
    return (
      <div className="p-6">
        <h2 className="text-xl font-bold">Access Denied</h2>
        <p>Backup & Restore sirf Admin use kar sakta hai.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4">
      <div>
        <h1 className="text-2xl font-bold">Backup & Restore</h1>
        <p className="mt-1 text-sm text-gray-500">
          Business data ki backup copy banayein ya pehle se saved backup restore karein.
        </p>
      </div>

      <div className="rounded-xl border p-5 space-y-3">
        <h2 className="text-lg font-semibold">Create Backup</h2>
        <p className="text-sm text-gray-600">
          Current browser mein saved business data ki JSON file download hogi.
          Login accounts aur PINs is file mein shamil nahi honge.
        </p>

        <button
          onClick={createBackup}
          className="rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white"
        >
          Download Backup
        </button>

        {backupInfo && (
          <p className="text-sm text-green-700">
            Last backup: {backupInfo.date} · Data sections: {backupInfo.records}
          </p>
        )}
      </div>

      <div className="rounded-xl border p-5 space-y-3">
        <h2 className="text-lg font-semibold">Restore Backup</h2>
        <p className="text-sm text-gray-600">
          Sirf Al Syed Business Suite ki JSON backup file select karein.
          Restore se pehle current data ki safety backup file download hogi.
        </p>

        <input
          ref={fileRef}
          type="file"
          accept=".json,application/json"
          onChange={handleFileSelect}
          className="block w-full text-sm"
        />

        {restoreData && (
          <div className="rounded-lg bg-gray-100 p-4 text-sm">
            <p><strong>File:</strong> {restoreData.fileName}</p>
            <p><strong>Backup date:</strong> {restoreData.backup.exportedAt || "Not available"}</p>
            <p><strong>Data sections:</strong> {restoreData.count}</p>

            <button
              onClick={restoreBackup}
              disabled={busy}
              className="mt-4 rounded-lg bg-red-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Restoring..." : "Confirm Restore"}
            </button>
          </div>
        )}
      </div>

      {message && (
        <div className="rounded-lg border p-4 text-sm" role="status">
          {message}
        </div>
      )}

      <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <strong>Important:</strong> Backup file ko apne computer ya kisi safe
        external location par bhi save karein. Ye backup sirf isi browser ke
        local data ka hai; doosre device ka data is mein automatically nahi aata.
        Restore current business data replace kar sakta hai.
      </div>
    </div>
  );
}
