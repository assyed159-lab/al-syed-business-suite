
import React, { useState } from "react";
import { ShoppingCart, Plus, Trash2, Receipt } from "lucide-react";

export default function Sales() {
  const [customer, setCustomer] = useState("");
  const [product, setProduct] = useState("");
  const [code, setCode] = useState("");
  const [price, setPrice] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [received, setReceived] = useState(0);
  const [items, setItems] = useState([]);

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity, 0
  );

  const total = Math.max(0, subtotal - Number(discount || 0));
  const remaining = Math.max(0, total - Number(received || 0));
  const change = Math.max(0, Number(received || 0) - total);

  function addItem() {
    if (!product.trim() || Number(price) <= 0 || Number(quantity) <= 0) {
      alert("Product name, valid price aur quantity enter karein.");
      return;
    }

    setItems([...items, {
      id: Date.now(),
      name: product,
      code,
      price: Number(price),
      quantity: Number(quantity)
    }]);

    setProduct("");
    setCode("");
    setPrice("");
    setQuantity(1);
  }

  function removeItem(id) {
    setItems(items.filter(item => item.id !== id));
  }

  function saveSale() {
    if (!items.length) {
      alert("Pehle sale mein product add karein.");
      return;
    }

    if (Number(received || 0) < 0) {
      alert("Payment amount valid enter karein.");
      return;
    }

    const sale = {
      id: Date.now(),
      customer,
      items,
      subtotal,
      discount: Number(discount || 0),
      total,
      received: Number(received || 0),
      remaining,
      date: new Date().toISOString()
    };

    const oldSales = JSON.parse(
      localStorage.getItem("alsyed_suite_sales") || "[]"
    );

    localStorage.setItem(
      "alsyed_suite_sales",
      JSON.stringify([...oldSales, sale])
    );

    alert("Sale browser mein save ho gayi!");
    setCustomer("");
    setItems([]);
    setDiscount(0);
    setReceived(0);
  }

  return (
    <div className="panel">
      <h2><ShoppingCart size={22} /> New Sale / POS</h2>

      <div className="sales-form">
        <label>Customer Name</label>
        <input
          value={customer}
          onChange={e => setCustomer(e.target.value)}
          placeholder="Customer name"
        />

        <h3>Add Product</h3>

        <label>Product Name</label>
        <input value={product} onChange={e => setProduct(e.target.value)}
          placeholder="Product name" />

        <label>Item Code</label>
        <input value={code} onChange={e => setCode(e.target.value)}
          placeholder="Item code" />

        <label>Sale Price (Rs.)</label>
        <input type="number" min="0" value={price}
          onChange={e => setPrice(e.target.value)} />

        <label>Quantity</label>
        <input type="number" min="1" value={quantity}
          onChange={e => setQuantity(e.target.value)} />

        <button onClick={addItem}><Plus size={18} /> Add Product</button>
      </div>

      <h3>Sale Items</h3>

      {items.length === 0 ? (
        <p>No products added yet.</p>
      ) : (
        items.map(item => (
          <div key={item.id} className="sale-item">
            <span>{item.name} × {item.quantity}</span>
            <strong>Rs. {(item.price * item.quantity).toLocaleString()}</strong>
            <button onClick={() => removeItem(item.id)}>
              <Trash2 size={16} />
            </button>
          </div>
        ))
      )}

      <div className="sales-summary">
        <p>Subtotal: Rs. {subtotal.toLocaleString()}</p>

        <label>Discount (Rs.)</label>
        <input type="number" min="0" value={discount}
          onChange={e => setDiscount(e.target.value)} />

        <h3>Total: Rs. {total.toLocaleString()}</h3>

        <label>Payment Received (Rs.)</label>
        <input type="number" min="0" value={received}
          onChange={e => setReceived(e.target.value)} />

        <p>Remaining: Rs. {remaining.toLocaleString()}</p>
        <p>Change: Rs. {change.toLocaleString()}</p>

        <button onClick={saveSale}>
          <Receipt size={18} /> Save Sale
        </button>
      </div>
    </div>
  );
}
