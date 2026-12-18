
import React, { useEffect, useState } from "react";
import {
  Users, UserPlus, ShieldCheck, KeyRound,
  Pencil, Trash2, UserCheck, UserX, Save, X
} from "lucide-react";

const USERS_KEY = "alsyed_suite_users";
const SESSION_KEY = "alsyed_suite_session";

function loadUsers() {
  try {
    const saved = localStorage.getItem(USERS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch (error) {
    console.error("Users load failed:", error);
  }
  return [];
}

function makeId() {
  return "staff-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
}

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "12px 13px",
  border: "1px solid #cbd5e1",
  borderRadius: 9,
  fontSize: 14,
  background: "#fff"
};

const primaryButton = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  padding: "11px 16px",
  border: 0,
  borderRadius: 9,
  background: "#0f172a",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer"
};

export default function UserManagement({ user }) {
  const [users, setUsers] = useState(loadUsers);
  const [editing, setEditing] = useState(null);
  const [newUsername, setNewUsername] = useState("");
  const [newPin, setNewPin] = useState("");
  const [adminPin, setAdminPin] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [staffForm, setStaffForm] = useState({
    username: "",
    pin: ""
  });

  useEffect(() => {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }, [users]);

  function showMessage(text) {
    setMessage(text);
    setError("");
  }

  function showError(text) {
    setError(text);
    setMessage("");
  }

  function addStaff(event) {
    event.preventDefault();

    const username = staffForm.username.trim();
    const pin = staffForm.pin.trim();

    if (username.length < 3) {
      showError("Username kam az kam 3 characters ka hona chahiye.");
      return;
    }

    if (pin.length < 4) {
      showError("Staff PIN kam az kam 4 characters ka rakhein.");
      return;
    }

    if (users.some(item =>
      item.username.toLowerCase() === username.toLowerCase()
    )) {
      showError("Ye username pehle se mojood hai.");
      return;
    }

    const updated = [
      ...users,
      {
        id: makeId(),
        username,
        pin,
        role: "staff",
        active: true
      }
    ];

    setUsers(updated);
    setStaffForm({ username: "", pin: "" });
    showMessage("Naya Staff account bana diya gaya hai.");
  }

  function startEdit(item) {
    setEditing(item.id);
    setNewUsername(item.username);
    setNewPin("");
    setMessage("");
    setError("");
  }

  function saveEdit(item) {
    const username = newUsername.trim();
    const pin = newPin.trim();

    if (username.length < 3) {
      showError("Username kam az kam 3 characters ka hona chahiye.");
      return;
    }

    if (pin.length < 4) {
      showError("PIN kam az kam 4 characters ka hona chahiye.");
      return;
    }

    if (users.some(other =>
      other.id !== item.id &&
      other.username.toLowerCase() === username.toLowerCase()
    )) {
      showError("Ye username kisi doosre account ke paas hai.");
      return;
    }

    setUsers(current => current.map(other =>
      other.id === item.id
        ? { ...other, username, pin }
        : other
    ));

    setEditing(null);
    showMessage("Account details update ho gayi hain.");
  }

  function toggleActive(item) {
    if (item.role === "admin" && item.active) {
      const activeAdmins = users.filter(
        other => other.role === "admin" && other.active !== false
      ).length;

      if (activeAdmins <= 1) {
        showError("Aakhri active Admin ko deactivate nahi kar sakte.");
        return;
      }
    }

    if (item.id === user?.id) {
      showError("Aap apna current account yahan deactivate nahi kar sakte.");
      return;
    }

    setUsers(current => current.map(other =>
      other.id === item.id
        ? { ...other, active: other.active === false }
        : other
    ));

    showMessage(
      item.active === false
        ? "Account activate ho gaya."
        : "Account inactive kar diya gaya."
    );
  }

  function deleteUser(item) {
    if (item.id === user?.id) {
      showError("Aap apna current Admin account delete nahi kar sakte.");
      return;
    }

    if (item.role === "admin") {
      const activeAdmins = users.filter(
        other => other.role === "admin" && other.active !== false
      ).length;

      if (item.active !== false && activeAdmins <= 1) {
        showError("Aakhri active Admin account delete nahi ho sakta.");
        return;
      }
    }

    const confirmed = window.confirm(
      `Kya aap "${item.username}" account delete karna chahte hain?`
    );

    if (!confirmed) return;

    setUsers(current => current.filter(other => other.id !== item.id));
    showMessage("Account delete kar diya gaya hai.");
  }

  function changeAdminPin(event) {
    event.preventDefault();

    if (adminPin.trim().length < 4) {
      showError("Naya Admin PIN kam az kam 4 characters ka hona chahiye.");
      return;
    }

    const updated = users.map(item =>
      item.id === user?.id && item.role === "admin"
        ? { ...item, pin: adminPin.trim() }
        : item
    );

    if (!updated.some(item =>
      item.id === user?.id && item.role === "admin"
    )) {
      showError("Current Admin account nahi mila.");
      return;
    }

    setUsers(updated);
    setAdminPin("");
    showMessage("Admin PIN successfully change ho gaya.");
  }

  const staffUsers = users.filter(item => item.role === "staff");
  const adminUsers = users.filter(item => item.role === "admin");
  const activeCount = users.filter(item => item.active !== false).length;

  return (
    <div style={{
      padding: "22px",
      maxWidth: 1150,
      margin: "0 auto",
      color: "#0f172a"
    }}>
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: 14,
        marginBottom: 24
      }}>
        <div style={{
          width: 54,
          height: 54,
          borderRadius: 15,
          background: "#e0e7ff",
          color: "#3730a3",
          display: "grid",
          placeItems: "center"
        }}>
          <Users size={28} />
        </div>
        <div>
          <h2 style={{ margin: 0 }}>User Management</h2>
          <p style={{ margin: "5px 0 0", color: "#64748b" }}>
            Admin aur Staff accounts manage karein.
          </p>
        </div>
      </div>

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit,minmax(145px,1fr))",
        gap: 14,
        marginBottom: 24
      }}>
        {[
          ["Total Users", users.length],
          ["Active Users", activeCount],
          ["Staff Accounts", staffUsers.length],
          ["Admin Accounts", adminUsers.length]
        ].map(([label, value]) => (
          <div key={label} style={{
            background: "#fff",
            border: "1px solid #e2e8f0",
            borderRadius: 13,
            padding: 17,
            boxShadow: "0 3px 12px rgba(15,23,42,.04)"
          }}>
            <p style={{ margin: 0, color: "#64748b", fontSize: 13 }}>
              {label}
            </p>
            <h2 style={{ margin: "8px 0 0" }}>{value}</h2>
          </div>
        ))}
      </div>

      {(message || error) && (
        <div style={{
          padding: 13,
          borderRadius: 9,
          marginBottom: 18,
          background: error ? "#fef2f2" : "#ecfdf5",
          color: error ? "#b91c1c" : "#047857",
          border: `1px solid ${error ? "#fecaca" : "#a7f3d0"}`
        }}>
          {error || message}
        </div>
      )}

      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,300px),1fr))",
        gap: 20,
        marginBottom: 25
      }}>
        <form onSubmit={addStaff} style={{
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          padding: 20
        }}>
          <h3 style={{ marginTop: 0, display: "flex", gap: 9, alignItems: "center" }}>
            <UserPlus size={21} /> Add New Staff
          </h3>

          <label>Staff Username</label>
          <input
            style={{ ...inputStyle, marginTop: 7, marginBottom: 15 }}
            value={staffForm.username}
            onChange={event => setStaffForm({
              ...staffForm,
              username: event.target.value
            })}
            placeholder="Enter username"
            required
          />

          <label>Staff PIN</label>
          <input
            style={{ ...inputStyle, marginTop: 7, marginBottom: 17 }}
            type="password"
            autoComplete="new-password"
            value={staffForm.pin}
            onChange={event => setStaffForm({
              ...staffForm,
              pin: event.target.value
            })}
            placeholder="At least 4 characters"
            required
          />

          <button type="submit" style={primaryButton}>
            <UserPlus size={17} /> Create Staff
          </button>
        </form>

        <form onSubmit={changeAdminPin} style={{
          background: "#fff",
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          padding: 20
        }}>
          <h3 style={{ marginTop: 0, display: "flex", gap: 9, alignItems: "center" }}>
            <ShieldCheck size={21} /> Change My Admin PIN
          </h3>

          <p style={{ color: "#64748b", fontSize: 13 }}>
            Logged-in Admin: <strong>{user?.username}</strong>
          </p>

          <label>New Admin PIN</label>
          <input
            type="password"
            style={{ ...inputStyle, marginTop: 7, marginBottom: 17 }}
            value={adminPin}
            onChange={event => setAdminPin(event.target.value)}
            placeholder="Enter new PIN"
            required
          />

          <button type="submit" style={primaryButton}>
            <KeyRound size={17} /> Update Admin PIN
          </button>
        </form>
      </div>

      <div style={{
        background: "#fff",
        border: "1px solid #e2e8f0",
        borderRadius: 14,
        overflow: "hidden"
      }}>
        <div style={{
          padding: 19,
          borderBottom: "1px solid #e2e8f0"
        }}>
          <h3 style={{ margin: 0 }}>Staff Accounts</h3>
          <p style={{ color: "#64748b", margin: "6px 0 0", fontSize: 13 }}>
            Staff account records saved in this browser. PINs are masked on screen; this is not secure cloud staff login.
          </p>
        </div>

        {staffUsers.length === 0 ? (
          <p style={{ padding: 20, color: "#64748b" }}>
            Abhi koi Staff account nahi hai.
          </p>
        ) : (
          staffUsers.map(item => (
            <div key={item.id} style={{
              padding: 18,
              borderBottom: "1px solid #f1f5f9"
            }}>
              {editing === item.id ? (
                <div style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))",
                  gap: 10
                }}>
                  <input
                    style={inputStyle}
                    value={newUsername}
                    onChange={event => setNewUsername(event.target.value)}
                    placeholder="Username"
                  />
                  <input
                    style={inputStyle}
                    type="password"
                    autoComplete="new-password"
                    value={newPin}
                    onChange={event => setNewPin(event.target.value)}
                    placeholder="Enter replacement PIN"
                  />
                  <button
                    onClick={() => saveEdit(item)}
                    style={{ ...primaryButton, background: "#15803d" }}
                  >
                    <Save size={16} /> Save
                  </button>
                  <button
                    onClick={() => setEditing(null)}
                    style={{
                      ...primaryButton,
                      background: "#64748b"
                    }}
                  >
                    <X size={16} /> Cancel
                  </button>
                </div>
              ) : (
                <div style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 13
                }}>
                  <div>
                    <strong>{item.username}</strong>
                    <p style={{
                      margin: "5px 0 0",
                      fontSize: 13,
                      color: item.active === false ? "#dc2626" : "#15803d"
                    }}>
                      {item.active === false ? "Inactive" : "Active"}
                    </p>
                  </div>

                  <div style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8
                  }}>
                    <button
                      onClick={() => startEdit(item)}
                      style={{
                        ...primaryButton,
                        background: "#e0e7ff",
                        color: "#3730a3"
                      }}
                    >
                      <Pencil size={15} /> Edit
                    </button>
                    <button
                      onClick={() => toggleActive(item)}
                      style={{
                        ...primaryButton,
                        background: item.active === false ? "#15803d" : "#d97706"
                      }}
                    >
                      {item.active === false
                        ? <UserCheck size={15} />
                        : <UserX size={15} />}
                      {item.active === false ? "Activate" : "Deactivate"}
                    </button>
                    <button
                      onClick={() => deleteUser(item)}
                      style={{
                        ...primaryButton,
                        background: "#dc2626"
                      }}
                    >
                      <Trash2 size={15} /> Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <div style={{
        marginTop: 22,
        padding: 16,
        background: "#fff7ed",
        color: "#9a3412",
        border: "1px solid #fed7aa",
        borderRadius: 11,
        fontSize: 13,
        lineHeight: 1.6
      }}>
        <strong>Security Warning — Not Production-Secure:</strong> Ye screen abhi staff accounts aur PINs ko isi browser ke localStorage mein rakhti hai. PINs server-side verify nahi hote, staff accounts devices ke darmiyan sync nahi hote, aur yahan set ki gayi permissions real server-side access control nahi hain. Is module ko abhi real staff security ya sensitive business data ke access control ke liye use na karein. Secure staff invitations, Supabase Auth identities, branch assignments aur database-enforced permissions cloud rollout ka required hissa hain.
      </div>
    </div>
  );
}
