import React, { useEffect, useState } from "react";
import { getBranchMemberships, saveBranchMembership, inviteBranchStaff } from "./supabase.js";
import { Users, UserPlus, RefreshCw, UserCheck, UserX } from "lucide-react";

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

const initialPermissions = () => ({
  view: true,
  create: false,
  edit: false,
  delete: false,
  inventory: {
    view: true,
    create: false,
    edit: false,
    delete: false,
    adjust_stock: false
  },
  sales: {
    create: false,
    discount: false
  },
  purchases: { create: false },
  expenses: { create: false },
  supplier_payments: { create: false },
  customer_payments: { create: false }
});

export default function UserManagement({ branches = [] }) {
  const [cloudBranchId, setCloudBranchId] = useState(
    branches.find(branch => branch.is_default)?.id || branches[0]?.id || ""
  );
  const [cloudStaffEmail, setCloudStaffEmail] = useState("");
  const [cloudRole, setCloudRole] = useState("staff");
  const [cloudPermissions, setCloudPermissions] = useState(initialPermissions);
  const [cloudAssignments, setCloudAssignments] = useState([]);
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
    } catch (err) {
      setCloudError(err.message || "Cloud branch assignments load nahi ho sakin. Supabase migrations check karein.");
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
        permissions: cloudPermissions
      });
      setCloudMessage("Invitation " + result.email + " par bhej di gayi. Staff invite accept karke apna password set kare.");
      setCloudStaffEmail("");
      await loadCloudAssignments(cloudBranchId);
    } catch (err) {
      setCloudError(err.message || "Staff invitation nahi bheji ja saki.");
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
        permissions: item.permissions || {},
        isActive: !item.is_active
      });
      setCloudMessage(item.is_active ? "Staff branch access deactivate kar diya." : "Staff branch access activate kar diya.");
      await loadCloudAssignments(cloudBranchId);
    } catch (err) {
      setCloudError(err.message || "Assignment status update nahi hua.");
    } finally {
      setCloudLoading(false);
    }
  }

  useEffect(() => {
    if (cloudBranchId) loadCloudAssignments(cloudBranchId);
  }, [cloudBranchId]);

  return (
    <div style={{ padding: 22, maxWidth: 1150, margin: "0 auto", color: "#0f172a" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 24 }}>
        <div style={{ width: 54, height: 54, borderRadius: 15, background: "#e0e7ff", color: "#3730a3", display: "grid", placeItems: "center" }}>
          <Users size={28} />
        </div>
        <div>
          <h2 style={{ margin: 0 }}>Staff & Access Management</h2>
          <p style={{ margin: "5px 0 0", color: "#64748b" }}>
            Secure email invitations aur branch access yahan manage karein.
          </p>
        </div>
      </div>

      <section style={{ padding: 20, background: "#fff", border: "1px solid #c7d2fe", borderRadius: 14 }}>
        <h3 style={{ marginTop: 0 }}>Cloud Branch Access & Permissions</h3>
        <p style={{ color: "#64748b", fontSize: 13, lineHeight: 1.6 }}>
          Staff ka email enter karein. Al Syed Business Suite Supabase Auth invitation bhej kar usay business staff membership aur selected branch permissions ke saath assign karega. Staff invite accept karke apna password set karega.
        </p>
        <div role="note" style={{ padding: 12, marginBottom: 14, borderRadius: 9, background: "#eff6ff", border: "1px solid #bfdbfe", color: "#1e40af", fontSize: 13, lineHeight: 1.55 }}>
          <strong>Permission status:</strong> Inventory, POS Sales, Purchases, Expenses, Supplier Payments aur Customer Payments ke selected create actions alag control hote hain. Refund, Cash Approval aur Reports ke detailed action permissions abhi mukammal nahi; purane staff records ke legacy branch grants alag se review karne honge.
        </div>

        <label style={{ display: "block", marginBottom: 6 }}>Branch</label>
        <select value={cloudBranchId} onChange={event => setCloudBranchId(event.target.value)} style={{ ...inputStyle, marginBottom: 14 }}>
          <option value="">Select branch</option>
          {branches.map(branch => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>

        <form onSubmit={inviteCloudStaff} style={{ display: "grid", gap: 12 }}>
          <label>Staff Email Address</label>
          <input type="email" style={inputStyle} value={cloudStaffEmail} onChange={event => setCloudStaffEmail(event.target.value)} placeholder="staff@example.com" required />
          <label>Role</label>
          <select style={inputStyle} value={cloudRole} onChange={event => setCloudRole(event.target.value)}>
            <option value="staff">Staff</option>
            <option value="manager">Manager</option>
            <option value="admin">Branch Admin</option>
          </select>

          <strong>Branch-level allowed actions</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {["view", "create", "edit", "delete"].map(permission => (
              <label key={permission} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={cloudPermissions[permission] === true} onChange={event => setCloudPermissions(current => ({ ...current, [permission]: event.target.checked }))} />
                {permission[0].toUpperCase() + permission.slice(1)}
              </label>
            ))}
          </div>

          <strong>Inventory permissions</strong>
          <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>Inventory actions alag control karein. General branch permissions se ye grants khud-ba-khud nahi milte.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {["view", "create", "edit", "delete", "adjust_stock"].map(permission => (
              <label key={permission} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={cloudPermissions.inventory?.[permission] === true}
                  onChange={event => setCloudPermissions(current => ({
                    ...current,
                    inventory: { ...(current.inventory || {}), [permission]: event.target.checked }
                  }))}
                  aria-label={`Inventory ${permission}`}
                />
                {permission === "adjust_stock" ? "Adjust Stock" : permission[0].toUpperCase() + permission.slice(1)}
              </label>
            ))}
          </div>

          <strong>POS Sales permissions</strong>
          <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>In permissions se staff ko POS sale banane aur discount dene ka ikhtiyar milega. Dono alag control hain.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {["create", "discount"].map(permission => (
              <label key={permission} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={cloudPermissions.sales?.[permission] === true}
                  onChange={event => setCloudPermissions(current => ({
                    ...current,
                    sales: { ...(current.sales || {}), [permission]: event.target.checked }
                  }))}
                  aria-label={`POS Sales ${permission}`}
                />
                {permission === "create" ? "Create Sale" : "Apply Discount"}
              </label>
            ))}
          </div>

          <strong>Financial transaction permissions</strong>
          <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>Har action alag allow karein. Purchase ke saath initial payment tabhi record hogi jab Purchase aur Supplier Payment dono allow hon.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
            {[
              ["purchases", "Create Purchase"],
              ["expenses", "Create Expense"],
              ["supplier_payments", "Record Supplier Payment"],
              ["customer_payments", "Record Customer Payment"]
            ].map(([module, label]) => (
              <label key={module} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  type="checkbox"
                  checked={cloudPermissions[module]?.create === true}
                  onChange={event => setCloudPermissions(current => ({
                    ...current,
                    [module]: { create: event.target.checked }
                  }))}
                  aria-label={label}
                />
                {label}
              </label>
            ))}
          </div>

          <button type="submit" disabled={cloudLoading || !cloudBranchId} style={{ ...primaryButton, opacity: cloudLoading ? .65 : 1 }}>
            <UserPlus size={17} /> {cloudLoading ? "Sending invitation..." : "Invite Staff & Assign Branch"}
          </button>
        </form>

        {(cloudMessage || cloudError) && (
          <p role="status" style={{ color: cloudError ? "#b91c1c" : "#047857", lineHeight: 1.5 }}>
            {cloudError || cloudMessage}
          </p>
        )}

        <div style={{ marginTop: 18, borderTop: "1px solid #e2e8f0", paddingTop: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong>Registered branch assignments</strong>
            <button type="button" onClick={() => loadCloudAssignments()} disabled={cloudLoading} style={{ ...primaryButton, background: "#334155" }}>
              <RefreshCw size={15} /> Refresh
            </button>
          </div>
          {cloudAssignments.length === 0 ? (
            <p style={{ color: "#64748b", fontSize: 13 }}>{cloudLoading ? "Loading..." : "No cloud assignments found for this branch."}</p>
          ) : cloudAssignments.map(item => (
            <div key={item.user_id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "12px 0", borderBottom: "1px solid #f1f5f9" }}>
              <div style={{ minWidth: 0 }}>
                <strong style={{ fontSize: 13 }}>{item.user_id}</strong>
                <div style={{ color: "#64748b", fontSize: 12 }}>
                  {item.role} · {item.is_active ? "Active" : "Inactive"} · {
                    [
                      ...Object.entries(item.permissions || {}).filter(([, allowed]) => allowed === true).map(([key]) => key),
                      ...Object.entries(item.permissions?.inventory || {}).filter(([, allowed]) => allowed === true).map(([key]) => `inventory.${key}`),
                      ...Object.entries(item.permissions?.sales || {}).filter(([, allowed]) => allowed === true).map(([key]) => `sales.${key}`),
                      ...["purchases", "expenses", "supplier_payments", "customer_payments"].flatMap(module =>
                        Object.entries(item.permissions?.[module] || {}).filter(([, allowed]) => allowed === true).map(([key]) => `${module}.${key}`)
                      )
                    ].join(", ") || "No permissions"
                  }
                </div>
              </div>
              <button type="button" disabled={cloudLoading} onClick={() => toggleCloudAssignment(item)} style={{ ...primaryButton, background: item.is_active ? "#b45309" : "#15803d" }}>
                {item.is_active ? <UserX size={15} /> : <UserCheck size={15} />}
                {item.is_active ? "Deactivate" : "Activate"}
              </button>
            </div>
          ))}
        </div>
      </section>

      <div role="note" style={{ marginTop: 22, padding: 16, background: "#fff7ed", color: "#9a3412", border: "1px solid #fed7aa", borderRadius: 11, fontSize: 13, lineHeight: 1.6 }}>
        <strong>Legacy local accounts:</strong> Purane browser-only username/PIN records cloud login mein use nahi hote. Successful cloud login par app in obsolete records ko browser se clear kar sakti hai; is screen se unhein manage nahi kiya jata. Real staff ke liye upar email invitation use karein.
      </div>
    </div>
  );
}
