import React, { useEffect, useRef, useState } from "react";
import { Alert, Button, CircularProgress, Stack } from "@mui/material";
import { useReactToPrint } from "react-to-print";
import Route from "../routes/Route";

const repairReceiptValue = (receipt, keys) => {
  const normalized = (value) => String(value).replace(/[^a-z0-9]/gi, "").toLowerCase();
  const wanted = new Set(keys.map(normalized));
  const queue = [receipt];
  const seen = new Set();
  while (queue.length) {
    const current = queue.shift();
    if (!current || typeof current !== "object" || seen.has(current)) continue;
    seen.add(current);
    if (Array.isArray(current)) { queue.push(...current); continue; }
    for (const key of keys) if (current[key] != null && current[key] !== "") return current[key];
    const found = Object.entries(current).find(([key, value]) => wanted.has(normalized(key)) && value != null && value !== "");
    if (found) return found[1];
    queue.push(...Object.values(current).filter((value) => value && typeof value === "object"));
  }
  return null;
};

const receiptAmount = (value) => {
  if (value == null || value === "") return "—";
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : value;
};

function RepairPostedReceipt({ receiptData }) {
  const contentRef = useRef(null);
  const posNo = repairReceiptValue(receiptData, ["posNo", "posNumber", "receiptNo"]);
  const print = useReactToPrint({ contentRef, documentTitle: `Repair-Invoice-${posNo || "Receipt"}` });
  const lines = repairReceiptValue(receiptData, ["itemDetails", "lines", "itemLines", "lineItems", "receiptLines"]);
  const items = Array.isArray(lines) ? lines : [];
  const noCharge = String(repairReceiptValue(receiptData, ["receiptType"]) || "").toUpperCase() === "NO CHARGE";
  const receiptLabel = repairReceiptValue(receiptData, ["receiptType", "status"]);
  const customerName = repairReceiptValue(receiptData, ["customerName", "customer_name"]);
  const customerMobile = repairReceiptValue(receiptData, ["customerMobileNo", "mobileNo", "mobileNumber", "phone"]);
  const customerCid = repairReceiptValue(receiptData, ["customerCid", "customerCID", "cid"]);
  const billingOffice = repairReceiptValue(receiptData, ["billingOffice", "billing", "storeName", "officeName"]);
  const cashier = repairReceiptValue(receiptData, ["cashier", "cashierName", "createdBy", "createdByName"]);
  const receiptDate = repairReceiptValue(receiptData, ["receiptDate", "postingDate", "rechargeDate", "date"]);
  const gross = receiptData?.grossTotal ?? repairReceiptValue(receiptData, ["grossAmount", "grossPayable"]);
  const discount = receiptData?.discount;
  const gst = receiptData?.tax ?? repairReceiptValue(receiptData, ["totalGstAmount", "totalGSTAmount", "totalGst", "gstTotal", "totalTaxAmount", "gstAmount"]);
  const serviceCharge = repairReceiptValue(receiptData, ["serviceCharge", "serviceFee", "serviceChargeAmount"]);
  const serviceChargeGst = repairReceiptValue(receiptData, ["serviceChargeGst", "serviceChargeGST", "serviceChargeGstAmount", "serviceFeeGst"]);
  const payable = receiptData?.totalAmount ?? repairReceiptValue(receiptData, ["netAmount", "netPayable", "payable", "totalPayable"]);
  const paymentRows = Array.isArray(receiptData?.paymentDetails) ? receiptData.paymentDetails : [];
  const totalPayment = receiptData?.totalPayment;
  return <>
    <Stack direction="row" spacing={1} justifyContent="flex-end" sx={{ mb: 1, "@media print": { display: "none" } }}>
      <Button variant="contained" onClick={print}>Print Invoice</Button>
      <Button variant="outlined" onClick={print}>Reprint Invoice</Button>
    </Stack>
    <div ref={contentRef} style={{ width: "380px", padding: "0", lineHeight: "1.5", color: "#000", background: "#fff", fontFamily: "Arial, sans-serif", fontSize: "12px" }}>
      <div style={{ textAlign: "center" }}>
        <h3>{repairReceiptValue(receiptData, ["companyName", "company", "billingOffice", "officeName"]) || "Tashi InfoComm Limited"}</h3>
        <p>{customerName || "—"}</p>
        <h4>Tax Invoice/{receiptLabel || (noCharge ? "NO CHARGE" : "REPAIR")}</h4>
      </div>
      <hr style={{ border: "1px dashed #000" }} />
      <p>Receipt No: {posNo || "—"}</p>
      <p>Receipt Date: {receiptDate || "—"}</p>
      <p>Customer Name: {customerName || "—"}</p>
      <p>Mobile: {customerMobile || "—"}</p>
      <p>CID: {customerCid || "—"}</p>
      <p>Billing Office: {billingOffice || "—"}</p>
      <p>Cashier: {cashier || "—"}</p>
      <hr style={{ border: "1px dashed #000" }} />
      <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
        <thead><tr>{["Description", "Qty", "Serial", "Item price", "Item GST", "Service", "Service GST", "Line total"]
          .map((heading) => <th key={heading} style={{ borderBottom: "1px solid #000", textAlign: "left", padding: "3px 2px", fontSize: "9px" }}>{heading}</th>)}</tr></thead>
        <tbody>{items.map((item, index) => <tr key={`${item.itemNumber || item.itemNo || item.itemCode || index}`}>
          <td style={{ borderBottom: "1px dashed #777", padding: "4px 2px", overflowWrap: "anywhere" }}>
            {item.description || item.productName || item.itemName || item.itemDescription || "—"}
            {(item.itemNumber || item.itemNo || item.itemCode) && <div>{item.itemNumber || item.itemNo || item.itemCode}</div>}
          </td>
          <td style={{ borderBottom: "1px dashed #777", padding: "4px 2px" }}>{item.quantity ?? item.qty ?? "—"}</td>
          <td style={{ borderBottom: "1px dashed #777", padding: "4px 2px", overflowWrap: "anywhere" }}>{item.serialNumber || item.serialNo || "—"}</td>
          <td style={{ borderBottom: "1px dashed #777", padding: "4px 2px", textAlign: "right" }}>{receiptAmount(item.itemPrice)}</td>
          <td style={{ borderBottom: "1px dashed #777", padding: "4px 2px", textAlign: "right" }}>{receiptAmount(item.itemGst)}</td>
          <td style={{ borderBottom: "1px dashed #777", padding: "4px 2px", textAlign: "right" }}>{receiptAmount(item.serviceCharge)}</td>
          <td style={{ borderBottom: "1px dashed #777", padding: "4px 2px", textAlign: "right" }}>{receiptAmount(item.serviceChargeGst)}</td>
          <td style={{ borderBottom: "1px dashed #777", padding: "4px 2px", textAlign: "right" }}>{receiptAmount(item.line_ItmAmt)}</td>
        </tr>)}</tbody>
      </table>
      <p>Gross Total (Nu): {receiptAmount(gross)}</p>
      <p>Discount (Nu): {receiptAmount(discount)}</p>
      <p>Total GST (Nu): {receiptAmount(gst)}</p>
      {paymentRows.length > 0 && <>
        <hr style={{ border: "1px dashed #000" }} />
        <p><strong>Payments</strong></p>
        {paymentRows.map((payment, index) => {
          const method = [payment.paymentMethod, payment.paymentTypeName, payment.paymentTypeDescription,
            payment.paymentMode, payment.typeName, payment.type, payment.paymentType]
            .find((value) => value != null && String(value).trim() !== "" && !/^\d+$/.test(String(value).trim()));
          return <p key={index}>{method || "Payment"}: {receiptAmount(payment.paymentAmount ?? payment.amount)}</p>;
        })}
      </>}
      {totalPayment != null && <p>Total Payment (Nu): {receiptAmount(totalPayment)}</p>}
      <hr style={{ border: "1px dashed #000" }} />
      <p><strong>Net Amount (Nu): {receiptAmount(payable)}</strong></p>
      <hr style={{ border: "1px dashed #000" }} />
      <p align="center">Address: P.O.Box No#1502, Norzin Lam, Thimphu</p>
      <p align="center">Phone: +975-77889977 www.tashicell.com</p>
    </div>
  </>;
}

function RepairPostedReceiptRoute({ posNo }) {
  const [receiptData, setReceiptData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    Route("GET", `/Receipt/fetchPaymentDetails?receiptNo=${encodeURIComponent(posNo)}`,
      localStorage.getItem("access_token"), null, null, "application/json", undefined,
      { redirectOnForbidden: false })
      .then((response) => {
        if (!active) return;
        if (response?.status === 200) setReceiptData(response.data);
        else setError(response?.response?.data?.message || `Unable to load repair receipt (HTTP ${response?.response?.status || "unknown"}).`);
      })
      .catch(() => { if (active) setError("Unable to load repair receipt. Check your connection and retry."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [posNo, attempt]);

  if (loading) return <Stack alignItems="center" sx={{ p: 4 }}><CircularProgress /></Stack>;
  if (error) return <Stack spacing={2} sx={{ p: 2, maxWidth: 520, mx: "auto" }}>
    <Alert severity="error">{error}</Alert>
    <Button variant="contained" onClick={() => { setReceiptData(null); setLoading(true); setAttempt((value) => value + 1); }}>
      Retry receipt
    </Button>
  </Stack>;
  return <RepairPostedReceipt receiptData={receiptData} />;
}

const PostedSalesReceipt = ({ receiptData, showRepairPrintActions = false }) => {
  if (receiptData && showRepairPrintActions) return <RepairPostedReceipt receiptData={receiptData} />;
  const queryParams = new URLSearchParams(window.location.search);
  const applicationNo = queryParams.get("applicationNo");
  if (/^RP\/[^/]+\/\d{4}\/\d{5}$/i.test(applicationNo || "")) return <RepairPostedReceiptRoute posNo={applicationNo} />;

  // Retrieve full data from sessionStorage
  const salesOrderData = JSON.parse(localStorage.getItem("salesOrderData"));

  if (salesOrderData && salesOrderData.applicationNo === applicationNo) {
    console.log("Sales Order Data:", salesOrderData);
  } else {
    console.error("Sales Order Data not found");
  }
  return (
    <>
      <div style={{ width: "320px", padding: "0", lineHeight: "1.5" }}>
        <div style={{ textAlign: "center" }}>
          <h3>{salesOrderData?.companyName}</h3>
          <p>{salesOrderData?.customerName}</p>
          <h4>Tax Invoice/{salesOrderData?.receiptType}</h4>
        </div>
        <hr style={{ border: "1px dashed #000" }} />
        <div>
          <p>GST No: C10041246</p>
          <p>TPN No: TAC00084</p>
        </div>
        <hr style={{ border: "1px dashed #000" }} />
        <div>
          <p>Receipt No: {applicationNo}</p>
          <p>Receipt Date: {salesOrderData?.rechargeDate}</p>
          <p>Customer Name: {salesOrderData?.customerName}</p>
          <p>Customer No: {salesOrderData?.customerNo}</p>
          <p>Customer CID: {salesOrderData?.customerCID}</p>
          <p>Customer TPN No: {salesOrderData?.customerTPNo}</p>
          <p>Customer GST No: {salesOrderData?.customerGSTNo}</p>
          <p>Billing: {salesOrderData?.billing}</p>
          <p>
            Phone:{" "}
            {salesOrderData?.phone === "" ||
            salesOrderData?.phone == null ||
            salesOrderData?.phone === undefined
              ? "77889977"
              : salesOrderData?.phone}
          </p>
        </div>
        <hr style={{ border: "1px dashed #000" }} />
        {salesOrderData?.installmentCycle === null ? (
          <>
            {salesOrderData?.itemDetails?.map((item) => (
              <>
                <div>
                  <p>Description: {item?.description}</p>
                  <p>Quantity: {item?.qty}</p>
                  <p>Unit Rate: {parseFloat(item?.mrp).toFixed(2)}</p>
                  <p>Serial No: {item?.serialNo}</p>
                  <p align="right">Amount(Nu): {item?.selling_Price}</p>
                </div>
                <hr style={{ border: "1px dashed #000" }} />
              </>
            ))}
            <div>
              <p>
                Gross Total (Nu):{" "}
                {parseFloat(salesOrderData?.grossTotal)?.toLocaleString(
                  "en-US",
                  {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }
                )}
              </p>
            </div>
            <div>
              <p>
                GST (@5%):{" "}
                {parseFloat(salesOrderData?.tax)?.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            <div>
              <p>
                UPI Fees:{" "}
                {parseFloat(
                  salesOrderData?.itemDetails?.reduce(
                    (accumulator, currentObject) =>
                      accumulator + (parseInt(currentObject?.upiAmt) || 0),
                    0
                  )
                )?.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            <div>
              <p>
                Discount/Commission:{" "}
                {parseFloat(salesOrderData?.discount)?.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            {/* <div>
              <p>
                Advance Amount:{" "}
                {parseFloat(salesOrderData?.advance)?.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div> */}
            {/* <div>
              <p>
                Down Payment:{" "}
                {salesOrderData?.downPayment === "null"
                  ? parseFloat(0).toFixed(2)
                  : parseFloat(salesOrderData?.downPayment)?.toLocaleString(
                      "en-US",
                      {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      }
                    )}
              </p>
            </div> */}
            {/* <div>
              <p>
                EMI Service Charge:{" "}
                {salesOrderData?.emiServiceCharge === "null"
                  ? parseFloat(0).toFixed(2)
                  : parseFloat(
                      salesOrderData?.emiServiceCharge
                    )?.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
              </p>
            </div> */}
            <hr style={{ border: "1px dashed #000" }} />
            <div>
              <p>
                Total Payment:{" "}
                {parseFloat(salesOrderData?.totalAmount)?.toLocaleString(
                  "en-US",
                  {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }
                )}
              </p>
            </div>
          </>
        ) : (
          <>
            <div>
              <p>Description: {salesOrderData?.itemDetails[0]?.description}</p>
            </div>
            <div>
              <p>Serial No: {salesOrderData?.itemDetails[0]?.serialNo}</p>
            </div>
            <div>
              <p>Quantity: {salesOrderData?.itemDetails[0]?.qty}</p>
            </div>
            <div>
              <p>
                Unit Rate (Nu.):{" "}
                {salesOrderData?.itemDetails[0]?.mrp?.toLocaleString("en-US")}
              </p>
            </div>
            <div>
              <p>
                Service Charge (Nu.):{" "}
                {parseFloat(salesOrderData?.emiServiceCharge)
                  .toFixed(2)
                  ?.toLocaleString("en-US")}
              </p>
            </div>
            <div>
              <p>
                Total Amount (Nu.):{" "}
                {parseInt(salesOrderData?.grossTotal)?.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            <div>
              <p>
                Discount/Commission (Nu.):{" "}
                {parseFloat(salesOrderData?.discount)?.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            <div>
              <p>
                GST (@5%):{" "}
                {parseFloat(salesOrderData?.tax)?.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            <div>
              <p>
                Advance Amount (Nu.):{" "}
                {parseFloat(salesOrderData?.advance)?.toLocaleString("en-US", {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </p>
            </div>
            <div>
              <p>
                Total Balance Amount (Nu.):{" "}
                {parseFloat(salesOrderData?.totalBalanceAmount)?.toLocaleString(
                  "en-US",
                  {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }
                )}
              </p>
            </div>
            <div>
              <p>
                Number of Installment: {salesOrderData?.installmentCycle} Months
              </p>
            </div>
            <div>
              <p>
                Equated Monthly Instalment (Nu.):{" "}
                {parseFloat(salesOrderData?.installmentAmount)?.toLocaleString(
                  "en-US",
                  {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }
                )}
              </p>
            </div>
            <hr style={{ border: "1px dashed #000" }} />
            <div>
              <p>
                Total Advance Payment (Nu.):{" "}
                {parseFloat(salesOrderData?.downPayment)?.toLocaleString(
                  "en-US",
                  {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  }
                )}
              </p>
            </div>
          </>
        )}

        <hr style={{ border: "1px dashed #000" }} />
        <div>
          <p>Created By: {salesOrderData?.createdBy}</p>
        </div>
        <hr style={{ border: "1px dashed #000" }} />
        <div>
          <p align="center">Address: P.O.Box No#1502, Norzin Lam, Thimphu</p>
          <p align="center">Phone: +975-77889977 www.tashicell.com</p>
        </div>
      </div>
    </>
  );
};

export default PostedSalesReceipt;
