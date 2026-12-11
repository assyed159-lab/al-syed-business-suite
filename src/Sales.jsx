
import React, { useState } from "react";
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Receipt,
  Search,
  RefreshCw,
  UserRound
} from "lucide-react";
import { getData, saveData } from "./storage.js";

export default function Sales() {
  const [customer, setCustomer] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");

  const [customers, setCustomers] = useState(
    () => getData("customers", [])
  );

  const [search, setSearch] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [discount, setDiscount] = useState(0);
  const [received, setReceived] = useState(0);
  const [items, setItems] = useState([]);

  const [products, setProducts] = useState(
    () => getData("products", [])
  );

  function refreshProducts() {
    setProducts(getData("products", []));
    alert("Inventory stock refreshed.");
  }

  function refreshCustomers() {
    const latestCustomers = getData("customers", []);
    setCustomers(latestCustomers);
    alert(
      latestCustomers.length +
      " registered customers loaded."
    );
  }

  function getCustomerId(c) {
    return String(c.id ?? c._id ?? "");
  }

  const selectedCustomer = customers.find(
    c => getCustomerId(c) === selectedCustomerId
  );

  function handleCustomerChange(value) {
    setSelectedCustomerId(value);

    if (!value) {
      setCustomer("");
      setCustomerPhone("");
      return;
    }

    const found = customers.find(
      c => getCustomerId(c) === value
    );

    if (found) {
      setCustomer(found.name || "");
      setCustomerPhone(found.phone || "");
    }
  }

  const filtered = products.filter(p =>
    `${p.name || ""} ${p.code || ""} ${p.category || ""}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const subtotal = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  const discountAmount = Number(discount || 0);
  const receivedAmount = Number(received || 0);

  const total = Math.max(0, subtotal - discountAmount);
  const remaining = Math.max(0, total - receivedAmount);
  const change = Math.max(0, receivedAmount - total);

  function quantityInCart(code) {
    return items
      .filter(item => item.code === code)
      .reduce((sum, item) => sum + item.quantity, 0);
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

  function changeCartQuantity(id, amount) {
    const item = items.find(i => i.id === id);
    if (!item) return;

    const nextQuantity = item.quantity + amount;
    if (nextQuantity < 1) return;

    const latestProducts = getData("products", []);
    const product = latestProducts.find(p => p.code === item.code);

    if (!product) {
      alert("Product Inventory mein nahi mila.");
      return;
    }

    const otherCartQuantity = items
      .filter(i => i.code === item.code && i.id !== id)
      .reduce((sum, i) => sum + i.quantity, 0);

    if (
      nextQuantity + otherCartQuantity >
      Number(product.quantity || 0)
    ) {
      alert(
        `Available stock sirf ${Math.max(
          0,
          Number(product.quantity || 0) - otherCartQuantity
        )} hai.`
      );
      return;
    }

    setItems(old =>
      old.map(i =>
        i.id === id ? { ...i, quantity: nextQuantity } : i
      )
    );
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
      !Number.isFinite(discountAmount) ||
      discountAmount < 0 ||
      discountAmount > subtotal
    ) {
      alert("Discount valid enter karein.");
      return;
    }

    if (
      !Number.isFinite(receivedAmount) ||
      receivedAmount < 0
    ) {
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
        setProducts(latestProducts);
        return;
      }
    }

    const saleItems = items.map(item => {
      const gross = item.price * item.quantity;
      const itemDiscount =
        subtotal > 0
          ? discountAmount * (gross / subtotal)
          : 0;

      const netSale = gross - itemDiscount;
      const cost = item.purchasePrice * item.quantity;

      return {
        name: item.name,
        code: item.code,
        price: item.price,
        purchasePrice: item.purchasePrice,
        quantity: item.quantity,
        discount: Number(itemDiscount.toFixed(2)),
        total: Number(netSale.toFixed(2)),
        cost: Number(cost.toFixed(2)),
        profit: Number((netSale - cost).toFixed(2))
      };
    });

    const totalProfit = Number(
      saleItems.reduce((sum, item) => sum + item.profit, 0).toFixed(2)
    );

    const now = new Date();

    const sale = {
      id: "INV-" + Date.now(),

      customer: selectedCustomer
        ? selectedCustomer.name || ""
        : customer.trim(),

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
      discount: discountAmount,
      total,
      cost: Number(
        saleItems.reduce((sum, item) => sum + item.cost, 0).toFixed(2)
      ),
      profit: totalProfit,
      received: receivedAmount,
      remaining,
      change,
      date: now.toLocaleString(),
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

    window.dispatchEvent(new Event("salesUpdated"));

    setProducts(updatedProducts);

    alert(
      "Sale successfully saved!\n" +
      "Invoice: " + sale.id +
      "\nTotal: Rs. " + total.toLocaleString() +
      "\nProfit: Rs. " + totalProfit.toLocaleString() +
      "\nRemaining: Rs. " + remaining.toLocaleString() +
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

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap"
        }}
      >
        <h3>
          <UserRound size={18} /> Customer Details
        </h3>

        <button type="button" onClick={refreshCustomers}>
          <RefreshCw size={16} /> Refresh Customers
        </button>
      </div>

      <label>Select Registered Customer</label>

      <select
        value={selectedCustomerId}
        onChange={e => handleCustomerChange(e.target.value)}
        style={{ width: "100%", marginBottom: 12 }}
      >
        <option value="">Walk-in / New Customer</option>

        {customers.map(c => (
          <option
            key={getCustomerId(c)}
            value={getCustomerId(c)}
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
            placeholder="Phone number or leave blank"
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
          <p>Membership: {selectedCustomer.membership || "Basic"}</p>
          <p>Address: {selectedCustomer.address || "Not provided"}</p>
        </div>
      )}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap"
        }}
      >
        <h3>Inventory Product List</h3>

        <button type="button" onClick={refreshProducts}>
          <RefreshCw size={16} /> Refresh Stock
        </button>
      </div>

      <div style={{ position: "relative", marginBottom: 15 }}>
        <Search
          size={18}
          style={{
            position: "absolute",
            left: 12,
            top: 13
          }}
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
          <div
            key={item.id}
            className="sale-item"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap"
            }}
          >
            <span>
              <strong>{item.name}</strong>
              <br />
              Code: {item.code}
              <br />
              Rs. {item.price.toLocaleString()} each
            </span>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8
              }}
            >
              <button
                type="button"
                onClick={() => changeCartQuantity(item.id, -1)}
                disabled={item.quantity <= 1}
              >
                <Minus size={15} />
              </button>

              <strong>{item.quantity}</strong>

              <button
                type="button"
                onClick={() => changeCartQuantity(item.id, 1)}
              >
                <Plus size={15} />
              </button>

              <strong>
                Rs. {(item.price * item.quantity).toLocaleString()}
              </strong>

              <button
                type="button"
                onClick={() => removeItem(item.id)}
                title="Remove item"
              >
                <Trash2 size={16} />
              </button>
            </div>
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
