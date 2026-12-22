import React, { useEffect, useState } from "react";
import { ShieldCheck, Store, Eye, EyeOff, UserPlus, LogIn } from "lucide-react";
import {
  signInWithEmail,
  signUpBusinessOwner,
  consumeAuthActionFromUrl,
  completeAuthRedirect,
  setPasswordFromAuthAction
} from "./supabase.js";

export default function Login({ onLogin, initialAuthAction = null }) {
  const [mode, setMode] = useState("login");
  const [authAction] = useState(() => initialAuthAction || consumeAuthActionFromUrl());
  const isPasswordSetup = authAction && ["invite", "recovery"].includes(authAction.type);
  const isConfirmingEmail = authAction?.type === "signup";
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const isRegister = mode === "register";

  useEffect(() => {
    if (!isConfirmingEmail) return undefined;
    let active = true;
    setLoading(true);
    completeAuthRedirect(authAction)
      .then(session => { if (active) onLogin(session); })
      .catch(err => { if (active) setError(err.message || "Email confirmation complete nahi ho saki."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [authAction, isConfirmingEmail, onLogin]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);
    try {
      if (isPasswordSetup) {
        if (password.length < 8) throw new Error("Password kam az kam 8 characters ka hona chahiye.");
        if (password !== confirmPassword) throw new Error("Dono passwords match nahi karte.");
        onLogin(await setPasswordFromAuthAction(authAction, password));
      } else if (isRegister) {
        if (password.length < 8) throw new Error("Password kam az kam 8 characters ka hona chahiye.");
        if (password !== confirmPassword) throw new Error("Dono passwords match nahi karte.");
        const result = await signUpBusinessOwner({ name, businessName, email, password });
        if (result.session) onLogin(result.session);
        else {
          setNotice(result.message);
          setMode("login");
          setPassword("");
          setConfirmPassword("");
        }
      } else {
        onLogin(await signInWithEmail(email, password));
      }
    } catch (err) {
      setError(err.message || (isRegister ? "Registration nahi ho saki." : "Login nahi ho saka."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 20, background: "linear-gradient(135deg, #0f172a, #1e3a5f)" }}>
      <form onSubmit={handleSubmit} style={{ width: "100%", maxWidth: 430, background: "#fff", padding: 32, borderRadius: 18, boxShadow: "0 20px 60px rgba(0,0,0,.25)", boxSizing: "border-box" }}>
        <div style={{ textAlign: "center", marginBottom: 25 }}>
          <div style={{ width: 65, height: 65, margin: "0 auto 14px", borderRadius: 18, background: "#0f172a", color: "#fff", display: "grid", placeItems: "center" }}>
            <ShieldCheck size={34} />
          </div>
          <h2 style={{ margin: 0, color: "#0f172a" }}>AL SYED</h2>
          <p style={{ margin: "5px 0", color: "#64748b" }}>BUSINESS SUITE</p>
          <h3 style={{ marginTop: 22 }}>
            {isPasswordSetup ? "Set Your Password" : isConfirmingEmail ? "Confirming Your Email" : isRegister ? "Create Your Business Account" : "Secure Login"}
          </h3>
          <p style={{ color: "#64748b", fontSize: 14, lineHeight: 1.5 }}>
            {isPasswordSetup
              ? "Welcome to Al Syed Business Suite. Apna personal password set karein."
              : isConfirmingEmail
                ? "Aapka email confirmation verify ho raha hai. Please wait."
                : isRegister
                  ? "Apna owner account banayein aur business setup shuru karein."
                  : "Apna registered email aur password enter karein"}
          </p>
        </div>

        {!authAction && isRegister && <>
          <label style={labelStyle}>Owner Name</label>
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Apna naam" autoComplete="name" minLength={2} required style={fieldStyle} />
          <label style={labelStyle}>Business / Shop Name</label>
          <input value={businessName} onChange={e => setBusinessName(e.target.value)} placeholder="Misal: HS Jewelers and cosmetics" minLength={2} maxLength={120} required style={fieldStyle} />
        </>}

        {!authAction && <>
          <label style={labelStyle}>Email Address</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Enter your email" autoComplete="username" required style={fieldStyle} />
        </>}

        {!isConfirmingEmail && <>
          <label style={labelStyle}>{isPasswordSetup ? "New Password" : "Password"}</label>
          <div style={{ position: "relative", marginBottom: 16 }}>
            <input type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} placeholder={isPasswordSetup || isRegister ? "Kam az kam 8 characters" : "Enter password"} autoComplete={isPasswordSetup || isRegister ? "new-password" : "current-password"} minLength={isPasswordSetup || isRegister ? 8 : undefined} required style={{ ...fieldStyle, marginBottom: 0, paddingRight: 48 }} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label="Show or hide password" style={{ position: "absolute", right: 10, top: 9, border: 0, background: "transparent", cursor: "pointer" }}>
              {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
        </>}

        {(isRegister || isPasswordSetup) && <>
          <label style={labelStyle}>Confirm {isPasswordSetup ? "New " : ""}Password</label>
          <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Password dobara enter karein" autoComplete="new-password" minLength={8} required style={fieldStyle} />
        </>}

        {error && <p role="alert" style={{ color: "#dc2626", fontSize: 14, lineHeight: 1.5 }}>{error}</p>}
        {notice && <p role="status" style={{ color: "#166534", fontSize: 14, lineHeight: 1.5 }}>{notice}</p>}

        {!isConfirmingEmail && <button type="submit" disabled={loading} style={{ width: "100%", padding: 14, border: 0, borderRadius: 9, background: loading ? "#64748b" : "#0f172a", color: "#fff", fontWeight: 700, cursor: loading ? "wait" : "pointer" }}>
          {loading ? "Please wait..." : isPasswordSetup ? "Set Password & Open Shop" : isRegister ? "Create Account" : "Login"}
        </button>}
        {!authAction && <button type="button" onClick={() => { setMode(isRegister ? "login" : "register"); setError(""); setNotice(""); }} style={{ width: "100%", marginTop: 12, padding: 12, border: "1px solid #cbd5e1", borderRadius: 9, background: "#fff", color: "#0f172a", fontWeight: 600, cursor: "pointer" }}>
          {isRegister ? <><LogIn size={15} style={{ verticalAlign: "middle" }} /> {" "}Already have an account? Login</> : <><UserPlus size={15} style={{ verticalAlign: "middle" }} /> {" "}New here? Create Business Account</>}
        </button>}
        <p style={{ textAlign: "center", color: "#64748b", fontSize: 12, marginTop: 22 }}>
          <Store size={14} style={{ verticalAlign: "middle" }} /> {" "}Al Syed Group
        </p>
      </form>
    </div>
  );
}

const labelStyle = { display: "block", marginBottom: 7 };
const fieldStyle = { width: "100%", boxSizing: "border-box", padding: 13, border: "1px solid #cbd5e1", borderRadius: 9, marginBottom: 16 };
