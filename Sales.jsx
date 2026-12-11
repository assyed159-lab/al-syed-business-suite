
import React, { useState } from "react";
import {
  ShoppingCart,
  Plus,
  Trash2,
  Receipt,
  Search,
  UserRound
} from "lucide-react";
import { getData, saveData } from "./storage.js";

export default function Sales() {
  const [customer, setCustomer] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");

  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [received, setReceived] = useState(0);
  const [items, setItems] = useState([]);

  const [products, setProducts] = useState(
    () => getData("products", [])
  );

  const [customers] = useState(
    () => getData("customers", [])
  );

  function getCustomerId(c, index) {
    return String(c.id ?? c._id ?? `customer-${index}`);
  }

  const selectedCustomer = customers.find(
    (c, index) =>
      getCustomerId(c, index) === selectedCustomerId
  );

  const filtered = products.filter(p =>
    `${p.name || ""} ${p.code || ""} ${p.category || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  const total = Math.max(0, subtotal - Number(discount || 0));

  const remaining = Math.max(
    0,
    total - Number(received || 0)
  );

  const change = Math.max(
    0,
    Number(received || 0) - total
  );

  function quantityInCart(code) {
    return items
      .filter(item => item.code === code)
      .reduce((sum, item) => sum + item.quantity, 0);
  }

  function handleCustomerChange(value) {
    setSelectedCustomerId(value);

    if (!value) {
      setCustomer("");
      setCustomerPhone("");
      return;
    }

    const found = customers.find(
      (c, index) => getCustomerId(c, index) === value
    );

    if (found) {
      setCustomer(found.name || "");
      setCustomerPhone(found.phone || "");
    }
  }

  function addItem(product) {
    const qty = Number(quantity);
    const available = Number(product.quantity || 0);
    const alreadyAdded = quantityInCart(product.code);

    if (!Number.isInteger(qty) || qty < 1) {
      alert("Valid quantity enter karein.");
      return;
    }

    if (qty + alreadyAdded > available) {
      alert(
        `Available stock sirf ${Math.max(0, available - alreadyAdded)} hai.`
      );
      return;
    }

    setItems(old => [
      ...old,
      {
        id: Date.now() + Math.random(),
        name: product.name,
        code: product.code,
        price: Number(product.sale || 0),
        purchasePrice: Number(product.purchase || 0),
        quantity: qty
      }
    ]);

    setQuantity(1);
  }

  function removeItem(id) {
    setItems(old => old.filter(item => item.id !== id));
  }

  function saveSale() {
    if (!items.length) {
      alert("Pehle Inventory se product select karein.");
      return;
    }

    if (
      Number(discount || 0) < 0 ||
      Number(discount || 0) > subtotal
    ) {
      alert("Valid discount enter karein.");
      return;
    }

    if (Number(received || 0) < 0) {
      alert("Payment amount valid enter karein.");
      return;
    }

    const latestProducts = getData("products", []);

    for (const item of items) {
      const product = latestProducts.find(
        p => p.code === item.code
      );

      if (!product) {
        alert(`${item.name} Inventory mein nahi mila.`);
        return;
      }

      if (Number(product.quantity || 0) < item.quantity) {
        alert(
          `${item.name} ka stock ab sirf ${product.quantity} hai. Sale save nahi hui.`
        );
        return;
      }
    }

    const discountValue = Number(discount || 0);

    const saleItems = items.map(item => {
      const itemSubtotal = item.price * item.quantity;

      const itemDiscount = subtotal > 0
        ? discountValue * (itemSubtotal / subtotal)
        : 0;

      const itemTotal = itemSubtotal - itemDiscount;
      const cost = item.purchasePrice * item.quantity;

      return {
        name: item.name,
        code: item.code,
        price: item.price,
        purchasePrice: item.purchasePrice,
        quantity: item.quantity,
        discount: itemDiscount,
        total: itemTotal,
        cost,
        profit: itemTotal - cost
      };
    });

    const totalCost = saleItems.reduce(
      (sum, item) => sum + item.cost,
      0
    );

    const totalProfit = saleItems.reduce(
      (sum, item) => sum + item.profit,
      0
    );

    const now = new Date();

    const sale = {
      id: "INV-" + Date.now(),

      // Existing field: old reports and invoices remain compatible.
      customer: selectedCustomer
        ? selectedCustomer.name || ""
        : customer.trim(),

      // Customer profile connection.
      customerId: selectedCustomer
        ? selectedCustomer.id ?? selectedCustomer._id ?? null
        : null,

      customerPhone: selectedCustomer
        ? selectedCustomer.phone || ""
        : customerPhone.trim(),

      customerAddress: selectedCustomer
        ? selectedCustomer.address || ""
        : "",

      customerMembership: selectedCustomer
        ? selectedCustomer.membership || "Basic"
        : "",

      items: saleItems,
      subtotal,
      discount: discountValue,
      total,
      cost: totalCost,
      profit: totalProfit,
      received: Number(received || 0),
      remaining,
      change,
      date: now.toISOString(),
      createdAt: now.toISOString()
    };

    const updatedProducts = latestProducts.map(product => {
      const sold = items
        .filter(item => item.code === product.code)
        .reduce((sum, item) => sum + item.quantity, 0);

      if (!sold) return product;

      return {
        ...product,
        quantity: Number(product.quantity || 0) - sold
      };
    });

    const oldSales = getData("sales", []);

    saveData("products", updatedProducts);
    saveData("sales", [...oldSales, sale]);

    setProducts(updatedProducts);

    window.dispatchEvent(new Event("salesUpdated"));

    alert(
      "Sale successfully saved!\n" +
      "Invoice: " + sale.id +
      "\nSale Profit: Rs. " + totalProfit.toLocaleString() +
      "\nInventory stock updated."
    );

    setCustomer("");
    setCustomerPhone("");
    setSelectedCustomerId("");
    setItems([]);
    setDiscount(0);
    setReceived(0);
    setSearch("");
    setQuantity(1);
  }

  return (
    <div className="panel">
      <h2>
        <ShoppingCart size={22} /> New Sale / POS
      </h2>

      <h3>
        <UserRound size={18} /> Customer Details
      </h3>

      <label>Select Registered Customer</label>
      <select
        value={selectedCustomerId}
        onChange={e => handleCustomerChange(e.target.value)}
        style={{ width: "100%", marginBottom: 12 }}
      >
        <option value="">Walk-in / New Customer</option>

        {customers.map((c, index) => (
          <option
            key={getCustomerId(c, index)}
            value={getCustomerId(c, index)}
          >
            {c.name || "Unnamed Customer"}
            {c.phone ? ` - ${c.phone}` : " - No phone"}
          </option>
        ))}
      </select>

      {!selectedCustomer && (
        <>
          <label>Customer Name (Optional)</label>
          <input
            value={customer}
            onChange={e => setCustomer(e.target.value)}
            placeholder="Customer name or leave blank"
          />

          <label>Phone Number (Optional)</label>
          <input
            type="tel"
            value={customerPhone}
            onChange={e => setCustomerPhone(e.target.value)}
            placeholder="Customer phone number"
          />
        </>
      )}

      {selectedCustomer && (
        <div
          style={{
            padding: 12,
            marginBottom: 15,
            borderRadius: 8,
            background: "#f0fdf4",
            border: "1px solid #bbf7d0"
          }}
        >
          <strong>{selectedCustomer.name}</strong>
          <p>Phone: {selectedCustomer.phone || "Not provided"}</p>
          <p>
            Membership: {selectedCustomer.membership || "Basic"}
          </p>
          <p>
            Address: {selectedCustomer.address || "Not provided"}
          </p>
        </div>
      )}

      <h3>Inventory Product List</h3>

      <div style={{ position: "relative", marginBottom: 15 }}>
        <Search
          size={18}
          style={{ position: "absolute", left: 12, top: 13 }}
        />

        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search product name or item code..."
          style={{
            paddingLeft: 38,
            width: "100%",
            boxSizing: "border-box"
          }}
        />
      </div>

      <label>Quantity for next product</label>
      <input
        type="number"
        min="1"
        step="1"
        value={quantity}
        onChange={e => setQuantity(e.target.value)}
      />

      {products.length === 0 ? (
        <p>
          Inventory empty hai. Pehle Inventory mein products add karein.
        </p>
      ) : (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))",
            gap: 12,
            margin: "16px 0"
          }}
        >
          {filtered.map(product => {
            const available =
              Number(product.quantity || 0) -
              quantityInCart(product.code);

            return (
              <button
                type="button"
                key={product.id || product.code}
                disabled={available <= 0}
                onClick={() => addItem(product)}
                style={{
                  display: "block",
                  padding: 16,
                  border: "1px solid #d5dbea",
                  borderRadius: 10,
                  background: available > 0 ? "#fff" : "#eeeeee",
                  color: "#172554",
                  textAlign: "left",
                  cursor: available > 0 ? "pointer" : "not-allowed",
                  opacity: available > 0 ? 1 : 0.6
                }}
              >
                <strong>{product.name}</strong>
                <p>Code: {product.code}</p>
                <p>
                  Price: Rs. {Number(product.sale || 0).toLocaleString()}
                </p>
                <p>Available Stock: {available}</p>
                <strong>
                  {available > 0 ? (
                    <><Plus size={15} /> Add to Sale</>
                  ) : (
                    "Out of Stock"
                  )}
                </strong>
              </button>
            );
          })}
        </div>
      )}

      {products.length > 0 && filtered.length === 0 && (
        <p>No product found.</p>
      )}

      <h3>Sale Items</h3>

      {items.length === 0 ? (
        <p>No products added yet.</p>
      ) : (
        items.map(item => (
          <div key={item.id} className="sale-item">
            <span>{item.name} × {item.quantity}</span>
            <strong>
              Rs. {(item.price * item.quantity).toLocaleString()}
            </strong>
            <button
              type="button"
              onClick={() => removeItem(item.id)}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))
      )}

      <div className="sales-summary">
        <p>Subtotal: Rs. {subtotal.toLocaleString()}</p>

        <label>Discount (Rs.)</label>
        <input
          type="number"
          min="0"
          value={discount}
          onChange={e => setDiscount(e.target.value)}
        />

        <h3>Total: Rs. {total.toLocaleString()}</h3>

        <label>Payment Received (Rs.)</label>
        <input
          type="number"
          min="0"
          value={received}
          onChange={e => setReceived(e.target.value)}
        />

        <p>Remaining: Rs. {remaining.toLocaleString()}</p>
        <p>Change: Rs. {change.toLocaleString()}</p>

        <button type="button" onClick={saveSale}>
          <Receipt size={18} /> Save Sale
        </button>
      </div>
    </div>
  );
}
