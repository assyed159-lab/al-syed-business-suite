import React, { useState } from "react";
import { ArrowLeft, MapPin, Phone, Mail, MessageCircle, Send } from "lucide-react";
import { createSupportTicket } from "./supabase.js";

const CONTACT = {
  phone: "03257967143",
  whatsapp: "923257967143",
  email: "alsyedbusinesssuite@gmail.com",
  address: "Fatehpur, Majid Gold Plaza"
};

export default function ContactUs({ onBack, authenticated = false }) {
  const [form, setForm] = useState({ name: "", contact: "", subject: "", message: "" });
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  function update(field, value) {
    setForm(current => ({ ...current, [field]: value }));
  }

  async function sendMessage(event) {
    event.preventDefault();
    setFeedback(null);
    if (authenticated) {
      setLoading(true);
      try {
        const ticket = await createSupportTicket(form);
        setFeedback({ type: "success", text: `Aapki support ticket submit ho gayi. Ticket ID: ${ticket.id}` });
        setForm({ name: "", contact: "", subject: "", message: "" });
      } catch (error) {
        setFeedback({ type: "error", text: error.message || "Ticket submit nahi ho saki." });
      } finally {
        setLoading(false);
      }
      return;
    }

    const message = [
      "Al Syed Business Suite - Contact Request",
      `Name: ${form.name}`,
      `Phone / Email: ${form.contact}`,
      `Subject: ${form.subject || "General inquiry"}`,
      `Message: ${form.message}`
    ].join("\n");
    window.open(`https://wa.me/${CONTACT.whatsapp}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer");
  }

  const card = {
    background: "#fff",
    border: "1px solid #e5eaf1",
    borderRadius: 16,
    padding: 20,
    boxShadow: "0 8px 24px rgba(20,33,58,.05)"
  };
  const field = {
    width: "100%",
    boxSizing: "border-box",
    padding: "12px 13px",
    border: "1px solid #dce3ed",
    borderRadius: 9,
    font: "inherit",
    marginTop: 7
  };

  return (
    <section style={{ maxWidth: 1050, margin: "0 auto", padding: "8px 0 28px" }}>
      {onBack && (
        <button type="button" onClick={onBack} style={{ display: "inline-flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
          <ArrowLeft size={17} /> Back to Login
        </button>
      )}
      <div style={{ ...card, background: "linear-gradient(135deg,#101f36,#294565)", color: "#fff", marginBottom: 18 }}>
        <span style={{ color: "#e2c78e", fontWeight: 800, fontSize: 12, letterSpacing: 1.4 }}>AL SYED GROUP</span>
        <h1 style={{ margin: "9px 0", fontSize: 30 }}>Contact Us</h1>
        <p style={{ margin: 0, color: "#e4eaf2", lineHeight: 1.7 }}>
          Al Syed Business Suite support team se rabta karein. Hum aapki query mein madad karne ke liye mojood hain.
        </p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 14, marginBottom: 18 }}>
        <a href={`tel:+${CONTACT.whatsapp}`} style={{ ...card, color: "#17243a", textDecoration: "none", display: "flex", gap: 13, alignItems: "center" }}>
          <Phone color="#b18a45" size={25} />
          <span><strong>Call Us</strong><br /><span style={{ color: "#64748b" }}>{CONTACT.phone}</span></span>
        </a>
        <a href={`https://wa.me/${CONTACT.whatsapp}`} target="_blank" rel="noreferrer" style={{ ...card, color: "#17243a", textDecoration: "none", display: "flex", gap: 13, alignItems: "center" }}>
          <MessageCircle color="#16a34a" size={25} />
          <span><strong>WhatsApp</strong><br /><span style={{ color: "#64748b" }}>Chat with support</span></span>
        </a>
        <a href={`mailto:${CONTACT.email}`} style={{ ...card, color: "#17243a", textDecoration: "none", display: "flex", gap: 13, alignItems: "center", minWidth: 0 }}>
          <Mail color="#b18a45" size={25} />
          <span style={{ minWidth: 0, overflowWrap: "anywhere" }}><strong>Email Us</strong><br /><span style={{ color: "#64748b" }}>{CONTACT.email}</span></span>
        </a>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", gap: 18 }}>
        <form onSubmit={sendMessage} style={card}>
          <h2 style={{ marginTop: 0, color: "#17243a" }}>{authenticated ? "Create Support Ticket" : "Send a Message"}</h2>
          <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6 }}>
            {authenticated ? "Aapka message secure support inbox mein save hoga. Sirf authorized platform support admin isay dekh sakta hai." : "Form submit karne par aapka message WhatsApp par ready ho jayega."}
          </p>
          <label style={{ display: "block", marginTop: 13, fontSize: 13, fontWeight: 700 }}>Your Name
            <input required maxLength={120} value={form.name} onChange={e => update("name", e.target.value)} style={field} placeholder="Enter your name" />
          </label>
          <label style={{ display: "block", marginTop: 13, fontSize: 13, fontWeight: 700 }}>Phone / Email
            <input required minLength={3} maxLength={160} value={form.contact} onChange={e => update("contact", e.target.value)} style={field} placeholder="How can we contact you?" />
          </label>
          <label style={{ display: "block", marginTop: 13, fontSize: 13, fontWeight: 700 }}>Subject
            <input maxLength={160} value={form.subject} onChange={e => update("subject", e.target.value)} style={field} placeholder="e.g. App support, subscription" />
          </label>
          <label style={{ display: "block", marginTop: 13, fontSize: 13, fontWeight: 700 }}>Message
            <textarea required maxLength={5000} value={form.message} onChange={e => update("message", e.target.value)} style={{ ...field, minHeight: 115, resize: "vertical" }} placeholder="Write your message..." />
          </label>
          {feedback && <p role="status" style={{ color: feedback.type === "success" ? "#15803d" : "#b91c1c", fontSize: 13, lineHeight: 1.5 }}>{feedback.text}</p>}
          <button type="submit" disabled={loading} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 16, width: "100%", opacity: loading ? .65 : 1 }}>
            <Send size={16} /> {loading ? "Submitting..." : authenticated ? "Submit Support Ticket" : "Send on WhatsApp"}
          </button>
        </form>

        <div style={card}>
          <h2 style={{ marginTop: 0, color: "#17243a" }}>Office Address</h2>
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start", color: "#475569", lineHeight: 1.7 }}>
            <MapPin color="#b18a45" size={24} />
            <span><strong style={{ color: "#17243a" }}>Al Syed Group</strong><br />{CONTACT.address}</span>
          </div>
          <div style={{ marginTop: 22, padding: 15, borderRadius: 12, background: "#f7f8fb", color: "#64748b", fontSize: 13, lineHeight: 1.7 }}>
            <strong style={{ color: "#17243a" }}>Support channels</strong><br />
            Phone: {CONTACT.phone}<br />
            Email: {CONTACT.email}<br />
            WhatsApp: {CONTACT.phone}
          </div>
        </div>
      </div>
    </section>
  );
}
