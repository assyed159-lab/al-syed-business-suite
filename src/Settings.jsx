
import React, { useEffect, useState } from "react";
import {
  Store, Phone, MapPin, Globe, Receipt,
  Save, RotateCcw, CheckCircle, Settings as SettingsIcon,
  Mail, ShieldCheck, Image as ImageIcon, Upload, Trash2
} from "lucide-react";

import { getCloudBusinessSettings, saveCloudBusinessSettings, getCloudSessionContext, requestEmailChange, getCloudBusinessBranding, uploadCloudBusinessLogo, removeCloudBusinessLogo } from "./supabase.js";

const STORAGE_KEY = "alsyed_suite_business_settings";
const SESSION_KEY = "alsyed_suite_supabase_session";

const defaultSettings = {
  businessName: "Al Syed Business Suite",
  phone: "",
  address: "",
  currency: "PKR",
  dateFormat: "DD/MM/YYYY",
  invoiceFooter: "Thank you for your business!",
  receiptMessage: "We appreciate your trust.",
  taxEnabled: false,
  taxRate: 0,
  taxLabel: "Tax",
  taxMode: "exclusive"
};

function loadSettings() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved
      ? { ...defaultSettings, ...JSON.parse(saved) }
      : defaultSettings;
  } catch {
    return defaultSettings;
  }
}

function getCurrentAccountEmail() {
  try {
    const session = JSON.parse(
      localStorage.getItem(SESSION_KEY) || "null"
    );
    return session?.user?.email || "";
  } catch {
    return "";
  }
}

export default function Settings() {
  const [form, setForm] = useState({ ...defaultSettings });
  const [message, setMessage] = useState("");
  const [cloudStatus, setCloudStatus] = useState("loading");
  const [saving, setSaving] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [currentEmail, setCurrentEmail] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [emailLoading, setEmailLoading] = useState(false);
  const [branding, setBranding] = useState(null);
  const [brandingStatus, setBrandingStatus] = useState("loading");
  const [brandingMessage, setBrandingMessage] = useState("");
  const [brandingBusy, setBrandingBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setCurrentEmail(getCurrentAccountEmail());
    const session = getCloudSessionContext();

    if (!session.online) {
      setForm(loadSettings());
      setCloudStatus("offline");
      return () => { active = false; };
    }

    setCloudStatus("loading");
    getCloudBusinessSettings()
      .then(settings => {
        if (!active) return;
        const cached = loadSettings();
        const cloud = settings || {};
        const next = {
          ...defaultSettings,
          ...cached,
          ...cloud,
          businessName: cloud.businessName || cached.businessName || defaultSettings.businessName,
          phone: cloud.phone ?? cached.phone ?? "",
          address: cloud.address ?? cached.address ?? "",
          currency: cloud.currency ?? cached.currency ?? defaultSettings.currency,
          dateFormat: cloud.dateFormat ?? cached.dateFormat ?? defaultSettings.dateFormat,
          invoiceFooter: cloud.invoiceFooter ?? cached.invoiceFooter ?? defaultSettings.invoiceFooter,
          receiptMessage: cloud.receiptMessage ?? cached.receiptMessage ?? defaultSettings.receiptMessage,
          taxEnabled: cloud.taxEnabled ?? cached.taxEnabled ?? defaultSettings.taxEnabled,
          taxRate: cloud.taxRate ?? cached.taxRate ?? defaultSettings.taxRate,
          taxLabel: cloud.taxLabel ?? cached.taxLabel ?? defaultSettings.taxLabel,
          taxMode: cloud.taxMode ?? cached.taxMode ?? defaultSettings.taxMode
        };
        setForm(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setCloudStatus("ready");
      })
      .catch(error => {
        if (!active) return;
        setForm(loadSettings());
        setCloudStatus("error");
        setMessage(error?.message || "Cloud business settings load nahi ho sakin.");
      });

    return () => { active = false; };
  }, [reloadKey]);

  useEffect(() => {
    let active = true;
    let requestVersion = 0;

    const loadBranding = () => {
      const version = ++requestVersion;
      setBranding(null);
      setBrandingMessage("");
      const session = getCloudSessionContext();
      if (!session.online) {
        setBrandingStatus("offline");
        return;
      }

      setBrandingStatus("loading");
      getCloudBusinessBranding()
        .then(result => {
          if (!active || version !== requestVersion) return;
          setBranding(result);
          setBrandingStatus("ready");
        })
        .catch(error => {
          if (!active || version !== requestVersion) return;
          setBranding(null);
          setBrandingStatus("unavailable");
          setBrandingMessage(
            error?.message || "White-label branding abhi configure nahi hui."
          );
        });
    };

    loadBranding();
    window.addEventListener("businessContextChanged", loadBranding);
    return () => {
      active = false;
      window.removeEventListener("businessContextChanged", loadBranding);
    };
  }, [reloadKey]);

  const handleLogoUpload = async event => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || brandingBusy) return;
    const requestedBusinessId = getCloudSessionContext().businessId;
    setBrandingBusy(true);
    setBrandingMessage("");
    try {
      const updated = await uploadCloudBusinessLogo(file);
      if (getCloudSessionContext().businessId !== requestedBusinessId) return;
      setBranding(updated);
      setBrandingMessage("Shop logo successfully save ho gaya.");
      window.dispatchEvent(new Event("businessBrandingUpdated"));
    } catch (error) {
      if (getCloudSessionContext().businessId !== requestedBusinessId) return;
      setBrandingMessage(error?.message || "Logo upload nahi ho saka.");
    } finally {
      setBrandingBusy(false);
    }
  };

  const handleLogoRemove = async () => {
    if (brandingBusy || !window.confirm("Kya aap shop ka custom logo remove karna chahte hain?")) return;
    const requestedBusinessId = getCloudSessionContext().businessId;
    setBrandingBusy(true);
    setBrandingMessage("");
    try {
      const updated = await removeCloudBusinessLogo();
      if (getCloudSessionContext().businessId !== requestedBusinessId) return;
      setBranding(updated);
      setBrandingMessage("Custom logo remove ho gaya. Default Al Syed branding use hogi.");
      window.dispatchEvent(new Event("businessBrandingUpdated"));
    } catch (error) {
      if (getCloudSessionContext().businessId !== requestedBusinessId) return;
      setBrandingMessage(error?.message || "Logo remove nahi ho saka.");
    } finally {
      setBrandingBusy(false);
    }
  };


  const updateField = (field, value) => {
    setForm(previous => ({
      ...previous,
      [field]: value
    }));
    setMessage("");
  };

  const saveSettings = async event => {
    event.preventDefault();
    if (saving) return;
    if (cloudStatus !== "ready" && cloudStatus !== "offline") {
      setMessage("Cloud settings load hone ke baad dobara save karein.");
      return;
    }

    setSaving(true);
    try {
      if (cloudStatus === "ready") {
        const saved = await saveCloudBusinessSettings(form);
        const next = { ...defaultSettings, ...saved };
        setForm(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        setMessage("Business settings Supabase mein save ho gayi hain aur authorized devices par sync hongi.");
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(form));
        setMessage("Offline settings sirf is browser mein save hui hain. Internet aane par cloud mein save karein.");
      }
      window.dispatchEvent(new Event("businessSettingsUpdated"));
    } catch (error) {
      console.error("Settings save failed:", error);
      setMessage(error?.message || "Unable to save settings. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const resetSettings = async () => {
    const confirmed = window.confirm(
      "Reset business preferences to their default values? Business name will stay unchanged."
    );
    if (!confirmed || saving) return;

    const next = { ...defaultSettings, businessName: form.businessName || defaultSettings.businessName };
    if (cloudStatus !== "ready" && cloudStatus !== "offline") {
      setMessage("Cloud settings load hone ke baad reset karein.");
      return;
    }

    setSaving(true);
    try {
      if (cloudStatus === "ready") {
        const saved = await saveCloudBusinessSettings(next);
        const normalized = { ...defaultSettings, ...saved };
        setForm(normalized);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
      } else {
        setForm(next);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      }
      setMessage(cloudStatus === "ready" ? "Business settings cloud mein reset ho gayi hain." : "Offline defaults sirf is browser mein restore hue hain.");
      window.dispatchEvent(new Event("businessSettingsUpdated"));
    } catch (error) {
      setMessage(error?.message || "Settings reset nahi ho sakin.");
    } finally {
      setSaving(false);
    }
  };

  const handleEmailChange = async event => {
    event.preventDefault();

    const email = newEmail.trim().toLowerCase();

    if (!email) {
      setEmailMessage("Please enter your new email address.");
      return;
    }

    if (email === currentEmail.toLowerCase()) {
      setEmailMessage("This is already your current account email.");
      return;
    }

    const confirmed = window.confirm(
      `Request account email change to ${email}? You may need to confirm the change through your email inbox.`
    );

    if (!confirmed) return;

    setEmailLoading(true);
    setEmailMessage("");

    try {
      const result = await requestEmailChange(email);

      setEmailMessage(
        result?.message ||
        "Email change request submitted. Please check your email inbox for confirmation."
      );

      setNewEmail("");
    } catch (error) {
      console.error("Email change request failed:", error);

      setEmailMessage(
        error?.message ||
        "Unable to request email change. Please try again."
      );
    } finally {
      setEmailLoading(false);
    }
  };

  const inputStyle = {
    width: "100%",
    padding: "12px 13px",
    border: "1px solid #dbe2ea",
    borderRadius: 9,
    fontSize: 14,
    background: "#fff",
    boxSizing: "border-box",
    outline: "none"
  };

  const labelStyle = {
    display: "block",
    fontSize: 13,
    fontWeight: 650,
    color: "#334155",
    marginBottom: 7
  };

  const cardStyle = {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    padding: 22,
    marginBottom: 20
  };

  return (
    <div style={{ padding: "22px 0" }}>
      <section style={{
        background: "linear-gradient(120deg, #102b50, #2563a6)",
        color: "#fff",
        padding: 25,
        borderRadius: 16,
        marginBottom: 24
      }}>
        <div style={{
          display: "flex",
          alignItems: "center",
          gap: 13
        }}>
          <div style={{
            background: "rgba(255,255,255,.15)",
            padding: 13,
            borderRadius: 12
          }}>
            <SettingsIcon size={29} />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: 23 }}>
              Business Settings
            </h2>
            <p style={{
              margin: "6px 0 0",
              color: "#dbeafe",
              fontSize: 13
            }}>
              Manage your business profile and preferences.
            </p>
          </div>
        </div>
      </section>

      <form onSubmit={saveSettings}>
        <section style={cardStyle}>
          <h3 style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            marginTop: 0,
            marginBottom: 22
          }}>
            <Store size={20} color="#2563eb" />
            Business Profile
          </h3>

          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: 18
          }}>
            <div>
              <label style={labelStyle}>Business / Shop Name</label>
              <input
                style={inputStyle}
                value={form.businessName}
                onChange={e => updateField("businessName", e.target.value)}
                placeholder="Enter business name"
              />
            </div>

            <div>
              <label style={labelStyle}>Phone Number</label>
              <div style={{ position: "relative" }}>
                <Phone
                  size={17}
                  style={{
                    position: "absolute",
                    left: 12,
                    top: 13,
                    color: "#64748b"
                  }}
                />
                <input
                  style={{ ...inputStyle, paddingLeft: 38 }}
                  value={form.phone}
                  onChange={e => updateField("phone", e.target.value)}
                  placeholder="Enter phone number"
                />
              </div>
            </div>

            <div style={{ gridColumn: "1 / -1" }}>
              <label style={labelStyle}>Business Address</label>
              <div style={{ position: "relative" }}>
                <MapPin
                  size={17}
                  style={{
                    position: "absolute",
                    left: 12,
                    top: 13,
                    color: "#64748b"
                  }}
                />
                <textarea
                  style={{
                    ...inputStyle,
                    paddingLeft: 38,
                    minHeight: 85,
                    resize: "vertical"
                  }}
                  value={form.address}
                  onChange={e => updateField("address", e.target.value)}
                  placeholder="Enter complete business address"
                />
              </div>
            </div>
          </div>
        </section>

        <section style={cardStyle}>
          <h3 style={{ marginTop: 0, marginBottom: 8, color: "#172554" }}>POS Tax Settings</h3>
          <p style={{ marginTop: 0, color: "#64748b", fontSize: 13, lineHeight: 1.6 }}>
            Configure the tax applied to new POS sales. Tax is disabled by default. Inclusive tax is already included in item prices; exclusive tax is added after discounts.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 16 }}>
            <div>
              <label style={labelStyle}>Tax Status</label>
              <select style={inputStyle} value={form.taxEnabled ? "enabled" : "disabled"} onChange={e => updateField("taxEnabled", e.target.value === "enabled")}>
                <option value="disabled">Disabled</option>
                <option value="enabled">Enabled</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>Tax Label</label>
              <input style={inputStyle} maxLength={40} value={form.taxLabel} onChange={e => updateField("taxLabel", e.target.value)} placeholder="GST / Sales Tax" />
            </div>
            <div>
              <label style={labelStyle}>Tax Rate (%)</label>
              <input style={inputStyle} type="number" min="0" max="100" step="0.01" value={form.taxRate} onChange={e => updateField("taxRate", e.target.value)} />
            </div>
            <div>
              <label style={labelStyle}>Tax Calculation</label>
              <select style={inputStyle} value={form.taxMode} onChange={e => updateField("taxMode", e.target.value)}>
                <option value="exclusive">Exclusive — add tax to subtotal</option>
                <option value="inclusive">Inclusive — extract tax from price</option>
              </select>
            </div>
          </div>
        </section>

        <section style={cardStyle}>
          <h3 style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            marginTop: 0,
            marginBottom: 22
          }}>
            <Globe size={20} color="#2563eb" />
            Business Preferences
          </h3>

          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
            gap: 18
          }}>
            <div>
              <label style={labelStyle}>Currency</label>
              <select
                style={inputStyle}
                value={form.currency}
                onChange={e => updateField("currency", e.target.value)}
              >
                <option value="PKR">PKR - Pakistani Rupee</option>
                <option value="USD">USD - US Dollar</option>
                <option value="AED">AED - UAE Dirham</option>
                <option value="SAR">SAR - Saudi Riyal</option>
                <option value="GBP">GBP - British Pound</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Date Format</label>
              <select
                style={inputStyle}
                value={form.dateFormat}
                onChange={e => updateField("dateFormat", e.target.value)}
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
          </div>
        </section>

        <section style={cardStyle}>
          <h3 style={{
            display: "flex",
            alignItems: "center",
            gap: 9,
            marginTop: 0,
            marginBottom: 22
          }}>
            <Receipt size={20} color="#2563eb" />
            Invoice & Receipt Settings
          </h3>

          <div style={{ marginBottom: 18 }}>
            <label style={labelStyle}>Invoice Footer</label>
            <textarea
              style={{
                ...inputStyle,
                minHeight: 75,
                resize: "vertical"
              }}
              value={form.invoiceFooter}
              onChange={e => updateField("invoiceFooter", e.target.value)}
              placeholder="Enter invoice footer message"
            />
          </div>

          <div>
            <label style={labelStyle}>Receipt Message</label>
            <textarea
              style={{
                ...inputStyle,
                minHeight: 75,
                resize: "vertical"
              }}
              value={form.receiptMessage}
              onChange={e => updateField("receiptMessage", e.target.value)}
              placeholder="Enter receipt message"
            />
          </div>
        </section>

        {message && (
          <div style={{
            padding: 13,
            borderRadius: 9,
            marginBottom: 18,
            background: message.includes("Unable")
              ? "#fee2e2"
              : "#dcfce7",
            color: message.includes("Unable")
              ? "#991b1b"
              : "#166534",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 14,
            fontWeight: 600
          }}>
            <CheckCircle size={18} />
            {message}
          </div>
        )}

        <div style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 12
        }}>
          <button
            type="submit"
            disabled={saving || cloudStatus === "loading" || cloudStatus === "error"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "12px 22px",
              background: "#2563eb",
              color: "#fff",
              border: 0,
              borderRadius: 9,
              fontWeight: 700,
              cursor: "pointer"
            }}
          >
            <Save size={18} />
            {saving ? "Saving..." : "Save Settings"}
          </button>

          <button
            type="button"
            onClick={resetSettings}
            disabled={saving || cloudStatus === "loading" || cloudStatus === "error"}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "12px 18px",
              background: "#fff",
              color: "#b91c1c",
              border: "1px solid #fecaca",
              borderRadius: 9,
              fontWeight: 650,
              cursor: "pointer"
            }}
          >
            <RotateCcw size={17} />
            Reset Settings
          </button>
        </div>
      </form>

      <section style={cardStyle}>
        <h3 style={{
          display: "flex",
          alignItems: "center",
          gap: 9,
          marginTop: 0,
          marginBottom: 10
        }}>
          <ImageIcon size={21} color="#2563eb" />
          Shop Logo & White-Label Branding
        </h3>
        <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6, marginTop: 0 }}>
          Active paid subscription par aap apni shop ka logo software ke supported customer-facing areas mein use kar sakte hain.
          Free aur trial accounts par Al Syed Business Suite ki default branding rahegi.
        </p>

        {brandingStatus === "loading" && (
          <p style={{ color: "#64748b", fontSize: 13 }}>Subscription branding status check ho raha hai...</p>
        )}
        {brandingStatus === "offline" && (
          <p style={{ color: "#92400e", fontSize: 13 }}>Logo settings ke liye internet par login karein.</p>
        )}
        {brandingStatus === "unavailable" && (
          <div style={{ padding: 12, borderRadius: 9, background: "#fff7ed", color: "#9a3412", fontSize: 13, lineHeight: 1.6 }}>
            Paid logo service abhi account par configure nahi hui. {brandingMessage}
          </div>
        )}
        {brandingStatus === "ready" && !branding?.enabled && (
          <div style={{ padding: 14, borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
            <strong style={{ color: "#172844", fontSize: 14 }}>Custom logo — Paid Subscription Feature</strong>
            <p style={{ color: "#64748b", fontSize: 13, margin: "7px 0 0", lineHeight: 1.6 }}>
              Aapke account par active paid white-label entitlement nahi mila. Subscription activate hone ke baad yahan logo upload kar sakenge.
            </p>
            {branding?.logoPath && branding?.canManage && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid #e2e8f0" }}>
                <p style={{ color: "#92400e", fontSize: 12, margin: "0 0 9px", lineHeight: 1.5 }}>
                  Purana shop logo subscription inactive/expired hone ki wajah se display nahi ho raha. Aap isay safely remove kar sakte hain.
                </p>
                <button type="button" onClick={handleLogoRemove} disabled={brandingBusy} style={{
                  display: "inline-flex", alignItems: "center", gap: 8,
                  padding: "9px 12px", borderRadius: 8, background: "#fff",
                  color: "#b91c1c", border: "1px solid #fecaca",
                  fontSize: 12, fontWeight: 700, cursor: brandingBusy ? "not-allowed" : "pointer",
                  opacity: brandingBusy ? .6 : 1
                }}>
                  <Trash2 size={15} /> {brandingBusy ? "Please wait..." : "Remove Expired Shop Logo"}
                </button>
              </div>
            )}
          </div>
        )}
        {brandingStatus === "ready" && branding?.enabled && (
          <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
            <div style={{
              width: 112, height: 112, border: "1px dashed #cbd5e1",
              borderRadius: 12, background: "#f8fafc", display: "flex",
              alignItems: "center", justifyContent: "center", overflow: "hidden"
            }}>
              {branding.logoUrl
                ? <img src={branding.logoUrl} alt="Shop logo preview" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                : <div style={{ color: "#94a3b8", fontSize: 12, textAlign: "center", padding: 8 }}>No shop logo uploaded</div>}
            </div>
            <div style={{ flex: "1 1 220px" }}>
              <strong style={{ color: "#166534", fontSize: 14 }}>Paid white-label feature active</strong>
              <p style={{ color: "#64748b", fontSize: 12, lineHeight: 1.6, margin: "6px 0 12px" }}>
                PNG, JPG ya WEBP · Maximum 1 MB. Behtar result ke liye square ya transparent logo use karein.
              </p>
              {branding.canManage && (
                <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
                  <label style={{
                    display: "inline-flex", alignItems: "center", gap: 8,
                    padding: "10px 14px", borderRadius: 8, background: "#2563eb",
                    color: "#fff", fontSize: 13, fontWeight: 700,
                    cursor: brandingBusy ? "not-allowed" : "pointer", opacity: brandingBusy ? .6 : 1
                  }}>
                    <Upload size={16} />
                    {brandingBusy ? "Please wait..." : branding.logoUrl ? "Change Logo" : "Upload Logo"}
                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoUpload} disabled={brandingBusy} style={{ display: "none" }} />
                  </label>
                  {branding.logoUrl && (
                    <button type="button" onClick={handleLogoRemove} disabled={brandingBusy} style={{
                      display: "inline-flex", alignItems: "center", gap: 8,
                      padding: "10px 14px", borderRadius: 8, background: "#fff",
                      color: "#b91c1c", border: "1px solid #fecaca",
                      fontSize: 13, fontWeight: 700, cursor: "pointer"
                    }}>
                      <Trash2 size={16} /> Remove Logo
                    </button>
                  )}
                </div>
              )}
              {!branding.canManage && (
                <p style={{ color: "#92400e", fontSize: 12 }}>Logo change karne ke liye business admin permission zaroori hai.</p>
              )}
            </div>
          </div>
        )}
        {brandingMessage && (
          <p role="status" style={{ margin: "12px 0 0", color: brandingMessage.toLowerCase().includes("nahi") ? "#b91c1c" : "#166534", fontSize: 13 }}>
            {brandingMessage}
          </p>
        )}
        <p style={{ color: "#94a3b8", fontSize: 11, lineHeight: 1.6, marginBottom: 0 }}>
          Al Syed Group attribution About, footer aur legal information mein barqarar rahegi.
        </p>
      </section>


      <section style={cardStyle}>
        <h3 style={{
          display: "flex",
          alignItems: "center",
          gap: 9,
          marginTop: 0,
          marginBottom: 10
        }}>
          <ShieldCheck size={21} color="#2563eb" />
          Account Email Settings
        </h3>

        <p style={{
          color: "#64748b",
          fontSize: 13,
          lineHeight: 1.6,
          marginTop: 0,
          marginBottom: 20
        }}>
          Change the email address used to sign in to Al Syed Business Suite.
          Email confirmation may be required.
        </p>

        <div style={{ marginBottom: 18 }}>
          <label style={labelStyle}>Current Account Email</label>
          <input
            style={{
              ...inputStyle,
              background: "#f1f5f9",
              color: "#475569"
            }}
            value={currentEmail}
            readOnly
          />
        </div>

        <form onSubmit={handleEmailChange}>
          <div style={{ marginBottom: 18 }}>
            <label style={labelStyle}>New Email Address</label>
            <div style={{ position: "relative" }}>
              <Mail
                size={17}
                style={{
                  position: "absolute",
                  left: 12,
                  top: 13,
                  color: "#64748b"
                }}
              />
              <input
                type="email"
                required
                style={{ ...inputStyle, paddingLeft: 38 }}
                value={newEmail}
                onChange={e => {
                  setNewEmail(e.target.value);
                  setEmailMessage("");
                }}
                placeholder="Enter correct email address"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={emailLoading}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "12px 22px",
              background: emailLoading ? "#94a3b8" : "#0f766e",
              color: "#fff",
              border: 0,
              borderRadius: 9,
              fontWeight: 700,
              cursor: emailLoading ? "not-allowed" : "pointer"
            }}
          >
            <Mail size={18} />
            {emailLoading ? "Please wait..." : "Request Email Change"}
          </button>
        </form>

        {emailMessage && (
          <div style={{
            padding: 13,
            borderRadius: 9,
            marginTop: 16,
            background: emailMessage.toLowerCase().includes("unable") ||
              emailMessage.toLowerCase().includes("error") ||
              emailMessage.toLowerCase().includes("already")
              ? "#fee2e2"
              : "#dcfce7",
            color: emailMessage.toLowerCase().includes("unable") ||
              emailMessage.toLowerCase().includes("error") ||
              emailMessage.toLowerCase().includes("already")
              ? "#991b1b"
              : "#166534",
            fontSize: 13,
            lineHeight: 1.6
          }}>
            {emailMessage}
          </div>
        )}

        <p style={{
          color: "#64748b",
          fontSize: 12,
          lineHeight: 1.6,
          marginBottom: 0,
          marginTop: 16
        }}>
          Important: Your account email will not change just by submitting
          this request. Follow the confirmation instructions sent by
          Supabase before signing in with the new email.
        </p>
      </section>

      <p style={{
        marginTop: 22,
        padding: 14,
        background: "#fff7ed",
        border: "1px solid #fed7aa",
        borderRadius: 10,
        color: "#9a3412",
        fontSize: 12,
        lineHeight: 1.6
      }}>
        {cloudStatus === "ready"
          ? "Business profile, currency, date format, invoice footer and receipt message Supabase mein save hotay hain aur authorized devices par sync hotay hain."
          : cloudStatus === "offline"
            ? "Offline mode: settings sirf is browser mein save hongi. Cloud sync ke liye internet reconnect karein."
            : cloudStatus === "loading"
              ? "Cloud business settings load ho rahi hain..."
              : "Cloud settings load nahi ho sakin. Connection theek hone tak saving disabled hai taake purani settings overwrite na hon."}
      </p>
      {cloudStatus === "error" && (
        <button
          type="button"
          onClick={() => setReloadKey(value => value + 1)}
          style={{
            marginTop: 10,
            padding: "10px 14px",
            border: "1px solid #cbd5e1",
            borderRadius: 9,
            background: "#fff",
            color: "#334155",
            fontWeight: 650,
            cursor: "pointer"
          }}
        >
          Retry Cloud Settings
        </button>
      )}
    </div>
  );
}
