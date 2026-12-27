import React, { useCallback, useEffect, useState } from "react";
import {
  deactivateBusinessDevice,
  getBusinessDevices,
  getBusinessSubscription,
  getCurrentBusinessDeviceId,
  retryBusinessDeviceActivation
} from "./supabase.js";

const panel = {
  background: "#fff",
  border: "1px solid #e2e8f0",
  borderRadius: 12,
  padding: 18
};
const button = {
  border: 0,
  borderRadius: 8,
  padding: "9px 12px",
  background: "#991b1b",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer"
};
const date = value => value
  ? new Date(value).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" })
  : "—";

export default function DeviceLicensing({ onActivated }) {
  const [devices, setDevices] = useState([]);
  const [subscription, setSubscription] = useState(null);
  const [currentDeviceId] = useState(() => getCurrentBusinessDeviceId());
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [activating, setActivating] = useState(false);
  const [activating, setActivating] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [rows, license] = await Promise.all([
        getBusinessDevices(),
        getBusinessSubscription()
      ]);
      setDevices(Array.isArray(rows) ? rows : []);
      setSubscription(license);
    } catch (err) {
      setError(err.message || "Device list load nahi ho saki.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function deactivate(device) {
    if (!window.confirm("Kya aap is device ki license deactivate karna chahte hain? Is device ko dobara login par slot chahiye hoga.")) return;
    setBusyId(device.device_id);
    setError("");
    setMessage("");
    try {
      await deactivateBusinessDevice(device.device_id);
      setMessage("Device license deactivate ho gayi.");
      await load();
    } catch (err) {
      setError(err.message || "Device deactivate nahi ho saka.");
    } finally {
      setBusyId("");
    }
  }

  async function retryActivation() {
    setActivating(true);
    setError("");
    setMessage("");
    try {
      const updatedSession = await retryBusinessDeviceActivation();
      onActivated?.(updatedSession);
      setMessage("Is device ki license activation successful ho gayi.");
      await load();
    } catch (err) {
      setError(err.message || "Device activation dobara nahi ho saki.");
    } finally {
      setActivating(false);
    }
  }

  async function retryActivation() {
    setActivating(true);
    setError("");
    setMessage("");
    try {
      const updatedSession = await retryBusinessDeviceActivation();
      onActivated?.(updatedSession);
      setMessage("Is device ki license activation successful ho gayi.");
      await load();
    } catch (err) {
      setError(err.message || "Device activation dobara nahi ho saki.");
    } finally {
      setActivating(false);
    }
  }

  const activeCount = devices.filter(device => device.is_active).length;

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: 22, color: "#0f172a" }}>
      <div style={{ marginBottom: 20 }}>
        <h2 style={{ margin: 0 }}>Device Licensing</h2>
        <p style={{ color: "#64748b", margin: "6px 0 0" }}>
          Is business ke liye registered mobile aur computer manage karein.
        </p>
      </div>

      {(error || message) && (
        <div role="status" style={{
          padding: 12, borderRadius: 9, marginBottom: 16,
          background: error ? "#fef2f2" : "#ecfdf5",
          color: error ? "#b91c1c" : "#047857"
        }}>{error || message}</div>
      )}

      <section style={{ ...panel, marginBottom: 18 }}>
        <h3 style={{ marginTop: 0 }}>License Summary</h3>
        {subscription ? (
          <>
            <p><strong>Plan:</strong> {subscription.plan_code} · <strong>Status:</strong> {subscription.status}</p>
            <p><strong>Active devices:</strong> {activeCount} / {subscription.max_devices}</p>
            {subscription.status === "active"
              ? <p><strong>Paid subscription ends:</strong> {date(subscription.current_period_ends_at)}</p>
              : subscription.plan_code === "trial" && <p><strong>Free trial ends:</strong> {date(subscription.trial_ends_at)}</p>}
          </>
        ) : (
          <p style={{ color: "#64748b" }}>Is business ke liye subscription record abhi available nahi.</p>
        )}
      </section>

      <section style={panel}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0 }}>Registered Devices</h3>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={retryActivation} disabled={activating || loading || Boolean(busyId)} style={{ ...button, background: "#2563eb" }}>
              {activating ? "Activating..." : "Retry Activation"}
            </button>
            <button type="button" onClick={load} disabled={loading || Boolean(busyId) || activating} style={{ ...button, background: "#334155" }}>Refresh</button>
          </div>
        </div>
        {loading ? <p>Loading devices...</p> : devices.length === 0 ? (
          <p style={{ color: "#64748b" }}>Abhi koi device activate nahi hui. Owner/admin login par current device automatically register hoti hai.</p>
        ) : (
          <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
            {devices.map(device => (
              <article key={device.device_id} style={{
                display: "flex", justifyContent: "space-between", alignItems: "center",
                gap: 12, flexWrap: "wrap", border: "1px solid #e2e8f0",
                borderRadius: 10, padding: 14
              }}>
                <div>
                  <strong>{device.device_name}</strong>
                  <p style={{ margin: "5px 0", color: "#64748b", fontSize: 12 }}>
                    Activated: {date(device.activated_at)} · Last seen: {date(device.last_seen_at)}
                  </p>
                  <span style={{ color: device.is_active ? "#047857" : "#64748b", fontSize: 12, fontWeight: 700 }}>
                    {device.is_active ? "Active" : "Deactivated"}{device.device_id === currentDeviceId ? " · This device" : ""}
                  </span>
                </div>
                {device.is_active && device.device_id !== currentDeviceId && (
                  <button type="button" disabled={Boolean(busyId)} onClick={() => deactivate(device)} style={{ ...button, opacity: busyId ? .6 : 1 }}>
                    {busyId === device.device_id ? "Please wait..." : "Deactivate"}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <p style={{ color: "#64748b", fontSize: 12, lineHeight: 1.5, marginTop: 16 }}>
        Device identity is stored as a random ID in this browser/PWA installation; it is not hardware fingerprinting. Clearing browser data or changing browser may require a new activation. A new device can activate only when a license slot is available.
      </p>
    </div>
  );
}
