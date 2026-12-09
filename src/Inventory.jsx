
import React, { useState } from "react";
import { getData, saveData } from "./storage.js";

export default function Inventory() {
  const [products, setProducts] = useState(
    () => getData("products", [])
  );

  const [search, setSearch] = useState("");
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

  function addProduct(e) {
    e.preventDefault();

    if (products.some(p => p.code === form.code)) {
      alert("Product code already exists!");
      return;
    }

    const updated = [
      ...products,
      {
        ...form,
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
      <p>Manage products and stock records</p>

      <form onSubmit={addProduct}>
        <h3>Add New Product</h3>

        {[
          ["name", "Product Name"],
          ["code", "Product Code / Barcode"],
          ["category", "Category"],
          ["purchase", "Purchase Price"],
          ["sale", "Sale Price"],
          ["quantity", "Opening Stock"]
        ].map(([key, label]) => (
          <input
            key={key}
            required
            placeholder={label}
            type={
              ["purchase", "sale", "quantity"].includes(key)
                ? "number" : "text"
            }
            min={
              ["purchase", "sale", "quantity"].includes(key)
                ? "0" : undefined
            }
            step={
              ["purchase", "sale"].includes(key)
                ? "0.01" : "1"
            }
            value={form[key]}
            onChange={e => update(key, e.target.value)}
            style={{
              padding: 12,
              margin: 6,
              border: "1px solid #ddd",
              borderRadius: 7
            }}
          />
        ))}

        <button type="submit">+ Add Product</button>
      </form>

      <hr style={{ margin: "25px 0" }} />

      <h3>Product Stock ({products.length})</h3>

      <input
        placeholder="Search name, code or category..."
        value={search}
        onChange={e => setSearch(e.target.value)}
        style={{ padding: 12, width: "100%", margin: "15px 0" }}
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
