import React, { useEffect, useState } from "react";
import { getBranchMemberships, saveBranchMembership, inviteBranchStaff } from "./supabase.js";
import {
  PERMISSION_CATALOG,
  createRolePermissionDefaults,
  normalizeModulePermissions
} from "./permissionUtils.js";
import { Users, UserPlus, ShieldCheck, RefreshCw, UserCheck, UserX } from "lucide-react";

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 12px",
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
  padding: "10px 14px",
  border: 0,
  borderRadius: 9,
  background: "#0f172a",
  color: "#fff",
  fontWeight: 700,
  cursor: "pointer"
};

const titleCase = value => String(value || "")
  .replaceAll("_", " ")
  .replace(/\b\w/g, letter => letter.toUpperCase());

function PermissionEditor({ value, onChange }) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {Object.entries(PERMISSION_CATALOG).map(([module, actions]) => (
        <section key={module} style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12 }}>
          <strong style={{ display: "block", marginBottom: 9 }}>{titleCase(module)}</strong>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(155px,1fr))", gap: 8 }}>
            {actions.map(action => (
              <label key={action} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={value?.[module]?.[action] === true}
                  disabled={module === "branches" && action === "view" && value?.branches?.view === true}
                  onChange={event => onChange(current => ({
                    ...current,
                    [module]: {
                      ...(current[module] || {}),
                      [action]: event.target.checked
                    }
                  }))}
                />
                {titleCase(action)}
              </label>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

export default function UserManagement({ user, branches = [] }) {
  const [cloudBranchId, setCloudBranchId] = useState(
    branches.find(branch => branch.is_default)?.id || branches[0]?.id || ""
  );
  const [cloudStaffEmail, setCloudStaffEmail] = useState("");
  const [cloudRole, setCloudRole] = useState("staff");
  const [cloudPermissions, setCloudPermissions] = useState(() => createRolePermissionDefaults("staff"));
  const [cloudAssignments, setCloudAssignments] = useState([]);
  const [editingAssignment, setEditingAssignment] = useState(null);
  const [assignmentRole, setAssignmentRole] = useState("staff");
  const [assignmentPermissions, setAssignmentPermissions] = useState({});
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudMessage, setCloudMessage] = useState("");
  const [cloudError, setCloudError] = useState("");

  async function loadCloudAssignments(branchId = cloudBranchId) {
    if (!branchId) {
      setCloudAssignments([]);
      return;
    }
    setCloudLoading(true);
    setCloudError("");
    try {
      const rows = await getBranchMemberships(branchId);
      setCloudAssignments(Array.isArray(rows) ? rows : []);
    } catch (error) {
      setCloudError(error.message || "Cloud branch assignments load nahi ho sakin.");
    } finally {
      setCloudLoading(false);
    }
  }

  async function inviteCloudStaff(event) {
    event.preventDefault();
    setCloudMessage("");
    setCloudError("");
    if (!cloudBranchId || !cloudStaffEmail.trim()) {
      setCloudError("Branch aur staff email zaroori hain.");
      return;
    }

    setCloudLoading(true);
    try {
      const result = await inviteBranchStaff({
        email: cloudStaffEmail,
        branchId: cloudBranchId,
        role: cloudRole,
        permissions: normalizeModulePermissions(cloudPermissions)
      });
      setCloudMessage("Invitation " + result.email + " par bhej di gayi. Staff invite accept karke apna password set kare.");
      setCloudStaffEmail("");
      await loadCloudAssignments(cloudBranchId);
    } catch (error) {
      setCloudError(error.message || "Staff invitation nahi bheji ja saki.");
    } finally {
      setCloudLoading(false);
    }
  }

  async function toggleCloudAssignment(item) {
    setCloudLoading(true);
    setCloudError("");
    setCloudMessage("");
    try {
      await saveBranchMembership({
        branchId: item.branch_id,
        userId: item.user_id,
        role: item.role,
        permissions: normalizeModulePermissions(item.permissions),
        isActive: !item.is_active
      });
      setCloudMessage(item.is_active ? "Staff branch access deactivate kar diya." : "Staff branch access activate kar diya.");
      await loadCloudAssignments(cloudBranchId);
    } catch (error) {
      setCloudError(error.message || "Assignment status update nahi hua.");
    } finally {
      setCloudLoading(false);
    }
  }

  function startEditingAssignment(item) {
    setEditingAssignment(item.user_id);
    setAssignmentRole(item.role || "staff");
    setAssignmentPermissions(normalizeModulePermissions(item.permissions));
    setCloudMessage("");
    setCloudError("");
  }

  async function saveEditedAssignment(item) {
    setCloudLoading(true);
    setCloudError("");
    setCloudMessage("");
    try {
      await saveBranchMembership({
        branchId: item.branch_id,
        userId: item.user_id,
        role: assignmentRole,
        permissions: normalizeModulePermissions(assignmentPermissions),
        isActive: item.is_active
      });
      setEditingAssignment(null);
      setCloudMessage("Staff module permissions update ho gayi hain.");
      await loadCloudAssignments(cloudBranchId);
    } catch (error) {
      setCloudError(error.message || "Staff permissions update nahi ho sakin.");
    } finally {
      setCloudLoading(false);
    }
  }

  useEffect(() => {
    if (cloudBranchId) loadCloudAssignments(cloudBranchId);
  }, [cloudBranchId]);

  const grantedCount = Object.values(cloudPermissions)
    .reduce((total, actions) => total + Object.values(actions).filter(Boolean).length, 0);

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 }}>
        <h2 style={{ margin: "0 0 8px", display: "flex", alignItems: "center", gap: 9 }}>
          <ShieldCheck size={22} /> Staff Access & Permissions
        </h2>
        <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6, marginTop: 0 }}>
          Staff ko email invitation ke zariye add karein aur har module ke liye alag actions select karein.
          Sirf woh permissions dein jo staff ke kaam ke liye zaroori hain.
        </p>

        <label style={{ display: "block", marginBottom: 6 }}>Branch</label>
        <select value={cloudBranchId} onChange={event => setCloudBranchId(event.target.value)} style={{ ...inputStyle, marginBottom: 14 }}>
          <option value="">Select branch</option>
          {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>

        <form onSubmit={inviteCloudStaff} style={{ display: "grid", gap: 12 }}>
          <label>Staff Email Address</label>
          <input
            type="email"
            style={inputStyle}
            value={cloudStaffEmail}
            onChange={event => setCloudStaffEmail(event.target.value)}
            placeholder="staff@example.com"
            autoComplete="off"
            required
          />

          <label>Branch Role</label>
          <select
            style={inputStyle}
            value={cloudRole}
            onChange={event => {
              const nextRole = event.target.value;
              setCloudRole(nextRole);
              setCloudPermissions(createRolePermissionDefaults(nextRole));
            }}
          >
            <option value="staff">Staff</option>
            <option value="manager">Manager</option>
            <option value="admin">Branch Admin (permissions selected below)</option>
          </select>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong>Module permissions</strong>
            <span style={{ color: "#64748b", fontSize: 12 }}>{grantedCount} actions selected</span>
          </div>
          <PermissionEditor value={cloudPermissions} onChange={setCloudPermissions} />

          <button type="submit" disabled={cloudLoading || !cloudBranchId} style={{ ...primaryButton, opacity: cloudLoading ? .65 : 1 }}>
            <UserPlus size={17} /> {cloudLoading ? "Please wait..." : "Invite Staff & Assign Permissions"}
          </button>
        </form>

        {(cloudMessage || cloudError) && (
          <p role="status" style={{ color: cloudError ? "#b91c1c" : "#047857", lineHeight: 1.5 }}>
            {cloudError || cloudMessage}
          </p>
        )}
      </section>

      <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: 8 }}><Users size={20} /> Registered Branch Assignments</h3>
          <button type="button" onClick={() => loadCloudAssignments()} disabled={cloudLoading} style={{ ...primaryButton, background: "#334155" }}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>

        {cloudAssignments.length === 0 ? (
          <p style={{ color: "#64748b", fontSize: 13 }}>{cloudLoading ? "Loading..." : "Is branch mein abhi koi cloud staff assignment nahi."}</p>
        ) : cloudAssignments.map(item => {
          const permissions = normalizeModulePermissions(item.permissions);
          const granted = Object.entries(permissions).flatMap(([module, actions]) =>
            Object.entries(actions).filter(([, allowed]) => allowed).map(([action]) => module + "." + action)
          );
          return (
            <div key={item.user_id} style={{ padding: "14px 0", borderBottom: "1px solid #f1f5f9" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong style={{ fontSize: 13 }}>{item.user_id}</strong>
                  <div style={{ color: "#64748b", fontSize: 12, marginTop: 4 }}>
                    {titleCase(item.role)} · {item.is_active ? "Active" : "Inactive"} · {granted.length} module actions
                  </div>
                  <div style={{ color: "#64748b", fontSize: 11, marginTop: 4, overflowWrap: "anywhere" }}>
                    {granted.length ? granted.join(" · ") : "No module permissions"}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" disabled={cloudLoading} onClick={() => startEditingAssignment(item)} style={{ ...primaryButton, background: "#334155" }}>Edit Permissions</button>
                  <button
                    type="button"
                    disabled={cloudLoading}
                    onClick={() => toggleCloudAssignment(item)}
                    style={{ ...primaryButton, background: item.is_active ? "#b45309" : "#15803d" }}
                  >
                    {item.is_active ? <UserX size={15} /> : <UserCheck size={15} />}
                    {item.is_active ? "Deactivate" : "Activate"}
                  </button>
                </div>
              </div>
              {editingAssignment === item.user_id && (
                <div style={{ marginTop: 14, padding: 14, borderRadius: 10, background: "#f8fafc", display: "grid", gap: 12 }}>
                  <label>Branch Role
                    <select value={assignmentRole} onChange={event => setAssignmentRole(event.target.value)} style={{ ...inputStyle, marginTop: 6 }}>
                      <option value="staff">Staff</option>
                      <option value="manager">Manager</option>
                      <option value="admin">Branch Admin</option>
                    </select>
                  </label>
                  <strong>Edit module permissions</strong>
                  <PermissionEditor value={assignmentPermissions} onChange={setAssignmentPermissions} />
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" disabled={cloudLoading} onClick={() => saveEditedAssignment(item)} style={primaryButton}>Save Permissions</button>
                    <button type="button" disabled={cloudLoading} onClick={() => setEditingAssignment(null)} style={{ ...primaryButton, background: "#64748b" }}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </section>
      <p style={{ color: "#64748b", fontSize: 12, lineHeight: 1.5 }}>
        Signed in as {user?.email || "business administrator"}. Permission changes are being prepared for the matching database-side enforcement before release.
      </p>
    </div>
  );
}
