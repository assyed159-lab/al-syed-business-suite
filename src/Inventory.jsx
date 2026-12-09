
import React, { useState } from "react";
import { getData, saveData } from "./storage.js";

const defaultCategories = [
  "Cosmetics",
  "Jewelry",
  "Skincare",
  "Makeup",
  "Hair Care",
  "Perfumes",
  "Watches",
  "Accessories"
];

export default function Inventory() {
  const [products, setProducts] = useState(
    () => getData("products", [])
  );

  const [categories, setCategories] = useState(
    () => {
      const saved = getData("categories", null);
      return saved || defaultCategories;
    }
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
    setForm({ ...form, [field]: value });
  }

  function addCategory(e) {
    e.preventDefault();

    const name = newCategory.trim();

    if (!name) return;

    if (categories.some(
      c => c.toLowerCase() === name.toLowerCase()
    )) {
      alert("This category already exists!");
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

    if (
      categories.some(
        c => c !== oldName &&
        c.toLowerCase() === cleanName.toLowerCase()
      )
    ) {
      alert("This category already exists!");
      return;
    }

    const updatedCategories = categories.map(
      c => c === oldName ? cleanName : c
    );

    const updatedProducts = products.map(p =>
      p.category === oldName
        ? { ...p, category: cleanName }
        : p
    );

    setCategories(updatedCategories);
    setProducts(updatedProducts);

    saveData("categories", updatedCategories);
    saveData("products", updatedProducts);
  }

  function deleteCategory(name) {
    if (products.some(p => p.category === name)) {
      alert("This category has products. Move those products to another category first.");
      return;
    }

    if (!confirm(`Delete category "${name}"?`)) return;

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

    if (products.some(
      p => p.code.toLowerCase() === form.code.trim().toLowerCase()
    )) {
      alert("Product code already exists!");
      return;
    }

    const updated = [
      ...products,
      {
        ...form,
        name: form.name.trim(),
        code: form.code.trim(),
        id: crypto.randomUUID(),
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
    if (!confirm("Delete this product?")) return;

    const updated = products.filter(p => p.id !== id);
    setProducts(updated);
    saveData("products", updated);
  }

  const filtered = products.filter(p =>
    `${p.name} ${p.code} ${p.category}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div style={{ padding: 20 }}>
      <h2>Inventory Management</h2>
      <p>Manage products, categories and stock records.</p>

      <div style={{
        background: "#f5f5f5",
        padding: 16,
        borderRadius: 10,
        marginBottom: 25
      }}>
        <h3>Manage Categories ({categories.length})</h3>

        <form onSubmit={addCategory} style={{
          display: "flex",
          gap: 8,
          flexWrap: "wrap"
        }}>
          <input
            value={newCategory}
            onChange={e => setNewCategory(e.target.value)}
            placeholder="Enter new category name"
            required
            style={{
              padding: 12,
              border: "1px solid #ccc",
              borderRadius: 7,
              flex: 1,
              minWidth: 180
            }}
          />
          <button type="submit">+ Add Category</button>
        </form>

        <div style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          marginTop: 15
        }}>
          {categories.map(category => (
            <div key={category} style={{
              background: "white",
              border: "1px solid #ddd",
              borderRadius: 8,
              padding: 9,
              display: "flex",
              alignItems: "center",
              gap: 8
            }}>
              <strong>{category}</strong>
              <button
                type="button"
                onClick={() => editCategory(category)}
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => deleteCategory(category)}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={addProduct}>
        <h3>Add New Product</h3>

        <input
          required
          placeholder="Product Name"
          value={form.name}
          onChange={e => update("name", e.target.value)}
          style={inputStyle}
        />

        <input
          required
          placeholder="Product Code / Barcode"
          value={form.code}
          onChange={e => update("code", e.target.value)}
          style={inputStyle}
        />

        <select
          required
          value={form.category}
          onChange={e => update("category", e.target.value)}
          style={inputStyle}
        >
          <option value="">Select Category</option>
          {categories.map(category => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>

        <input
          required
          type="number"
          min="0"
          step="0.01"
          placeholder="Purchase Price"
          value={form.purchase}
          onChange={e => update("purchase", e.target.value)}
          style={inputStyle}
        />

        <input
          required
          type="number"
          min="0"
          step="0.01"
          placeholder="Sale Price"
          value={form.sale}
          onChange={e => update("sale", e.target.value)}
          style={inputStyle}
        />

        <input
          required
          type="number"
          min="0"
          step="1"
          placeholder="Opening Stock"
          value={form.quantity}
          onChange={e => update("quantity", e.target.value)}
          style={inputStyle}
        />

        <button type="submit">+ Add Product</button>
      </form>

      <hr style={{ margin: "25px 0" }} />

      <h3>Product Stock ({products.length})</h3>

      <input
        placeholder="Search name, code or category..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        style={{ ...inputStyle, width: "100%" }}
      />

      <div style={{ overflowX: "auto" }}>
        <table width="100%" cellPadding="10">
          <thead>
            <tr>
              <th>Product</th>
              <th>Code</th>
              <th>Category</th>
              <th>Purchase</th>
              <th>Sale</th>
              <th>Stock</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map(p => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td>{p.code}</td>
                <td>{p.category}</td>
                <td>Rs. {p.purchase}</td>
                <td>Rs. {p.sale}</td>
                <td>{p.quantity}</td>
                <td>
                  <button onClick={() => deleteProduct(p.id)}>
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const inputStyle = {
  padding: 12,
  margin: 6,
  border: "1px solid #ddd",
  borderRadius: 7
};
