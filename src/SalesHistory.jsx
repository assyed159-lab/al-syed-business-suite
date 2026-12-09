
import React, { useState } from "react";
import {
  Search,
  Receipt,
  Printer,
  Eye,
  ArrowLeft,
  RefreshCw
} from "lucide-react";

export default function SalesHistory() {
  const [sales, setSales] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("alsyed_suite_sales") || "[]"
      ).reverse();
    } catch {
      return [];
    }
  });

  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);

  const money = (value) =>
    "Rs. " + Number(value || 0).toLocaleString("en-PK");

  const buttonStyle = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: "9px",
    padding: "12px 20px",
    borderRadius: "9px",
    fontSize: "14px",
    fontWeight: "700",
    cursor: "pointer",
    transition: "0.2s ease"
  };

  const backButtonStyle = {
    ...buttonStyle,
    background: "#172554",
    color: "#ffffff",
    border: "1px solid #b58b35",
    marginBottom: "20px"
  };

  const printButtonStyle = {
    ...buttonStyle,
    background: "#b58b35",
    color: "#172033",
    border: "none",
    marginTop: "18px"
  };

  const refreshButtonStyle = {
    ...buttonStyle,
    background: "#172554",
    color: "#ffffff",
    border: "1px solid #b58b35"
  };

  const filtered = sales.filter((sale) =>
    String(sale.customer || "")
      .toLowerCase()
      .includes(search.toLowerCase()) ||
    String(sale.id || "")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  function refreshSales() {
    try {
      setSales(
        JSON.parse(
          localStorage.getItem("alsyed_suite_sales") || "[]"
        ).reverse()
      );
    } catch {
      setSales([]);
    }
  }

  function printInvoice(sale) {
    const w = window.open("", "_blank");

    if (!w) {
      alert("Please allow pop-ups to print invoice.");
      return;
    }

    const safe = (value) =>
      String(value ?? "").replace(/[&<>"']/g, (char) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      })[char]);

    const items = (sale.items || []).map((item) => `
      <tr>
        <td>${safe(item.name)}</td>
        <td>${safe(item.code || "-")}</td>
        <td>${Number(item.quantity || 0)}</td>
        <td>${money(item.price)}</td>
        <td>${money(
          Number(item.price || 0) *
          Number(item.quantity || 0)
        )}</td>
      </tr>
    `).join("");

    w.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Invoice ${safe(sale.id)}</title>
        <style>
          body {
            font-family: Arial, sans-serif;
            padding: 35px;
            color: #172033;
          }
          .header {
            border-bottom: 3px solid #b58b35;
            padding-bottom: 15px;
          }
          h1 {
            color: #172554;
            margin-bottom: 5px;
          }
          .details {
            margin: 25px 0;
            display: flex;
            justify-content: space-between;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin: 25px 0;
          }
          th, td {
            border: 1px solid #ddd;
            padding: 12px;
            text-align: left;
          }
          th {
            background: #172554;
            color: white;
          }
          .summary {
            margin-left: auto;
            width: 280px;
          }
          .summary p {
            display: flex;
            justify-content: space-between;
          }
          .grand {
            font-size: 21px;
            font-weight: bold;
            border-top: 2px solid #b58b35;
            padding-top: 12px;
          }
          .footer {
            margin-top: 45px;
            text-align: center;
            color: #777;
          }
          @media print {
            body { padding: 10px; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>AL SYED BUSINESS SUITE</h1>
          <p>Al Syed Group | Sales Invoice</p>
        </div>

        <div class="details">
          <div>
            <b>Customer:</b>
            ${safe(sale.customer || "Walk-in Customer")}
            <br/>
            <b>Invoice:</b> ${safe(sale.id)}
          </div>
          <div>
            <b>Date:</b> ${safe(sale.date || "-")}
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Code</th>
              <th>Qty</th>
              <th>Price</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>${items}</tbody>
        </table>

        <div class="summary">
          <p>
            <span>Subtotal</span>
            <b>${money(sale.subtotal)}</b>
          </p>
          <p>
            <span>Discount</span>
            <b>${money(sale.discount)}</b>
          </p>
          <p class="grand">
            <span>Total</span>
            <span>${money(sale.total)}</span>
          </p>
          <p>
            <span>Received</span>
            <b>${money(sale.received ?? sale.payment)}</b>
          </p>
          <p>
            <span>Remaining</span>
            <b>${money(sale.remaining)}</b>
          </p>
        </div>

        <div class="footer">
          <h3>Thank you for your business!</h3>
          <p>Powered by Al Syed Business Suite</p>
        </div>

        <script>
          window.onload = () => window.print();
        </script>
      </body>
      </html>
    `);

    w.document.close();
  }

  return (
    <div className="panel">

      <h2>
        <Receipt size={23} /> Sales History
      </h2>

      <p>
        View saved sales and print professional invoices.
      </p>

      <button
        type="button"
        style={refreshButtonStyle}
        onClick={refreshSales}
      >
        <RefreshCw size={17} />
        Refresh Sales
      </button>

      <div style={{ margin: "18px 0", position: "relative" }}>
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
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer or invoice number..."
          style={{
            width: "100%",
            boxSizing: "border-box",
            paddingLeft: 40
          }}
        />
      </div>

      <h3>Total Sales Records: {sales.length}</h3>

      {!selected ? (
        filtered.length === 0 ? (
          <p>No sales records found.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table>
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Customer</th>
                  <th>Date</th>
                  <th>Total</th>
                  <th>Remaining</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((sale, index) => (
                  <tr key={sale.id || index}>
                    <td>{sale.id}</td>
                    <td>
                      {sale.customer || "Walk-in Customer"}
                    </td>
                    <td>{sale.date || "-"}</td>
                    <td>{money(sale.total)}</td>
                    <td>{money(sale.remaining)}</td>
                    <td>
                      <button
                        type="button"
                        style={refreshButtonStyle}
                        onClick={() => setSelected(sale)}
                      >
                        <Eye size={15} />
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : (
        <div>

          <button
            type="button"
            style={backButtonStyle}
            onClick={() => setSelected(null)}
          >
            <ArrowLeft size={17} />
            Back to Sales History
          </button>

          <h2>Invoice Details</h2>

          <p>
            <b>Invoice:</b> {selected.id}
          </p>

          <p>
            <b>Customer:</b>{" "}
            {selected.customer || "Walk-in Customer"}
          </p>

          <p>
            <b>Date:</b> {selected.date || "-"}
          </p>

          {(selected.items || []).map((item, index) => (
            <p key={index}>
              {item.name} × {item.quantity} —{" "}
              {money(
                Number(item.price || 0) *
                Number(item.quantity || 0)
              )}
            </p>
          ))}

          <hr />

          <p>Subtotal: {money(selected.subtotal)}</p>
          <p>Discount: {money(selected.discount)}</p>

          <h3>Total: {money(selected.total)}</h3>

          <p>
            Received:{" "}
            {money(selected.received ?? selected.payment)}
          </p>

          <p>Remaining: {money(selected.remaining)}</p>

          <button
            type="button"
            style={printButtonStyle}
            onClick={() => printInvoice(selected)}
          >
            <Printer size={19} />
            Print / Save PDF
          </button>

        </div>
      )}

    </div>
  );
}
