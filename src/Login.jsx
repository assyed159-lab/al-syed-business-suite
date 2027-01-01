
import React, { useEffect, useState } from "react";
import { Store, Eye, EyeOff, UserPlus, LogIn } from "lucide-react";
import { consumeSupabaseAuthRedirect, setCurrentUserPassword, signInWithEmail, signUpBusinessOwner } from "./supabase.js";
import ContactUs from "./ContactUs.jsx";

const fieldStyle = { width: "100%", boxSizing: "border-box", padding: 13, border: "1px solid #cbd5e1", borderRadius: 9, marginBottom: 16 };

export default function Login({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [invitationAuth, setInvitationAuth] = useState(null);
  const isRegister = mode === "register";
  const isInvitation = mode === "invitation";

  useEffect(() => {
    let active = true;
    consumeSupabaseAuthRedirect().then(result => {
      if (!active || !result) return;
      if (result.type === "invite" || result.type === "recovery") {
        setInvitationAuth(result.auth);
        setEmail(result.auth?.user?.email || "");
        setMode("invitation");
        setNotice("Email verify ho gaya. Apna naya password set karein.");
      } else if (result.session) {
        onLogin(result.session);
      }
    }).catch(err => {
      if (active) setError(err.message || "Email invitation verify nahi ho saki.");
    });
    return () => { active = false; };
  }, []);

  async function handleLogin(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    setLoading(true);

    try {
      if (isInvitation) {
        if (password.length < 8 || password.length > 128) throw new Error("Password 8 se 128 characters ke darmiyan hona chahiye.");
        if (password !== confirmPassword) throw new Error("Dono passwords match nahi karte.");
        const session = await setCurrentUserPassword(password, invitationAuth);
        setNotice("Password set ho gaya. Aapka shop account khul raha hai.");
        onLogin(session);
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
      setError(err.message || "Login nahi ho saka.");
    } finally {
      setLoading(false);
    }
  }

  if (showContact) {
    return (
      <div style={{ minHeight: "100vh", padding: 20, background: "#f4f6fa" }}>
        <div style={{ maxWidth: 1050, margin: "0 auto" }}>
          <ContactUs onBack={() => setShowContact(false)} />
        </div>
      </div>
    );
  }

  return (
    <div style={{
      minHeight: "100vh",
      display: "grid",
      placeItems: "center",
      padding: 20,
      background: "linear-gradient(135deg, #0f172a, #1e3a5f)"
    }}>
      <form onSubmit={handleLogin} style={{
        width: "100%",
        maxWidth: 410,
        background: "#fff",
        padding: 32,
        borderRadius: 18,
        boxShadow: "0 20px 60px rgba(0,0,0,.25)",
        boxSizing: "border-box"
      }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{
            width: 65,
            height: 65,
            margin: "0 auto 14px",
            borderRadius: 18,
            background: "#0f172a",
            color: "#fff",
            display: "grid",
            placeItems: "center"
          }}>
            <img
              src={`${import.meta.env.BASE_URL}al-syed-icon.svg`}
              alt="Al Syed Group logo"
              className="login-brand-mark"
            />
          </div>

          <h2 style={{ margin: 0, color: "#0f172a" }}>AL SYED</h2>
          <p style={{ margin: "5px 0", color: "#64748b" }}>
            BUSINESS SUITE
          </p>
          <h3 style={{ marginTop: 25 }}>{isInvitation ? "Set Your Account Password" : isRegister ? "Create Your Business Account" : "Secure Login"}</h3>
          <p style={{ color: "#64748b", fontSize: 14 }}>
            {isInvitation ? "Apni email invitation complete karne ke liye naya password banayein." : isRegister ? "Apna owner account banayein aur business setup shuru karein." : "Apna registered email aur password enter karein"}
          </p>
        </div>

        {isRegister && <>
          <label style={{ display: "block", marginBottom: 7 }}>Owner Name</label>
          <input value={name} onChange={event => setName(event.target.value)} placeholder="Apna naam" autoComplete="name" minLength={2} required style={fieldStyle} />
          <label style={{ display: "block", marginBottom: 7 }}>Business / Shop Name</label>
          <input value={businessName} onChange={event => setBusinessName(event.target.value)} placeholder="Misal: HS Jewelers and cosmetics" minLength={2} maxLength={120} required style={fieldStyle} />
        </>}
        <label style={{ display: "block", marginBottom: 7 }}>
          Email Address
        </label>
        <input
          type="email"
          value={email}
          onChange={event => setEmail(event.target.value)}
          placeholder="Enter your email"
          autoComplete="username"
          readOnly={isInvitation}
          required
          style={{
            width: "100%",
            boxSizing: "border-box",
            padding: 13,
            border: "1px solid #cbd5e1",
            borderRadius: 9,
            marginBottom: 18
          }}
        />

        <label style={{ display: "block", marginBottom: 7 }}>
          Password
        </label>

        <div style={{ position: "relative", marginBottom: 20 }}>
          <input
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={event => setPassword(event.target.value)}
            placeholder="Enter password"
            autoComplete={isInvitation ? "new-password" : "current-password"}
            required
            style={{
              width: "100%",
              boxSizing: "border-box",
              padding: 13,
              paddingRight: 48,
              border: "1px solid #cbd5e1",
              borderRadius: 9
            }}
          />

          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            aria-label="Show or hide password"
            style={{
              position: "absolute",
              right: 10,
              top: 9,
              border: 0,
              background: "transparent",
              cursor: "pointer"
            }}
          >
            {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>

        {(isRegister || isInvitation) && <label style={{ display: "block", marginBottom: 7 }}>{isInvitation ? "Confirm New Password" : "Confirm Password"}</label>}
        {(isRegister || isInvitation) && <input type="password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder={isInvitation ? "Naya password dobara enter karein" : "Password dobara enter karein"} autoComplete="new-password" minLength={8} maxLength={128} required style={fieldStyle} />}
        {error && (
          <p style={{
            color: "#dc2626",
            fontSize: 14,
            lineHeight: 1.5
          }}>
            {error}
          </p>
        )}

        {notice && <p role="status" style={{ color: "#166534", fontSize: 14, lineHeight: 1.5 }}>{notice}</p>}

        <button
          type="submit"
          disabled={loading}
          style={{
            width: "100%",
            padding: 14,
            border: 0,
            borderRadius: 9,
            background: loading ? "#64748b" : "#0f172a",
            color: "#fff",
            fontWeight: 700,
            cursor: loading ? "wait" : "pointer"
          }}
        >
          {loading ? "Please wait..." : isInvitation ? "Set Password & Open Shop" : isRegister ? "Create Account" : "Login"}
        </button>

        {!isInvitation && <button type="button" onClick={() => { setMode(isRegister ? "login" : "register"); setError(""); setNotice(""); }} style={{ width: "100%", marginTop: 12, padding: 12, border: "1px solid #cbd5e1", borderRadius: 9, background: "#fff", color: "#0f172a", fontWeight: 600, cursor: "pointer" }}>
          {isRegister ? <><LogIn size={15} style={{ verticalAlign: "middle" }} /> Already have an account? Login</> : <><UserPlus size={15} style={{ verticalAlign: "middle" }} /> New here? Create Business Account</>}
        </button>}

        <button
          type="button"
          onClick={() => setShowContact(true)}
          style={{
            width: "100%",
            marginTop: 12,
            padding: 11,
            border: "1px solid #dce3ed",
            borderRadius: 9,
            background: "#fff",
            color: "#17243a",
            cursor: "pointer"
          }}
        >
          Contact Us / Support
        </button>

        <p style={{
          textAlign: "center",
          color: "#64748b",
          fontSize: 12,
          marginTop: 18
        }}>
          <Store size={14} style={{ verticalAlign: "middle" }} />
          {" "}Al Syed Group
        </p>
      </form>
    </div>
  );
}
