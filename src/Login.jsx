
import React, { useState } from "react";
import { ShieldCheck, Store, Eye, EyeOff } from "lucide-react";

const USERS_KEY = "alsyed_suite_users";
const SESSION_KEY = "alsyed_suite_session";

function getUsers() {
  try {
    const saved = localStorage.getItem(USERS_KEY);

    if (saved) return JSON.parse(saved);

    const defaults = [
      {
        id: "admin-1",
        username: "admin",
        pin: "admin",
        role: "admin",
        active: true
      },
      {
        id: "staff-1",
        username: "staff",
        pin: "staff",
        role: "staff",
        active: true
      }
    ];

    localStorage.setItem(USERS_KEY, JSON.stringify(defaults));
    return defaults;
  } catch (error) {
    console.error("Login setup failed:", error);
    return [];
  }
}

export default function Login({ onLogin }) {
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState("");

  function handleLogin(event) {
    event.preventDefault();
    setError("");

    const users = getUsers();

    const user = users.find(item =>
      item.username.toLowerCase() === username.trim().toLowerCase() &&
      item.pin === pin &&
      item.active !== false
    );

    if (!user) {
      setError("Username ya PIN ghalat hai.");
      return;
    }

    const sessionUser = {
      id: user.id,
      username: user.username,
      role: user.role
    };

    try {
      localStorage.setItem(
        SESSION_KEY,
        JSON.stringify(sessionUser)
      );
    } catch (storageError) {
      console.error("Session save failed:", storageError);
      setError("Session save nahi ho saka. Browser storage check karein.");
      return;
    }

    onLogin(sessionUser);
  }

  return (
    <div style={{
      minHeight: "100vh",
      display: "grid",
      placeItems: "center",
      padding: 20,
      background: "linear-gradient(135deg, #0f172a, #1e3a5f)"
    }}>
      <form
        onSubmit={handleLogin}
        style={{
          width: "100%",
          maxWidth: 410,
          background: "#fff",
          padding: 32,
          borderRadius: 18,
          boxShadow: "0 20px 60px rgba(0,0,0,.25)"
        }}
      >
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
            <ShieldCheck size={34} />
          </div>

          <h2 style={{ margin: 0, color: "#0f172a" }}>
            AL SYED
          </h2>
          <p style={{ margin: "5px 0", color: "#64748b" }}>
            BUSINESS SUITE
          </p>
          <h3 style={{ marginTop: 25 }}>Secure Login</h3>
          <p style={{ color: "#64748b", fontSize: 14 }}>
            Apna username aur PIN enter karein
          </p>
        </div>

        <label style={{ display: "block", marginBottom: 7 }}>
          Username
        </label>
        <input
          value={username}
          onChange={event => setUsername(event.target.value)}
          placeholder="Username"
          autoComplete="username"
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
          PIN
        </label>
        <div style={{ position: "relative", marginBottom: 20 }}>
          <input
            type={showPin ? "text" : "password"}
            value={pin}
            onChange={event => setPin(event.target.value)}
            placeholder="Enter PIN"
            autoComplete="current-password"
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
            onClick={() => setShowPin(!showPin)}
            aria-label="Show or hide PIN"
            style={{
              position: "absolute",
              right: 10,
              top: 9,
              border: 0,
              background: "transparent",
              cursor: "pointer"
            }}
          >
            {showPin ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>

        {error && (
          <p style={{ color: "#dc2626", fontSize: 14 }}>
            {error}
          </p>
        )}

        <button
          type="submit"
          style={{
            width: "100%",
            padding: 14,
            border: 0,
            borderRadius: 9,
            background: "#0f172a",
            color: "#fff",
            fontWeight: 700,
            cursor: "pointer"
          }}
        >
          Login
        </button>

        <p style={{
          textAlign: "center",
          color: "#64748b",
          fontSize: 12,
          marginTop: 22
        }}>
          <Store size={14} style={{ verticalAlign: "middle" }} />
          {" "}Al Syed Group
        </p>
      </form>
    </div>
  );
}
