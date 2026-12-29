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
    discount: false,
    create_return: false,
    confirm_refund_payout: false,
    create_exchange: false
  },
  purchases: { create: false },
  expenses: { create: false },
  supplier_payments: { create: false },
  customer_payments: { create: false },
  customers: { view_financials: false, issue_store_credit: false, redeem_store_credit: false },
  cash_register: { view: false, request_cash_in: false, request_cash_out: false, approve: false, reject: false },
  reports: { view: false, export: false },
  vouchers: { view: false, create: false, edit: false, delete: false, redeem: false }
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
          <strong>Permission status:</strong> Inventory, POS Sales, Purchases, Expenses, Payments, Cash Register, Reports aur Vouchers ke module actions alag control hote hain. Purane staff records ke legacy branch grants ko separately review karna zaroori hai.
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


          <strong>Customer Financial & Store Credit permissions</strong>
          <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>Customer financial details dekhne ke liye View Customer Financials on hona zaroori hai. Issue aur Redeem alag actions hain aur unke liye bhi view permission ke saath apna toggle on karein.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {[
              ["view_financials", "View Customer Financials"],
              ["issue_store_credit", "Issue Store Credit"],
              ["redeem_store_credit", "Redeem Store Credit"]
            ].map(([permission, label]) => (
              <label key={permission} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={cloudPermissions.customers?.[permission] === true}
                  onChange={event => setCloudPermissions(current => ({...current, customers: {...(current.customers || {}), [permission]: event.target.checked}}))}
                  aria-label={label} />
                {label}
              </label>
            ))}
          </div>

          <strong>Cash Register permissions</strong>
          <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>Cash In request, Cash Out request, approval aur rejection alag controls hain. Approval sirf trusted manager ko dein; opening balance aur daily closing admin-only rahenge.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {[
              ["view", "View Cash Register"],
              ["request_cash_in", "Request Cash In"],
              ["request_cash_out", "Request Cash Out"],
              ["approve", "Approve Cash Request"],
              ["reject", "Reject Cash Request"]
            ].map(([permission, label]) => (
              <label key={permission} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={cloudPermissions.cash_register?.[permission] === true}
                  onChange={event => setCloudPermissions(current => ({
                    ...current,
                    cash_register: { ...(current.cash_register || {}), [permission]: event.target.checked }
                  }))}
                  aria-label={`Cash Register ${label}`}
                />
                {label}
              </label>
            ))}
          </div>

          <strong>Reports permissions</strong>
          <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>Business Reports dekhne aur report file/PDF export karne ka access alag diya ja sakta hai. Dono default se band hain.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {[
              ["view", "View Business Reports"],
              ["export", "Export / Print Reports"]
            ].map(([permission, label]) => (
              <label key={permission} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={cloudPermissions.reports?.[permission] === true}
                  onChange={event => setCloudPermissions(current => ({
                    ...current,
                    reports: { ...(current.reports || {}), [permission]: event.target.checked }
                  }))}
                  aria-label={`Reports ${label}`}
                />
                {label}
              </label>
            ))}
          </div>

          <strong>Voucher permissions</strong>
          <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>Voucher dekhna, banana, edit/delete karna aur POS par redeem karna alag permissions hain. Har action default se band hai.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {[
              ["view", "View Vouchers"],
              ["create", "Create Vouchers"],
              ["edit", "Edit Vouchers"],
              ["delete", "Delete Vouchers"],
              ["redeem", "Redeem at POS"]
            ].map(([permission, label]) => (
              <label key={permission} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  type="checkbox"
                  checked={cloudPermissions.vouchers?.[permission] === true}
                  onChange={event => setCloudPermissions(current => ({
                    ...current,
                    vouchers: { ...(current.vouchers || {}), [permission]: event.target.checked }
                  }))}
                  aria-label={label}
                />
                {label}
              </label>
            ))}
          </div>

          <strong>POS Sales permissions</strong>
          <p style={{ margin: 0, color: "#64748b", fontSize: 12 }}>Sale banana, discount, return, refund payout aur exchange har aik ka alag ikhtiyar hai. Refund payout ko sirf bharosemand staff ko dein.</p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
            {["create", "discount", "create_return", "confirm_refund_payout", "create_exchange"].map(permission => (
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
                {{
                  create: "Create Sale",
                  discount: "Apply Discount",
                  create_return: "Create Return",
                  confirm_refund_payout: "Confirm Refund Payout",
                  create_exchange: "Create Exchange"
                }[permission]}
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
                      ...["purchases", "expenses", "supplier_payments", "customer_payments", "cash_register", "reports", "vouchers"].flatMap(module =>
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
