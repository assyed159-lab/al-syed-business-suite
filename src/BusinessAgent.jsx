import React, { useEffect, useRef, useState } from "react";
import { Bot, Send, Sparkles, UserRound, WifiOff, LoaderCircle } from "lucide-react";
import { askBusinessAgent } from "./supabase.js";
import { buildLocalAgentReply, sanitizeAgentContext } from "./agentUtils.js";

const quickQuestions = [
  "Aaj ki sales kitni hain?",
  "Aaj ka profit batao",
  "Stock aur inventory kaise check karun?",
  "Customers ka record kahan milega?"
];

export default function BusinessAgent({ user, branchId, context = {}, online = true }) {
  const [messages, setMessages] = useState([{
    role: "assistant",
    text: "Assalam-o-alaikum! Main Hamdan Shah hoon. Aap sales, profit, stock, customers ya software ke modules ke bare mein pooch sakte hain."
  }]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState("basic");
  const [error, setError] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function sendMessage(value = draft) {
    const message = String(value || "").trim();
    if (!message || busy) return;
    if (!online || user?.offline) {
      setError("AI Agent ke liye internet connection aur online login zaroori hai.");
      return;
    }
    if (!branchId) {
      setError("Pehle active branch load honay dein.");
      return;
    }

    setDraft("");
    setError("");
    setMessages(previous => [...previous, { role: "user", text: message }]);
    setBusy(true);
    try {
      const safeContext = sanitizeAgentContext(context);
      const result = await askBusinessAgent({
        message,
        branchId,
        context: safeContext
      });
      if (result?.mode === "ai") {
        setMode("ai");
        setMessages(previous => [...previous, { role: "assistant", text: result.reply }]);
      } else {
        setMode("basic");
        setMessages(previous => [...previous, {
          role: "assistant",
          text: buildLocalAgentReply(message, safeContext) + "\n\nBasic mode free hai. Advanced paid AI sirf owner ki explicit enablement ke baad available hogi."
        }]);
      }
    } catch (requestError) {
      setError(requestError?.message || "Assistant se rabta nahi ho saka. Dobara koshish karein.");
      setMessages(previous => [...previous, {
        role: "assistant",
        text: buildLocalAgentReply(message, sanitizeAgentContext(context))
      }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section style={{ maxWidth: 980, margin: "24px auto", padding: "0 18px 28px", color: "#0f172a" }}>
      <div style={{ borderRadius: 22, overflow: "hidden", border: "1px solid #dbeafe", background: "#fff", boxShadow: "0 16px 45px rgba(15,23,42,.08)" }}>
        <header style={{ padding: "22px 24px", color: "#fff", background: "linear-gradient(120deg,#102b50,#2563a6)", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 48, height: 48, borderRadius: 15, display: "grid", placeItems: "center", background: "rgba(255,255,255,.16)" }}>
            <Sparkles size={26} />
          </div>
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0, fontSize: 21 }}>Hamdan Shah</h2>
            <p style={{ margin: "5px 0 0", color: "#dbeafe", fontSize: 13 }}>
              Business assistant · {context.branchName || "Selected branch"}
            </p>
          </div>
          <span style={{ fontSize: 11, borderRadius: 30, padding: "7px 10px", background: "rgba(255,255,255,.15)", fontWeight: 700 }}>
            {mode === "ai" ? "AI MODE" : "BASIC MODE"}
          </span>
        </header>

        <div aria-live="polite" style={{ minHeight: 320, maxHeight: "min(58vh,560px)", overflowY: "auto", padding: 20, background: "#f8fafc" }}>
          {messages.map((item, index) => (
            <div key={index} style={{ display: "flex", justifyContent: item.role === "user" ? "flex-end" : "flex-start", gap: 9, marginBottom: 15 }}>
              {item.role !== "user" && <span style={{ width: 31, height: 31, flex: "0 0 31px", display: "grid", placeItems: "center", borderRadius: 11, background: "#dbeafe", color: "#1d4ed8" }}><Bot size={18} /></span>}
              <div style={{ maxWidth: "min(82%,680px)", padding: "12px 14px", borderRadius: 15, whiteSpace: "pre-wrap", lineHeight: 1.6, fontSize: 14, background: item.role === "user" ? "#1d4ed8" : "#fff", color: item.role === "user" ? "#fff" : "#1e293b", border: item.role === "user" ? "none" : "1px solid #e2e8f0" }}>
                {item.text}
              </div>
              {item.role === "user" && <span style={{ width: 31, height: 31, flex: "0 0 31px", display: "grid", placeItems: "center", borderRadius: 11, background: "#dbeafe", color: "#1d4ed8" }}><UserRound size={17} /></span>}
            </div>
          ))}
          {busy && <div style={{ display: "flex", alignItems: "center", gap: 9, color: "#64748b", fontSize: 13 }}><LoaderCircle size={17} /> Assistant jawab tayyar kar raha hai...</div>}
          <div ref={endRef} />
        </div>

        {messages.length === 1 && (
          <div style={{ padding: "15px 18px 0", display: "flex", flexWrap: "wrap", gap: 8 }}>
            {quickQuestions.map(question => (
              <button key={question} type="button" onClick={() => sendMessage(question)} disabled={busy || !online} style={{ border: "1px solid #bfdbfe", borderRadius: 20, background: "#eff6ff", color: "#1d4ed8", padding: "8px 12px", fontSize: 12, cursor: "pointer" }}>{question}</button>
            ))}
          </div>
        )}

        <form onSubmit={event => { event.preventDefault(); sendMessage(); }} style={{ display: "flex", gap: 10, padding: 18, borderTop: "1px solid #e2e8f0" }}>
          <textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendMessage(); } }} maxLength={1200} rows={2} placeholder="Apna sawal yahan likhein..." aria-label="Ask Hamdan Shah" style={{ flex: 1, resize: "vertical", minWidth: 0, border: "1px solid #cbd5e1", borderRadius: 13, padding: "12px 14px", font: "inherit", fontSize: 14, outlineColor: "#2563eb" }} />
          <button type="submit" disabled={busy || !draft.trim() || !online} aria-label="Send message" style={{ alignSelf: "stretch", minWidth: 52, border: 0, borderRadius: 13, background: busy || !draft.trim() || !online ? "#94a3b8" : "#1d4ed8", color: "#fff", cursor: busy || !draft.trim() || !online ? "not-allowed" : "pointer" }}><Send size={19} /></button>
        </form>
        {error && <p role="alert" style={{ margin: "0 18px 16px", color: "#b45309", fontSize: 13 }}>{!online ? <WifiOff size={14} style={{ verticalAlign: "middle", marginRight: 5 }} /> : null}{error}</p>}
        <p style={{ margin: "0 18px 18px", color: "#64748b", fontSize: 11, lineHeight: 1.5 }}>
          Read-only assistant. It cannot create sales, change stock, approve payments, or modify records. Basic mode works without paid services. Advanced AI is an optional paid service and requires the owner's explicit server-side opt-in.
        </p>
      </div>
    </section>
  );
}
