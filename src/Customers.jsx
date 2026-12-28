
import React, { useEffect, useMemo, useRef, useState } from "react";
import { getBranchData, saveBranchData, saveBranchDataBatch } from "./storage.js";
import { getCustomerCreditBalance, summarizeCustomerCredits } from "./customerCreditUtils.js";
import {
  getCloudBranchCustomers,
  getCloudBranchSales,
  getCloudBranchStoreCredits,
  getCloudSessionContext,
  commitCustomerProfile,
  commitCustomerPayment,
  issueCustomerStoreCredit,
  redeemCustomerStoreCredit,
  createCloudIdempotencyKey
} from "./supabase.js";
import { calculateLoyaltyPoints } from "./loyaltyUtils.js";
import { buildCsv } from "./csvExportUtils.js";

const MEMBERSHIPS = ["Basic", "Silver", "Gold", "Platinum"];
const CUSTOMER_KEY = "customers";
const SALES_KEY = "sales";

const emptyForm = {
  name: "",
  phone: "",
  address: "",
  membership: "Basic",
  notes: "",
};

const styles = {
  page: { padding: 20, color: "#1f2937", fontFamily: "Arial, sans-serif" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 20 },
  title: { fontSize: 25, fontWeight: 800, margin: 0 },
  subtitle: { color: "#64748b", marginTop: 6, fontSize: 13 },
  stats: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 12, marginBottom: 20 },
  stat: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 16 },
  statLabel: { color: "#64748b", fontSize: 12, marginBottom: 8 },
  statValue: { fontSize: 23, fontWeight: 800 },
  panel: { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 16, marginBottom: 18 },
  input: { width: "100%", boxSizing: "border-box", padding: "11px 12px", border: "1px solid #cbd5e1", borderRadius: 8, fontSize: 14, marginTop: 6, background: "#fff" },
  label: { display: "block", fontSize: 13, fontWeight: 700, marginBottom: 12 },
  button: { border: 0, borderRadius: 8, padding: "11px 15px", fontWeight: 700, cursor: "pointer", background: "#0f766e", color: "#fff" },
  secondary: { background: "#e2e8f0", color: "#1e293b" },
  danger: { background: "#fee2e2", color: "#991b1b" },
  tableWrap: { overflowX: "auto" },
  table: { width: "100%", borderCollapse: "collapse", minWidth: 680 },
  th: { textAlign: "left", padding: 12, background: "#f8fafc", color: "#475569", fontSize: 12, borderBottom: "1px solid #e2e8f0" },
  td: { padding: 12, borderBottom: "1px solid #f1f5f9", fontSize: 13, verticalAlign: "top" },
  badge: { display: "inline-block", padding: "5px 9px", borderRadius: 20, background: "#e0f2fe", color: "#075985", fontSize: 11, fontWeight: 700 },
};

function makeId() {
  return "CUS-" + Date.now() + "-" + Math.floor(Math.random() * 1000);
}

function money(value) {
  return "Rs. " + Number(value || 0).toLocaleString("en-PK");
}

export default function Customers({ branchId = "", branchIsDefault = false, canCreatePayment = false, canViewFinancials = false, canIssueStoreCredit = false, canRedeemStoreCredit = false }) {
  const [customers, setCustomers] = useState([]);
  const [cloudCustomersStatus, setCloudCustomersStatus] = useState("loading");
  const [savingCustomer, setSavingCustomer] = useState(false);
  const profileKeyRef = useRef(null);
  const [sales, setSales] = useState(() => canViewFinancials ? getBranchData(SALES_KEY, branchId, [], branchIsDefault) : []);
  const [cloudSales, setCloudSales] = useState([]);
  const [cloudSalesStatus, setCloudSalesStatus] = useState("loading");
  const paymentKeysRef = useRef({});
  const [customerCredits, setCustomerCredits] = useState([]);
  const [legacyLocalCredits, setLegacyLocalCredits] = useState([]);
  const [cloudCreditsStatus, setCloudCreditsStatus] = useState("loading");
  const creditKeysRef = useRef({});
  const [exchanges, setExchanges] = useState(() => canViewFinancials ? getBranchData("sales_exchanges", branchId, [], branchIsDefault) : []);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [search, setSearch] = useState("");
  const [membershipFilter, setMembershipFilter] = useState("All");
  const [customerSort, setCustomerSort] = useState("name-asc");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setSales(canViewFinancials ? getBranchData(SALES_KEY, branchId, [], branchIsDefault) : []);
    setCustomerCredits([]);
    setLegacyLocalCredits(canViewFinancials ? getBranchData("customer_credits", branchId, [], branchIsDefault) : []);
    setCloudCreditsStatus(canViewFinancials ? "loading" : "restricted");
    setExchanges(canViewFinancials ? getBranchData("sales_exchanges", branchId, [], branchIsDefault) : []);
    setSelectedCustomer(null);
    setEditingId(null);
    setForm(emptyForm);
  }, [branchId, branchIsDefault, canViewFinancials]);

  useEffect(() => {
    let active = true;
    setCustomers([]);
    setCloudCustomersStatus("loading");
    profileKeyRef.current = null;
    (async () => {
      try {
        const session = getCloudSessionContext();
        if (!session.online) throw new Error("Customer records ke liye online Supabase login zaroori hai.");
        if (!branchId) throw new Error("Pehle active branch select karein.");
        const [rows, credits] = await Promise.all([
          getCloudBranchCustomers(branchId, { includeFinancials: canViewFinancials }),
          canViewFinancials ? getCloudBranchStoreCredits(branchId) : Promise.resolve([])
        ]);
        if (!active) return;
        setCustomers(rows);
        setCustomerCredits(credits);
        setCloudCreditsStatus(canViewFinancials ? "ready" : "restricted");
        setCloudCustomersStatus("ready");
      } catch (error) {
        if (!active) return;
        setCustomers([]);
        setCustomerCredits([]);
        setCloudCreditsStatus("error");
        setCloudCustomersStatus("error");
        setMessage(error?.message || "Cloud customer/credit records load nahi ho sake.");
      }
    })();
    return () => { active = false; };
  }, [branchId, canViewFinancials]);

  useEffect(() => {
    let active = true;
    if (!canViewFinancials) {
      setCloudSales([]);
      setCloudSalesStatus("restricted");
      return () => { active = false; };
    }
    const refreshCloudSales = async () => {
      try {
        const rows = await getCloudBranchSales(branchId);
        if (!active) return;
        setCloudSales(rows);
        setCloudSalesStatus("ready");
      } catch (error) {
        if (!active) return;
        setCloudSales([]);
        setCloudSalesStatus("error");
        console.error("Customer cloud invoice load failed:", error);
      }
    };
    setCloudSales([]);
    setCloudSalesStatus("loading");
    refreshCloudSales();
    const handleCloudRefresh = () => refreshCloudSales();
    window.addEventListener("salesUpdated", handleCloudRefresh);
    window.addEventListener("returnsUpdated", handleCloudRefresh);
    window.addEventListener("cashLedgerUpdated", handleCloudRefresh);
    return () => {
      active = false;
      window.removeEventListener("salesUpdated", handleCloudRefresh);
      window.removeEventListener("returnsUpdated", handleCloudRefresh);
      window.removeEventListener("cashLedgerUpdated", handleCloudRefresh);
    };
  }, [branchId, canViewFinancials]);

  useEffect(() => {
    const refreshFinancials = () => {
      if (!canViewFinancials) {
        setSales([]);
        setCustomerCredits([]);
        setLegacyLocalCredits([]);
        setExchanges([]);
        return;
      }
      setSales(getBranchData(SALES_KEY, branchId, [], branchIsDefault));
      setCustomerCredits(getBranchData("customer_credits", branchId, [], branchIsDefault));
      setLegacyLocalCredits(getBranchData("customer_credits", branchId, [], branchIsDefault));
      setExchanges(getBranchData("sales_exchanges", branchId, [], branchIsDefault));
    };
    window.addEventListener("salesUpdated", refreshFinancials);
    window.addEventListener("returnsUpdated", refreshFinancials);
    return () => {
      window.removeEventListener("salesUpdated", refreshFinancials);
      window.removeEventListener("returnsUpdated", refreshFinancials);
    };
  }, [branchId, branchIsDefault, canViewFinancials]);

  const updateField = (field, value) => {
    setForm((old) => ({ ...old, [field]: value }));
  };

  const resetForm = () => {
    setForm(emptyForm);
    setEditingId(null);
  };

  const normalizePhone = (value) => String(value || "").replace(/\D/g, "");

  const saveCustomer = async (event) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) return setMessage("Customer name is required.");
    if (cloudCustomersStatus !== "ready") return setMessage("Cloud customer connection ready nahi. Local-only saving disabled hai.");

    const phone = form.phone.trim();
    const normalized = normalizePhone(phone);
    const duplicate = customers.find(customer =>
      String(customer.id) !== String(editingId || "") &&
      normalized && normalizePhone(customer.phone) === normalized
    );
    if (duplicate) return setMessage("This phone number is already registered to " + duplicate.name + ".");

    const session = getCloudSessionContext();
    if (!session.online || !session.businessId || !branchId) {
      setCloudCustomersStatus("error");
      return setMessage("Online login ya active branch available nahi.");
    }

    const payload = {
      action: editingId ? "update" : "create",
      branch_id: branchId,
      ...(editingId ? { customer_id: editingId } : {}),
      name,
      phone,
      address: form.address.trim(),
      membership: form.membership || "Basic",
      notes: form.notes.trim()
    };
    const fingerprint = JSON.stringify(payload);
    if (!profileKeyRef.current || profileKeyRef.current.fingerprint !== fingerprint) {
      try {
        profileKeyRef.current = { fingerprint, key: createCloudIdempotencyKey() };
      } catch (error) {
        return setMessage(error?.message || "Secure customer key generate nahi hui.");
      }
    }

    setSavingCustomer(true);
    setMessage("");
    try {
      const result = await commitCustomerProfile({
        businessId: session.businessId,
        idempotencyKey: profileKeyRef.current.key,
        payload
      });
      if (!result?.success || !result?.customer_id) {
        throw new Error("Database ne customer profile confirmation return nahi ki.");
      }
      const rows = await getCloudBranchCustomers(branchId, { includeFinancials: canViewFinancials });
      setCustomers(rows);
      setCloudCustomersStatus("ready");
      profileKeyRef.current = null;
      setMessage(editingId ? "Customer cloud profile updated successfully." : "Customer registered in cloud successfully.");
      resetForm();
    } catch (error) {
      setMessage("Customer save confirmation nahi mili: " + (error?.message || "Unknown error") + ". Retry par duplicate customer create nahi hoga.");
    } finally {
      setSavingCustomer(false);
    }
  };

  const editCustomer = (customer) => {
    setForm({
      name: customer.name || "",
      phone: customer.phone || "",
      address: customer.address || "",
      membership: customer.membership || "Basic",
      notes: customer.notes || "",
    });
    setEditingId(customer.id);
    setSelectedCustomer(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const deleteCustomer = () => {
    setMessage("Customer deletion cloud audit/archive workflow ke baad enable hoga. Existing customer records protected hain.");
  };

  const customerSales = (customer) => {
    if (!canViewFinancials) return [];
    const customerId = String(customer.id ?? customer._id ?? "");
    const customerPhone = normalizePhone(customer.phone);

    const sourceSales = cloudSalesStatus === "ready" ? cloudSales : sales;
    return sourceSales.filter((sale) => {
      // A saved customer ID is authoritative. Never attach that invoice to
      // another customer merely because their name or phone happens to match.
      if (sale.customerId != null && String(sale.customerId) !== "" &&
          customerId !== "" && String(sale.customerId) === customerId) return true;

      // Cloud customer IDs are UUIDs while older local customer cards may
      // still carry legacy IDs. A normalized phone is a safe cross-reference.
      const salePhone = normalizePhone(sale.customerPhone);
      if (customerPhone && salePhone) return customerPhone === salePhone;
      if (sale.customerId != null && String(sale.customerId) !== "") return false;

      // Name-only legacy matching is safe only when the name is unique in
      // this branch's customer directory.
      if (customerPhone || salePhone) return false;
      const sameName = String(sale.customer || "").trim().toLowerCase() ===
        String(customer.name || "").trim().toLowerCase();
      if (!sameName) return false;
      const sameNameCustomers = customers.filter(item =>
        String(item.name || "").trim().toLowerCase() ===
        String(customer.name || "").trim().toLowerCase()
      );
      return sameNameCustomers.length === 1;
    });
  };

  const filteredCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();

    return customers.filter((customer) => {
      const matchesSearch =
        !query ||
        (customer.name || "").toLowerCase().includes(query) ||
        (customer.phone || "").toLowerCase().includes(query) ||
        (customer.address || "").toLowerCase().includes(query);

      const matchesMembership =
        membershipFilter === "All" ||
        (customer.membership || "Basic") === membershipFilter;

      return matchesSearch && matchesMembership;
    });
  }, [customers, search, membershipFilter]);

  const totalSales = (customer) =>
    customerSales(customer).reduce((sum, sale) => sum + Number(sale.total || 0), 0);

  const totalReceived = (customer) =>
    customerSales(customer).reduce((sum, sale) => sum + (
      cloudSalesStatus === "ready"
        ? Math.max(0, Number(sale.received || 0))
        : Math.max(0, Number(sale.received ?? sale.payment ?? 0) - Number(sale.changeGiven ?? sale.change ?? 0))
    ), 0);

  const totalDue = (customer) =>
    customerSales(customer).reduce((sum, sale) => sum + Math.max(0, Number(sale.remaining || 0)), 0);

  const collectCustomerPayment = async (sale) => {
    if (!canCreatePayment) return window.alert("Aapko customer payment record karne ki permission nahi di gayi.");
    if (!canViewFinancials) return window.alert("Customer financial view permission bhi zaroori hai.");
    const outstanding = Math.max(0, Number(sale.remaining || 0));
    if (!sale.cloudSaleId || outstanding <= 0) {
      setMessage("Cloud invoice unavailable ya outstanding balance zero hai.");
      return;
    }
    const entered = window.prompt("Invoice " + sale.id + " ka payment enter karein. Outstanding: " + money(outstanding));
    if (entered === null) return;
    const amount = Number(entered);
    if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding) {
      window.alert("Payment amount outstanding se zyada ya zero nahi ho sakta.");
      return;
    }
    const method = window.prompt("Payment method (Cash / JazzCash / Easypaisa / Bank / Card):", "Cash");
    if (method === null) return;

    const session = getCloudSessionContext();
    if (!session.online || !session.businessId) {
      window.alert("Customer payment ke liye online Supabase login zaroori hai.");
      return;
    }

    const keySlot = String(sale.cloudSaleId) + ":" + amount.toFixed(2) + ":" + String(method).trim().toLowerCase();
    if (!paymentKeysRef.current[keySlot]) {
      try {
        paymentKeysRef.current[keySlot] = createCloudIdempotencyKey();
      } catch (error) {
        window.alert(error?.message || "Secure payment key generate nahi hui.");
        return;
      }
    }

    try {
      const result = await commitCustomerPayment({
        businessId: session.businessId,
        idempotencyKey: paymentKeysRef.current[keySlot],
        payload: {
          branch_id: branchId,
          sale_id: sale.cloudSaleId,
          amount: Number(amount.toFixed(2)),
          payment_method: String(method || "Cash").trim().toLowerCase()
        }
      });
      if (!result?.success || !result?.payment_id || !result?.ledger_entry_id) {
        throw new Error("Database ne payment aur cash ledger ki complete confirmation nahi di.");
      }
      delete paymentKeysRef.current[keySlot];

      try {
        const latestCloudSales = await getCloudBranchSales(branchId);
        setCloudSales(latestCloudSales);
        setCloudSalesStatus("ready");
      } catch (refreshError) {
        setCloudSales(old => old.map(item => String(item.cloudSaleId) === String(sale.cloudSaleId)
          ? { ...item, received: Number(result.received), remaining: Number(result.remaining) }
          : item));
        setCloudSalesStatus("error");
        console.error("Invoice payment committed; cloud refresh failed:", refreshError);
      }
      window.dispatchEvent(new Event("cashLedgerUpdated"));
      setMessage("Cloud payment successfully recorded for " + sale.id + ". Outstanding: " + money(result.remaining));
    } catch (error) {
      window.alert("Payment confirmation nahi mili: " + (error?.message || "Unknown error") + "\nRetry karne par isi payment key ka istemal hoga; duplicate payment nahi banegi.");
    }
  };

  const refreshCloudCreditsAndSales = async () => {
    const [credits, invoices] = await Promise.all([
      getCloudBranchStoreCredits(branchId),
      getCloudBranchSales(branchId)
    ]);
    setCustomerCredits(credits);
    setCloudCreditsStatus("ready");
    setCloudSales(invoices);
    setCloudSalesStatus("ready");
  };

  const issueCustomerCredit = async () => {
    if (!canViewFinancials || !canIssueStoreCredit) return window.alert("Aapko store credit issue karne ki permission nahi di gayi.");
    if (!selectedCustomer || cloudCustomersStatus !== "ready" || cloudCreditsStatus !== "ready") return;
    const amountText = window.prompt("Customer ko kitna store credit issue karna hai? Rs.");
    if (amountText === null) return;
    const amount = Number(amountText);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999999) {
      window.alert("Valid positive amount enter karein.");
      return;
    }
    const reference = window.prompt("Credit reference (optional):", "Customer goodwill credit");
    if (reference === null) return;
    const note = window.prompt("Reason / note (optional):", "");
    if (note === null) return;
    const session = getCloudSessionContext();
    if (!session.online || !session.businessId || !branchId) {
      window.alert("Store credit issue karne ke liye online login aur branch zaroori hai.");
      return;
    }
    const payload = {
      branch_id: branchId,
      customer_id: selectedCustomer.id,
      amount: Number(amount.toFixed(2)),
      reference: reference.trim(),
      note: note.trim()
    };
    const fingerprint = JSON.stringify(payload);
    if (!creditKeysRef.current["issue:" + fingerprint]) {
      try { creditKeysRef.current["issue:" + fingerprint] = createCloudIdempotencyKey(); }
      catch (error) { window.alert(error?.message || "Secure credit key generate nahi hui."); return; }
    }
    try {
      const result = await issueCustomerStoreCredit({
        businessId: session.businessId,
        idempotencyKey: creditKeysRef.current["issue:" + fingerprint],
        payload
      });
      if (!result?.success || !result?.credit_id || !result?.transaction_id) {
        throw new Error("Database ne store credit issue confirm nahi kiya.");
      }
      delete creditKeysRef.current["issue:" + fingerprint];
      await refreshCloudCreditsAndSales();
      setMessage(money(amount) + " store credit successfully issue ho gaya.");
    } catch (error) {
      window.alert("Credit issue confirmation nahi mili: " + (error?.message || "Unknown error") + ". Retry duplicate credit create nahi karega.");
    }
  };

  const applyCreditToInvoice = async (sale, credit) => {
    if (!canViewFinancials || !canRedeemStoreCredit) return window.alert("Aapko store credit redeem karne ki permission nahi di gayi.");
    const maxApply = Math.min(
      getCustomerCreditBalance([credit], selectedCustomer?.id),
      Math.max(0, Number(sale.remaining || 0))
    );
    if (!selectedCustomer || !sale.cloudSaleId || !credit.cloudCreditId || maxApply <= 0) return;
    const entered = window.prompt("Invoice " + sale.id + " par kitna store credit apply karna hai? Maximum: " + money(maxApply), String(maxApply));
    if (entered === null) return;
    const amount = Number(entered);
    if (!Number.isFinite(amount) || amount <= 0 || amount > maxApply) {
      window.alert("Credit amount available balance ya invoice due se zyada nahi ho sakta.");
      return;
    }
    const session = getCloudSessionContext();
    if (!session.online || !session.businessId) {
      window.alert("Store credit redeem karne ke liye online login zaroori hai.");
      return;
    }
    const payload = {
      branch_id: branchId,
      customer_id: selectedCustomer.id,
      credit_id: credit.cloudCreditId,
      sale_id: sale.cloudSaleId,
      amount: Number(amount.toFixed(2))
    };
    const fingerprint = JSON.stringify(payload);
    if (!creditKeysRef.current["redeem:" + fingerprint]) {
      try { creditKeysRef.current["redeem:" + fingerprint] = createCloudIdempotencyKey(); }
      catch (error) { window.alert(error?.message || "Secure redemption key generate nahi hui."); return; }
    }
    try {
      const result = await redeemCustomerStoreCredit({
        businessId: session.businessId,
        idempotencyKey: creditKeysRef.current["redeem:" + fingerprint],
        payload
      });
      if (!result?.success || !result?.transaction_id) {
        throw new Error("Database ne credit redemption confirm nahi ki.");
      }
      delete creditKeysRef.current["redeem:" + fingerprint];
      await refreshCloudCreditsAndSales();
      window.dispatchEvent(new Event("salesUpdated"));
      setMessage(money(amount) + " store credit invoice " + sale.id + " par apply ho gaya.");
    } catch (error) {
      window.alert("Credit redemption confirmation nahi mili: " + (error?.message || "Unknown error") + ". Retry duplicate redemption nahi karega.");
    }
  };

  // Starter loyalty rule: 1 point for every Rs. 100 of completed customer sales.
  // Points are calculated from saved invoices, so old sales are included automatically.
  const loyaltyPoints = (customer) => {
    if (cloudCustomersStatus === "ready" && customer.loyalty_points != null) {
      return Math.max(0, Number(customer.loyalty_points) || 0);
    }
    return customerSales(customer).reduce((sum, sale) =>
      sum + Number(sale.loyaltyPointsEarned ?? calculateLoyaltyPoints(sale.total, sale.customerId ?? customer.id)), 0);
  };

  const sortedCustomers = useMemo(() => {
    const rows = filteredCustomers.slice();
    const compareText = (a, b) => String(a.name || "").localeCompare(String(b.name || ""), "en", { sensitivity: "base" });
    rows.sort((a, b) => {
      if (customerSort === "sales-desc") return totalSales(b) - totalSales(a) || compareText(a, b);
      if (customerSort === "due-desc") return totalDue(b) - totalDue(a) || compareText(a, b);
      if (customerSort === "points-desc") return loyaltyPoints(b) - loyaltyPoints(a) || compareText(a, b);
      return compareText(a, b);
    });
    return rows;
  }, [filteredCustomers, customerSort, cloudSales, cloudSalesStatus]);

  const exportVisibleCustomers = () => {
    if (cloudCustomersStatus !== "ready" || (canViewFinancials && cloudSalesStatus !== "ready") || !sortedCustomers.length) return;
    const rows = canViewFinancials
      ? [
          ["Customer", "Membership", "Purchase Count", "Sales Total (PKR)", "Loyalty Points", "Outstanding (PKR)"],
          ...sortedCustomers.map(customer => [
            customer.name || "", customer.membership || "Basic", customerSales(customer).length,
            Number(totalSales(customer) || 0), Number(loyaltyPoints(customer) || 0), Number(totalDue(customer) || 0)
          ])
        ]
      : [
          ["Customer", "Phone", "Address", "Membership", "Notes"],
          ...sortedCustomers.map(customer => [
            customer.name || "", customer.phone || "", customer.address || "",
            customer.membership || "Basic", customer.notes || ""
          ])
        ];
    const blob = new Blob([buildCsv(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const dateLabel = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());
    link.download = "al-syed-customers-" + (branchId || "branch") + "-" + dateLabel + ".csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const outstandingCustomerDues = customers.reduce((sum, customer) => sum + totalDue(customer), 0);
  const creditSummary = summarizeCustomerCredits(customerCredits);
  const totalCustomerCredits = [...creditSummary.values()].reduce((sum, value) => sum + value, 0);
  const selectedCreditBalance = canViewFinancials && selectedCustomer ? getCustomerCreditBalance(customerCredits, selectedCustomer.id) : 0;
  const selectedExchanges = canViewFinancials && selectedCustomer ? exchanges.filter(exchange => selectedCustomer.id != null && String(exchange.customerId ?? "") === String(selectedCustomer.id)) : [];

  const totalCustomers = customers.length;
  const platinumCustomers = customers.filter((c) => c.membership === "Platinum").length;
  const totalCustomerSales = customers.reduce((sum, customer) => sum + totalSales(customer), 0);

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Customer Management</h1>
          <p style={styles.subtitle}>Manage customer profiles, memberships and purchase history.</p>
        </div>
        <button
          style={styles.button}
          onClick={() => {
            resetForm();
            setMessage("");
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        >
          + Add Customer
        </button>
      </div>

      <div style={styles.stats}>
        <div style={styles.stat}>
          <div style={styles.statLabel}>Total Customers</div>
          <div style={styles.statValue}>{totalCustomers}</div>
        </div>
        <div style={styles.stat}>
          <div style={styles.statLabel}>Platinum Members</div>
          <div style={styles.statValue}>{platinumCustomers}</div>
        </div>
        {canViewFinancials && <>
          <div style={styles.stat}>
            <div style={styles.statLabel}>Customer Sales (matched)</div>
            <div style={styles.statValue}>{money(totalCustomerSales)}</div>
          </div>
          <div style={styles.stat}>
            <div style={styles.statLabel}>Outstanding Customer Dues</div>
            <div style={{ ...styles.statValue, color: outstandingCustomerDues > 0 ? "#b91c1c" : "#15803d" }}>{money(outstandingCustomerDues)}</div>
          </div>
          <div style={styles.stat}>
            <div style={styles.statLabel}>Customer Store Credit</div>
            <div style={{ ...styles.statValue, color: totalCustomerCredits > 0 ? "#0f766e" : "#64748b" }}>{money(totalCustomerCredits)}</div>
          </div>
        </>}
      </div>

      <div style={styles.panel}>
        <h3 style={{ marginTop: 0 }}>{editingId ? "Edit Customer" : "Register New Customer"}</h3>
        <p role="status" style={{ color: cloudCustomersStatus === "ready" ? "#047857" : "#b91c1c", fontSize: 12 }}>
          {cloudCustomersStatus === "ready" ? "Supabase connected • Customer profiles and memberships sync across devices." : cloudCustomersStatus === "loading" ? "Cloud customer directory loading..." : "Cloud customer directory unavailable. Saving is disabled. " + (message || "")}
        </p>

        <form onSubmit={saveCustomer}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
            <label style={styles.label}>
              Customer Name *
              <input style={styles.input} value={form.name} onChange={(e) => updateField("name", e.target.value)} placeholder="Enter customer name" required />
            </label>

            <label style={styles.label}>
              Phone Number (Optional)
              <input style={styles.input} value={form.phone} onChange={(e) => updateField("phone", e.target.value)} placeholder="03XXXXXXXXX" type="tel" />
            </label>

            <label style={styles.label}>
              Membership Level
              <select style={styles.input} value={form.membership} onChange={(e) => updateField("membership", e.target.value)}>
                {MEMBERSHIPS.map((level) => <option key={level} value={level}>{level}</option>)}
              </select>
            </label>

            <label style={styles.label}>
              Address
              <input style={styles.input} value={form.address} onChange={(e) => updateField("address", e.target.value)} placeholder="Customer address" />
            </label>
          </div>

          <label style={styles.label}>
            Notes
            <textarea style={{ ...styles.input, minHeight: 75, resize: "vertical" }} value={form.notes} onChange={(e) => updateField("notes", e.target.value)} placeholder="Additional customer information" />
          </label>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="submit" style={{ ...styles.button, opacity: cloudCustomersStatus === "ready" && !savingCustomer ? 1 : 0.55 }} disabled={cloudCustomersStatus !== "ready" || savingCustomer}>{savingCustomer ? "Saving to Cloud..." : editingId ? "Update Customer" : "Save Customer"}</button>
            <button type="button" style={{ ...styles.button, ...styles.secondary }} onClick={resetForm} disabled={savingCustomer}>Clear Form</button>
          </div>
        </form>

        {message && <p style={{ marginBottom: 0, color: "#0f766e", fontWeight: 700 }}>{message}</p>}
      </div>

      <div style={styles.panel}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginBottom:12}}><h3 style={{ margin: 0 }}>Customer Directory ({sortedCustomers.length} shown / {customers.length} total)</h3><button type="button" style={styles.button} onClick={exportVisibleCustomers} disabled={cloudCustomersStatus !== "ready" || (canViewFinancials && cloudSalesStatus !== "ready") || !sortedCustomers.length}>Export Visible CSV</button></div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 10, marginBottom: 15 }}>
          <input style={styles.input} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, phone or address..." />
          <select style={styles.input} value={membershipFilter} onChange={(e) => setMembershipFilter(e.target.value)}>
            <option value="All">All Memberships</option>
            {MEMBERSHIPS.map((level) => <option key={level}>{level}</option>)}
          </select>
          <select style={styles.input} aria-label="Sort customer directory" value={customerSort} onChange={(e) => setCustomerSort(e.target.value)}>
            <option value="name-asc">Name A–Z</option>
            {canViewFinancials && <>
              <option value="sales-desc">Highest Sales</option>
              <option value="due-desc">Highest Outstanding</option>
              <option value="points-desc">Most Loyalty Points</option>
            </>}
          </select>
        </div>

        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Customer</th>
                <th style={styles.th}>Phone</th>
                <th style={styles.th}>Membership</th>
                {canViewFinancials && <>
                  <th style={styles.th}>Purchases</th>
                  <th style={styles.th}>Sales Total</th>
                  <th style={styles.th}>Points</th>
                  <th style={styles.th}>Outstanding</th>
                </>}
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedCustomers.map((customer) => {
                const history = customerSales(customer);
                return (
                  <tr key={customer.id}>
                    <td style={styles.td}>
                      <strong>{customer.name}</strong>
                      <div style={{ color: "#64748b", fontSize: 11 }}>{customer.address || "No address"}</div>
                    </td>
                    <td style={styles.td}>{customer.phone || "Not provided"}</td>
                    <td style={styles.td}><span style={styles.badge}>{customer.membership || "Basic"}</span></td>
                    {canViewFinancials && <>
                      <td style={styles.td}>{history.length}</td>
                      <td style={styles.td}>{money(totalSales(customer))}</td>
                      <td style={{ ...styles.td, fontWeight: 800, color: "#0f766e" }}>{loyaltyPoints(customer).toLocaleString("en-PK")} pts</td>
                      <td style={{ ...styles.td, color: totalDue(customer) > 0 ? "#b91c1c" : "#15803d", fontWeight: 700 }}>{money(totalDue(customer))}</td>
                    </>}
                    <td style={styles.td}>
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                        <button style={{ ...styles.button, ...styles.secondary, padding: "7px 9px" }} onClick={() => setSelectedCustomer(customer)}>View</button>
                        <button style={{ ...styles.button, ...styles.secondary, padding: "7px 9px" }} onClick={() => editCustomer(customer)} disabled={cloudCustomersStatus !== "ready"}>Edit</button>
                        <button style={{ ...styles.button, ...styles.danger, padding: "7px 9px", opacity: 0.45 }} onClick={() => deleteCustomer(customer)} disabled title="Customer archive workflow pending">Protected</button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {sortedCustomers.length === 0 && (
                <tr><td style={styles.td} colSpan={canViewFinancials ? 8 : 4}>No customers match the current search or membership filter.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selectedCustomer && (
        <div style={styles.panel}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <div>
              <h3 style={{ margin: 0 }}>{selectedCustomer.name}</h3>
              <p style={styles.subtitle}>Customer Profile & Purchase History</p>
            </div>
            <button style={{ ...styles.button, ...styles.secondary }} onClick={() => setSelectedCustomer(null)}>Close</button>
          </div>

          <p><strong>Phone:</strong> {selectedCustomer.phone || "Not provided"}</p>
          <p><strong>Address:</strong> {selectedCustomer.address || "Not provided"}</p>
          <p><strong>Membership:</strong> {selectedCustomer.membership || "Basic"}</p>
          <p><strong>Notes:</strong> {selectedCustomer.notes || "No notes"}</p>
          {canViewFinancials ? <>
          <p><strong>Total Matched Sales:</strong> {money(totalSales(selectedCustomer))}</p>
          <p><strong>Loyalty Points:</strong> <span style={{ color: "#0f766e", fontWeight: 800 }}>{loyaltyPoints(selectedCustomer).toLocaleString("en-PK")} pts</span> <span style={{ color: "#64748b", fontSize: 12 }}>(1 point per Rs. 100 in matched sales)</span></p>
          <p><strong>Total Received:</strong> {money(totalReceived(selectedCustomer))}</p>
          <p><strong>Outstanding Due:</strong> <span style={{ color: totalDue(selectedCustomer) > 0 ? "#b91c1c" : "#15803d", fontWeight: 800 }}>{money(totalDue(selectedCustomer))}</span></p>
          <p><strong>Available Store Credit:</strong> <span style={{ color: selectedCreditBalance > 0 ? "#0f766e" : "#64748b", fontWeight: 800 }}>{money(selectedCreditBalance)}</span></p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {canIssueStoreCredit && <button style={{ ...styles.button, opacity: cloudCreditsStatus === "ready" ? 1 : 0.5 }} onClick={issueCustomerCredit} disabled={cloudCreditsStatus !== "ready"}>Issue Store Credit</button>}
            {cloudCreditsStatus === "loading" && <span style={{ color: "#64748b", fontSize: 12 }}>Cloud credit balance loading...</span>}
            {cloudCreditsStatus === "error" && <span style={{ color: "#b91c1c", fontSize: 12 }}>Cloud store credit unavailable; issue/redemption disabled.</span>}
          </div>
          {selectedCreditBalance > 0 && <p style={{ color: "#0f766e", fontSize: 12 }}>Cloud store credit available for invoice redemption.</p>}
          {legacyLocalCredits.some(credit => String(credit.customerId ?? "") === String(selectedCustomer.id) && Number(credit.remaining ?? credit.amount) > 0) && <p role="status" style={{ color: "#92400e", fontSize: 12 }}>Purane browser-local exchange credits bhi mojood hain. Yeh records abhi cloud mein migrate nahi hue, is liye read-only hain aur redemption disabled hai. Purane records delete nahi kiye gaye.</p>}
          {selectedExchanges.length > 0 && <>
            <h4>Exchange & Store Credit History</h4>
            <div style={styles.tableWrap}>
              <table style={styles.table}>
                <thead><tr><th style={styles.th}>Date</th><th style={styles.th}>Exchange</th><th style={styles.th}>Returned</th><th style={styles.th}>Replacement</th><th style={styles.th}>Paid</th><th style={styles.th}>Credit</th></tr></thead>
                <tbody>{selectedExchanges.map(exchange => {
                  const credit = customerCredits.find(item => String(item.exchangeId || "") === String(exchange.id));
                  return <tr key={exchange.id}>
                    <td style={styles.td}>{exchange.date ? new Date(exchange.date).toLocaleString() : "—"}</td>
                    <td style={styles.td}>{exchange.id}</td>
                    <td style={styles.td}>{money(exchange.returnValue)}</td>
                    <td style={styles.td}>{money(exchange.replacementValue)}</td>
                    <td style={styles.td}>{money(exchange.paymentReceived)} <span style={{ color: "#64748b" }}>{exchange.paymentMethod || ""}</span></td>
                    <td style={styles.td}>{money(credit?.remaining ?? credit?.amount ?? exchange.customerCredit)}</td>
                  </tr>;
                })}</tbody>
              </table>
            </div>
          </>}
          <h4>Purchase History</h4>
          <div style={styles.tableWrap}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Invoice</th>
                  <th style={styles.th}>Date</th>
                  <th style={styles.th}>Items</th>
                  <th style={styles.th}>Total</th>
                </tr>
              </thead>
              <tbody>
                {customerSales(selectedCustomer).map((sale, index) => (
                  <tr key={sale.id || index}>
                    <td style={styles.td}>{sale.id || "Sale"}</td>
                    <td style={styles.td}>{sale.date || sale.createdAt || "—"}</td>
                    <td style={styles.td}>{(sale.items || []).map((item) => item.name || item.productName || "Item").join(", ") || "—"}</td>
                    <td style={styles.td}>
                      <div>{money(sale.total)}</div>
                      <div style={{ fontSize: 11, color: Number(sale.remaining || 0) > 0 ? "#b91c1c" : "#15803d" }}>
                        Total paid / applied {money(sale.received ?? sale.payment ?? 0)} · Due {money(sale.remaining || 0)}
                      </div>
                      {cloudSalesStatus === "ready" && (
                        <div style={{ fontSize: 11, color: "#64748b" }}>
                          Cash / gateway {money((sale.paymentHistory || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0))} · Store credit {money(sale.storeCreditApplied || 0)}
                          {Number(sale.received || 0) - (sale.paymentHistory || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0) - Number(sale.storeCreditApplied || 0) > 0.01 && <div style={{ color: "#b45309" }}>Earlier received without detailed payment record: {money(Math.max(0, Number(sale.received || 0) - (sale.paymentHistory || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0) - Number(sale.storeCreditApplied || 0)))}. Not added to cash ledger.</div>}
                        </div>
                      )}
                      {canCreatePayment && Number(sale.remaining || 0) > 0 && sale.cloudSaleId && cloudSalesStatus === "ready" && <button style={{ ...styles.button, marginTop: 6, padding: "6px 9px" }} onClick={() => collectCustomerPayment(sale)}>Receive Cloud Payment</button>}
                      {canRedeemStoreCredit && cloudSalesStatus === "ready" && cloudCreditsStatus === "ready" && Number(sale.remaining || 0) > 0 && customerCredits.filter(credit => String(credit.customerId ?? "") === String(selectedCustomer.id) && !["closed", "void"].includes(credit.status) && Number(credit.remaining ?? credit.amount) > 0).map(credit => (
                        <button key={credit.id} style={{ ...styles.button, marginTop: 6, marginLeft: 6, padding: "6px 9px", background: "#0f766e" }} onClick={() => applyCreditToInvoice(sale, credit)}>Apply Cloud Credit ({money(Math.min(Number(credit.remaining ?? credit.amount), Number(sale.remaining || 0)))})</button>
                      ))}
                      {(sale.paymentHistory || []).map(payment => <div key={payment.id} style={{ fontSize: 11, color: "#64748b" }}>{money(payment.amount)} · {payment.method || "Payment"} · {payment.date ? new Date(payment.date).toLocaleString() : ""}</div>)}
                      {(sale.storeCreditHistory || []).map(transaction => <div key={transaction.id} style={{ fontSize: 11, color: "#0f766e" }}>Store credit applied {money(transaction.amount)} · Balance {money(transaction.balanceAfter)} · {transaction.date ? new Date(transaction.date).toLocaleString() : ""}</div>)}
                    </td>
                  </tr>
                ))}
                {customerSales(selectedCustomer).length === 0 && (
                  <tr><td style={styles.td} colSpan="4">No matching sales found yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {cloudSalesStatus === "loading" && <p style={{ color: "#64748b", fontSize: 12 }}>Cloud invoice balances loading...</p>}
          {cloudSalesStatus === "error" && <p role="status" style={{ color: "#b91c1c", fontSize: 12 }}>Cloud invoice history unavailable. Payment collection is disabled until connection returns.</p>}
          {cloudSalesStatus === "ready" && cloudCreditsStatus === "ready" && <p style={{ color: "#64748b", fontSize: 12 }}>Invoice balances, payment history, store-credit balances and credit transactions are read from Supabase. Store-credit redemption updates invoice due and credit balance atomically.</p>}
          {customerCredits.some(credit => String(credit.customerId) === String(selectedCustomer.id)) && <>
            <h4>Store Credit Transaction History</h4>
            <div style={styles.tableWrap}><table style={styles.table}>
              <thead><tr><th style={styles.th}>Reference</th><th style={styles.th}>Type</th><th style={styles.th}>Amount</th><th style={styles.th}>Balance After</th><th style={styles.th}>Date</th></tr></thead>
              <tbody>{customerCredits.filter(credit => String(credit.customerId) === String(selectedCustomer.id)).flatMap(credit => (credit.history || []).map(tx => ({ ...tx, reference: credit.reference }))).map(tx => <tr key={tx.id}>
                <td style={styles.td}>{tx.reference}</td><td style={styles.td}>{tx.type}</td><td style={styles.td}>{money(tx.amount)}</td><td style={styles.td}>{money(tx.balanceAfter)}</td><td style={styles.td}>{tx.date ? new Date(tx.date).toLocaleString() : "—"}</td>
              </tr>)}</tbody>
            </table></div>
          </>}
          <p style={{ color: "#64748b", fontSize: 12 }}>
            New POS sales are linked by customer ID where available. Older sales may be matched by phone number or customer name, so review matched records if customer names are shared.
          </p>
          </> : <p role="status" style={{ color: "#64748b", fontSize: 12 }}>Customer financial details are restricted. Ask your business administrator for View Customer Financials access.</p>}
        </div>
      )}
    </div>
  );
}
