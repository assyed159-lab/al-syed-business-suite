import { validateLegacyRecoveryArchive } from "./backupUtils.js";

const SECTION_TYPES = new Map([
  ["alsyed_suite_products", "products"],
  ["alsyed_suite_customers", "customers"],
  ["alsyed_suite_sales", "sales"]
]);

const MEMBERSHIPS = new Set(["basic", "silver", "gold", "platinum"]);

function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function numberValue(value) {
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizePhoneForComparison(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return "92" + digits.slice(1);
  if (digits.length === 10 && digits.startsWith("3")) return "92" + digits;
  return digits;
}

function addIssue(section, severity, code, message, recordIndex = null) {
  section.issues.push({ severity, code, message, recordIndex });
}

function readSection(parsed, key, kind) {
  const raw = parsed.data[key];
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return {
      key,
      kind,
      status: "invalid-json",
      recordCount: null,
      issues: [{ severity: "blocking", code: "invalid_json", message: "Section ka JSON read nahi ho saka.", recordIndex: null }]
    };
  }

  const section = {
    key,
    kind,
    status: "review",
    recordCount: Array.isArray(value) ? value.length : null,
    issues: []
  };

  if (!Array.isArray(value)) {
    addIssue(section, "blocking", "expected_array", "Is section mein records ki array honi chahiye.");
    section.status = "invalid-shape";
    return section;
  }

  section.records = value;
  return section;
}

function analyzeProducts(section) {
  const codes = new Map();
  const ids = new Map();

  section.records.forEach((product, index) => {
    if (!isRecord(product)) {
      addIssue(section, "blocking", "invalid_product", "Product record object nahi hai.", index + 1);
      return;
    }

    if (!hasText(product.name)) {
      addIssue(section, "blocking", "product_name_missing", "Product name missing hai.", index + 1);
    }
    if (!hasText(product.code)) {
      addIssue(section, "blocking", "product_code_missing", "Product code missing hai; sale items se safe matching mumkin nahi.", index + 1);
    } else {
      const code = product.code.trim().toLowerCase();
      codes.set(code, [...(codes.get(code) || []), index + 1]);
    }
    if (!hasText(product.category)) {
      addIssue(section, "review", "product_category_missing", "Product category missing hai; owner review zaroori hai.", index + 1);
    }

    for (const field of ["purchase", "sale", "quantity"]) {
      const value = numberValue(product[field]);
      if (value === null || value < 0) {
        addIssue(section, "blocking", `invalid_product_${field}`, `Product ${field} value valid non-negative number nahi hai.`, index + 1);
      } else if (field === "quantity" && !Number.isInteger(value)) {
        addIssue(section, "blocking", "fractional_stock_quantity", "Legacy stock quantity whole number nahi hai.", index + 1);
      }
    }

    if (hasText(product.id)) {
      const id = product.id.trim();
      ids.set(id, [...(ids.get(id) || []), index + 1]);
    } else {
      addIssue(section, "review", "product_id_missing", "Legacy product ID missing hai; source mapping manually review hogi.", index + 1);
    }
  });

  for (const [code, indexes] of codes) {
    if (indexes.length > 1) {
      addIssue(section, "blocking", "duplicate_product_code", `Product code "${code}" multiple records mein hai; cloud matching ambiguous hai (records ${indexes.join(", ")}).`);
    }
  }
  for (const [id, indexes] of ids) {
    if (indexes.length > 1) {
      addIssue(section, "blocking", "duplicate_product_id", `Legacy product ID "${id}" duplicate hai (records ${indexes.join(", ")}).`);
    }
  }

  section.productCodes = codes;
  section.productIds = ids;
  return section;
}

function analyzeCustomers(section) {
  const ids = new Map();
  const phones = new Map();
  section.records.forEach((customer, index) => {
    if (!isRecord(customer)) {
      addIssue(section, "blocking", "invalid_customer", "Customer record object nahi hai.", index + 1);
      return;
    }
    if (!hasText(customer.name)) {
      addIssue(section, "blocking", "customer_name_missing", "Customer name missing hai.", index + 1);
    }

    const id = customer.id ?? customer._id;
    if (hasText(id)) {
      const normalized = String(id).trim();
      ids.set(normalized, [...(ids.get(normalized) || []), index + 1]);
    } else {
      addIssue(section, "review", "customer_id_missing", "Customer ka legacy ID missing hai; sale linkage verify nahi ho sakti.", index + 1);
    }

    if (customer.phone !== undefined && customer.phone !== null && typeof customer.phone !== "string") {
      addIssue(section, "review", "customer_phone_invalid", "Customer phone text format mein nahi hai.", index + 1);
    } else if (hasText(customer.phone)) {
      const phone = normalizePhoneForComparison(customer.phone);
      if (phone) phones.set(phone, [...(phones.get(phone) || []), index + 1]);
    }
    if (hasText(customer.membership) && !MEMBERSHIPS.has(customer.membership.trim().toLowerCase())) {
      addIssue(section, "review", "membership_unmapped", `Membership "${customer.membership}" cloud membership options mein confirm nahi.`, index + 1);
    }
  });

  for (const [id, indexes] of ids) {
    if (indexes.length > 1) {
      addIssue(section, "blocking", "duplicate_customer_id", `Legacy customer ID "${id}" duplicate hai (records ${indexes.join(", ")}).`);
    }
  }
  for (const [phone, indexes] of phones) {
    if (indexes.length > 1) {
      addIssue(section, "blocking", "duplicate_customer_phone", `Customer phone "${phone}" multiple records mein hai (records ${indexes.join(", ")}); cloud customer matching conflict ho sakti hai.`);
    }
  }
  section.customerIds = ids;
  section.customerPhones = phones;
  return section;
}

function analyzeSales(section, products, customers) {
  const invoiceIds = new Map();
  const productCodes = products?.productCodes || new Map();
  const customerIds = customers?.customerIds || new Map();

  section.records.forEach((sale, index) => {
    if (!isRecord(sale)) {
      addIssue(section, "blocking", "invalid_sale", "Sale record object nahi hai.", index + 1);
      return;
    }

    const invoiceId = sale.id;
    if (!hasText(invoiceId)) {
      addIssue(section, "blocking", "sale_invoice_missing", "Sale ka invoice/source ID missing hai.", index + 1);
    } else {
      const normalized = invoiceId.trim();
      invoiceIds.set(normalized, [...(invoiceIds.get(normalized) || []), index + 1]);
    }

    const date = sale.date ?? sale.createdAt;
    if (!hasText(date) || Number.isNaN(Date.parse(date))) {
      addIssue(section, "review", "sale_date_invalid", "Sale date missing ya invalid hai.", index + 1);
    }

    for (const field of ["subtotal", "discount", "total", "cost", "profit", "received", "remaining", "change"]) {
      if (sale[field] !== undefined) {
        const amount = numberValue(sale[field]);
        if (amount === null || (field !== "profit" && amount < 0)) {
          addIssue(section, "blocking", `invalid_sale_${field}`, `Sale ${field} amount valid non-negative number nahi hai.`, index + 1);
        }
      }
    }

    if (!Array.isArray(sale.items) || sale.items.length === 0) {
      addIssue(section, "blocking", "sale_items_missing", "Sale mein items ki non-empty array nahi hai.", index + 1);
    } else {
      sale.items.forEach((item, itemIndex) => {
        const row = itemIndex + 1;
        if (!isRecord(item)) {
          addIssue(section, "blocking", "invalid_sale_item", "Sale item object nahi hai.", index + 1);
          return;
        }
        if (!hasText(item.name)) {
          addIssue(section, "blocking", "sale_item_name_missing", `Sale item ${row} ka product name missing hai.`, index + 1);
        }
        if (!hasText(item.code)) {
          addIssue(section, "blocking", "sale_item_code_missing", `Sale item ${row} ka product code missing hai.`, index + 1);
        } else {
          const matches = productCodes.get(item.code.trim().toLowerCase()) || [];
          if (matches.length !== 1) {
            addIssue(section, "blocking", "sale_product_unmatched", `Sale item ${row} ka product code "${item.code}" legacy product list mein unique match nahi karta.`, index + 1);
          }
        }
        const quantity = numberValue(item.quantity);
        if (quantity === null || quantity <= 0 || !Number.isInteger(quantity)) {
          addIssue(section, "blocking", "sale_item_quantity_invalid", `Sale item ${row} ki quantity positive whole number nahi hai.`, index + 1);
        }
        for (const field of ["price", "purchasePrice", "discount", "total", "cost", "profit"]) {
          if (item[field] !== undefined) {
            const amount = numberValue(item[field]);
            if (amount === null || (field !== "profit" && amount < 0)) {
              addIssue(section, "blocking", `sale_item_${field}_invalid`, `Sale item ${row} ka ${field} amount invalid hai.`, index + 1);
            }
          }
        }
      });
    }

    if (hasText(sale.customerId) && customerIds.size > 0 && !customerIds.has(String(sale.customerId).trim())) {
      addIssue(section, "review", "sale_customer_unmatched", "Sale ka customer ID legacy customer section mein match nahi hua.", index + 1);
    }
  });

  for (const [id, indexes] of invoiceIds) {
    if (indexes.length > 1) {
      addIssue(section, "blocking", "duplicate_sale_id", `Legacy invoice/source ID "${id}" duplicate hai (records ${indexes.join(", ")}).`);
    }
  }
  return section;
}

/**
 * Produces a local-only data-quality report for an unassigned legacy archive.
 * It never assigns ownership, writes storage, calls Supabase, or imports rows.
 */
export function analyzeLegacyRecoveryArchive(parsed) {
  validateLegacyRecoveryArchive(parsed);

  const sections = Object.keys(parsed.data).map(key => {
    const kind = SECTION_TYPES.get(key);
    if (!kind) {
      let recordCount = null;
      try {
        const value = JSON.parse(parsed.data[key]);
        recordCount = Array.isArray(value) ? value.length : value && typeof value === "object" ? 1 : 0;
      } catch {
        // The base archive validator already reports invalid JSON separately.
      }
      return {
        key,
        kind: "unmapped",
        status: "unmapped",
        recordCount,
        issues: [{
          severity: "review",
          code: "unmapped_section",
          message: "Is legacy section ka source aur cloud mapping abhi verify nahi; import ke liye supported nahi."
        }]
      };
    }
    return readSection(parsed, key, kind);
  });

  const byKind = Object.fromEntries(sections.filter(section => section.kind !== "unmapped").map(section => [section.kind, section]));
  if (byKind.products?.records) analyzeProducts(byKind.products);
  if (byKind.customers?.records) analyzeCustomers(byKind.customers);
  if (byKind.sales?.records) analyzeSales(byKind.sales, byKind.products, byKind.customers);

  for (const section of sections) delete section.records;
  const issues = sections.flatMap(section => section.issues.map(issue => ({ section: section.key, ...issue })));
  const blockingIssues = issues.filter(issue => issue.severity === "blocking").length;
  const reviewWarnings = issues.filter(issue => issue.severity === "review").length;
  const unmappedSections = sections.filter(section => section.kind === "unmapped").length;
  const invalidSections = sections.filter(section => section.status === "invalid-json" || section.status === "invalid-shape").length;

  return {
    sectionCount: sections.length,
    supportedSections: sections.filter(section => section.kind !== "unmapped").length,
    unmappedSections,
    invalidSections,
    blockingIssues,
    reviewWarnings,
    totalIssues: issues.length,
    sections,
    issues: issues.slice(0, 100),
    canProceedToOwnerReview: blockingIssues === 0 && invalidSections === 0 && unmappedSections === 0
  };
}
