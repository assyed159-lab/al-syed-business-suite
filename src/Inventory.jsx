
import React, { useState } from "react";
import { getData, saveData } from "./storage.js";

const defaultCategories = [
  "Cosmetics", "Jewelry", "Skincare", "Makeup",
  "Hair Care", "Perfumes", "Watches", "Accessories"
];

const colors = {
  primary: "#6d28d9",
  dark: "#25213b",
  green: "#15803d",
  red: "#dc2626",
  light: "#f5f3ff",
  border: "#e5e7eb"
};

const buttonStyle = (background) => ({
  background,
  color: "white",
  border: "none",
  borderRadius: 8,
  padding: "10px 16px",
  fontWeight: 600,
  cursor: "pointer"
});

const inputStyle = {
  width: "100%",
  boxSizing: "border-box",
  padding: 12,
  border: `1px solid ${colors.border}`,
  borderRadius: 8,
  background: "white",
  fontSize: 14,
  marginTop: 6
};

export default function Inventory() {
  const [products, setProducts] = useState(
    () => getData("products", [])
  );

  const [categories, setCategories] = useState(
    () => getData("categories", null) || defaultCategories
  );

  const [search, setSearch] = useState("");
  const [newCategory, setNewCategory] = useState("");

  const [form, setForm] = useState({
    name: "",
    code: "",
    category: "",
    purchase: "",
    sale: "",
    quantity: ""
  });

  function update(field, value) {
    setForm(old => ({ ...old, [field]: value }));
  }

  function addCategory(e) {
    e.preventDefault();
    const name = newCategory.trim();
    if (!name) return;

    if (categories.some(c => c.toLowerCase() === name.toLowerCase())) {
      alert("Category already exists!");
      return;
    }

    const updated = [...categories, name];
    setCategories(updated);
    saveData("categories", updated);
    setNewCategory("");
    alert("Category added successfully!");
  }

  function editCategory(oldName) {
    const name = prompt("Enter new category name:", oldName);
    if (!name || !name.trim()) return;

    const cleanName = name.trim();

    if (categories.some(c =>
      c !== oldName && c.toLowerCase() === cleanName.toLowerCase()
    )) {
      alert("Category already exists!");
      return;
    }

    const updatedCategories = categories.map(c =>
      c === oldName ? cleanName : c
    );

    const updatedProducts = products.map(p =>
      p.category === oldName ? { ...p, category: cleanName } : p
    );

    setCategories(updatedCategories);
    setProducts(updatedProducts);
    saveData("categories", updatedCategories);
    saveData("products", updatedProducts);
  }

  function deleteCategory(name) {
    if (products.some(p => p.category === name)) {
      alert("Move products to another category before deleting this category.");
      return;
    }

    if (!window.confirm(`Delete ${name}?`)) return;

    const updated = categories.filter(c => c !== name);
    setCategories(updated);
    saveData("categories", updated);
  }

  function addProduct(e) {
    e.preventDefault();

    if (!form.category) {
      alert("Please select a category!");
      return;
    }

    if (products.some(p =>
      String(p.code).toLowerCase() === form.code.trim().toLowerCase()
    )) {
      alert("Product code already exists!");
      return;
    }

    const updated = [
      ...products,
      {
        ...form,
        id: crypto.randomUUID(),
        name: form.name.trim(),
        code: form.code.trim(),
        purchase: Number(form.purchase),
        sale: Number(form.sale),
        quantity: Number(form.quantity)
      }
    ];

    setProducts(updated);
    saveData("products", updated);

    setForm({
      name: "",
      code: "",
      category: "",
      purchase: "",
      sale: "",
      quantity: ""
    });

    alert("Product added successfully!");
  }

  function deleteProduct(id) {
    if (!window.confirm("Delete this product?")) return;

    const updated = products.filter(p => p.id !== id);
    setProducts(updated);
    saveData("products", updated);
  }

  const filtered = products.filter(p =>
    `${p.name} ${p.code} ${p.category}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const cardStyle = {
    background: "white",
    border: `1px solid ${colors.border}`,
    borderRadius: 12,
    padding: 18,
    marginBottom: 20
  };

  return (
    <div style={{
      padding: 20,
      color: colors.dark,
      background: "#f8fafc",
      minHeight: "100%"
    }}>
      <h2 style={{ marginBottom: 5 }}>Inventory Management</h2>
      <p style={{ color: "#64748b", marginTop: 0 }}>
        Manage products, categories and stock records.
      </p>

      <section style={cardStyle}>
        <h3>Manage Categories ({categories.length})</h3>

        <form onSubmit={addCategory} style={{
          display: "flex",
          gap: 10,
          flexWrap: "wrap"
        }}>
          <input
            value={newCategory}
            onChange={e => setNewCategory(e.target.value)}
            placeholder="Enter new category name"
            required
            style={{ ...inputStyle, flex: 1, minWidth: 180 }}
          />
          <button type="submit" style={buttonStyle(colors.primary)}>
            + Add Category
          </button>
        </form>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 12,
          marginTop: 18
        }}>
          {categories.map(category => (
            <div key={category} style={{
              border: `1px solid ${colors.border}`,
              borderRadius: 10,
              padding: 13,
              background: colors.light
            }}>
              <strong style={{ display: "block", marginBottom: 12 }}>
                {category}
              </strong>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => editCategory(category)}
                  style={buttonStyle(colors.primary)}
                >
                  ✎ Edit
                </button>
                <button
                  type="button"
                  onClick={() => deleteCategory(category)}
                  style={buttonStyle(colors.red)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section style={cardStyle}>
        <h3>Add New Product</h3>

        <form onSubmit={addProduct}>
          <div style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 14
          }}>
            <label>
              Product Name
              <input
                required
                placeholder="Enter product name"
                value={form.name}
                onChange={e => update("name", e.target.value)}
                style={inputStyle}
              />
            </label>

            <label>
              Product Code / Barcode
              <input
                required
                placeholder="Enter product code"
                value={form.code}
                onChange={e => update("code", e.target.value)}
                style={inputStyle}
              />
            </label>

            <label>
              Category
              <select
                required
                value={form.category}
                onChange={e => update("category", e.target.value)}
                style={inputStyle}
              >
                <option value="">Select Category</option>
                {categories.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>

            <label>
              Purchase Price (Rs.)
              <input
                required type="number" min="0" step="0.01"
                value={form.purchase}
                onChange={e => update("purchase", e.target.value)}
                placeholder="0"
                style={inputStyle}
              />
            </label>

            <label>
              Sale Price (Rs.)
              <input
                required type="number" min="0" step="0.01"
                value={form.sale}
                onChange={e => update("sale", e.target.value)}
                placeholder="0"
                style={inputStyle}
              />
            </label>

            <label>
              Opening Stock
              <input
                required type="number" min="0" step="1"
                value={form.quantity}
                onChange={e => update("quantity", e.target.value)}
                placeholder="0"
                style={inputStyle}
              />
            </label>
          </div>

          <button
            type="submit"
            style={{ ...buttonStyle(colors.green), marginTop: 20 }}
          >
            + Save Product
          </button>
        </form>
      </section>

      <section style={cardStyle}>
        <h3>Product Stock ({products.length})</h3>

        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search product, code or category..."
          style={{ ...inputStyle, marginBottom: 16 }}
        />

        <div style={{ overflowX: "auto" }}>
          <table style={{
            width: "100%",
            borderCollapse: "collapse",
            background: "white",
            minWidth: 650
          }}>
            <thead>
              <tr style={{ background: colors.light }}>
                {["Product", "Code", "Category", "Purchase", "Sale", "Stock", "Action"].map(h => (
                  <th key={h} style={{
                    padding: 12,
                    textAlign: "left",
                    borderBottom: `1px solid ${colors.border}`
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map(p => (
                <tr key={p.id}>
                  <td style={cellStyle}>{p.name}</td>
                  <td style={cellStyle}>{p.code}</td>
                  <td style={cellStyle}>{p.category}</td>
                  <td style={cellStyle}>Rs. {p.purchase}</td>
                  <td style={cellStyle}>Rs. {p.sale}</td>
                  <td style={cellStyle}>{p.quantity}</td>
                  <td style={cellStyle}>
                    <button
                      type="button"
                      onClick={() => deleteProduct(p.id)}
                      style={buttonStyle(colors.red)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan="7" style={{
                    padding: 20,
                    textAlign: "center",
                    color: "#64748b"
                  }}>
                    No products found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

const cellStyle = {
  padding: 12,
  borderBottom: "1px solid #e5e7eb",
  textAlign: "left"
};
