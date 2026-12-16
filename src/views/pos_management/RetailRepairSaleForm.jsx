import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Card, CardContent, CardHeader, Checkbox, Divider,
  FormControlLabel, IconButton, MenuItem, Paper, Stack, Table, TableBody, TableCell,
  TableContainer, TableHead, TableRow, TextField, Tooltip, Typography } from "@mui/material";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import AddBoxIcon from "@mui/icons-material/AddBox";
import Route from "../../routes/Route";
import { useCommon } from "../../contexts/CommonContext";
import { getPagePermissions } from "../../util/PermissionUtil";
import { warrantyAttachmentAccept, warrantyError } from "../../services/warrantyReplacementService";
import { PaymentDetailsTable } from "../../component/pos_management";
import PostedSalesReceipt from "../../ui/PostedSalesReceipt";
import SuccessNotification from "../../ui/SuccessNotification";

const emptyPayment = { paymentType: "", bankAccountNumber: "", paymentAmount: "", chequeNumber: "", chequeDate: "", cardNumber: "" };
const fields = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.5 };
const request = (method, path, data = null, type = "application/json") =>
  Route(method, path, localStorage.getItem("access_token"), data, null, type, undefined, { redirectOnForbidden: false });
const quoteRequestError = (result, fallback) => {
  const standardMessage = warrantyError(result, fallback);
  if (standardMessage !== fallback) return standardMessage;
  const data = result?.response?.data || result?.data;
  const backendMessage = typeof data === "string"
    ? data
    : data?.detail || data?.error || data?.errorMessage || result?.message;
  const status = result?.response?.status;
  if (backendMessage) return `${backendMessage}${status ? ` (HTTP ${status})` : ""}`;
  return status ? `${fallback} (HTTP ${status})` : `${fallback}${result?.message ? ` ${result.message}` : ""}`;
};
const money = (value) => Number(value).toFixed(2);
const displayMoney = (value) => value == null || value === "" || !Number.isFinite(Number(value))
  ? "—" : money(value);
const valueFrom = (object, keys) => {
  const normalize = (key) => String(key).replace(/[^a-z0-9]/gi, "").toLowerCase();
  const normalizedKeys = new Set(keys.map(normalize));
  const containers = [];
  const visited = new Set();
  const collect = (container, depth = 0) => {
    if (!container || typeof container !== "object" || visited.has(container) || depth > 5) return;
    visited.add(container);
    if (!Array.isArray(container)) containers.push(container);
    Object.values(container).forEach((value) => collect(value, depth + 1));
  };
  collect(object);
  for (const container of containers) {
    if (!container || typeof container !== "object" || Array.isArray(container)) continue;
    for (const key of keys) if (container[key] != null && container[key] !== "") return container[key];
    const match = Object.entries(container).find(([key, value]) => normalizedKeys.has(normalize(key))
      && value != null && value !== "");
    if (match) return match[1];
  }
  return null;
};
const findQuoteLines = (quote) => {
  const wanted = new Set(["linebreakdown", "lines", "itemlines", "charges", "lineamounts", "linesamountdtls", "repairlines", "lineitems", "lineitemdetails", "quotedetails"]);
  const queue = [quote];
  const visited = new Set();
  while (queue.length) {
    const current = queue.shift();
    if (!current || typeof current !== "object" || visited.has(current)) continue;
    visited.add(current);
    if (Array.isArray(current)) {
      if (current.length && current.every((entry) => entry && typeof entry === "object"
        && (entry.itemNo != null || entry.itemNumber != null || entry.itemName != null
          || entry.itemDescription != null || entry.itemCode != null))) return current;
      queue.push(...current);
      continue;
    }
    const lineArray = Object.entries(current).find(([key, value]) =>
      wanted.has(String(key).replace(/[^a-z0-9]/gi, "").toLowerCase())
      && Array.isArray(value));
    if (lineArray) return lineArray[1];
    queue.push(...Object.values(current).filter((value) => value && typeof value === "object"));
  }
  return [];
};
const unwrapUpdatedQuote = (responseData) => responseData?.quote || responseData?.updatedQuote
  || responseData?.currentQuote || responseData?.data?.quote || responseData?.data?.updatedQuote
  || responseData?.data || responseData;
const hasQuoteContract = (quote) => valueFrom(quote, ["payable"]) != null
  && valueFrom(quote, ["quoteVersion"]) != null;
function Section({ title, subtitle, children }) {
  return <Card variant="outlined">
    <CardHeader title={title} subheader={subtitle} titleTypographyProps={{ variant: "subtitle1", fontWeight: 600 }} />
    <Divider />
    <CardContent><Stack spacing={2}>{children}</Stack></CardContent>
  </Card>;
}

export default function RetailRepairSaleForm({ context, intake, lines, setLines, serviceQuoteError = "" }) {
  const { paymentType, banks, fetchBankBasedOnPaymentType } = useCommon();
  const productType = 3;
  const canWaive = getPagePermissions("Warranty Repair").includes("Waive Repair Charges");
  const [customers, setCustomers] = useState([]);
  const [files, setFiles] = useState([]);
  const [cheques, setCheques] = useState([]);
  const [payments, setPayments] = useState([]);
  const [payment, setPayment] = useState(emptyPayment);
  const [quoteResult, setQuoteResult] = useState(null);
  const [quoteReviewRequired, setQuoteReviewRequired] = useState(false);
  const [error, setError] = useState("");
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [posted, setPosted] = useState(null);
  const [showSuccessNotification, setShowSuccessNotification] = useState(false);
  const [postedPosNo, setPostedPosNo] = useState("");
  const pending = useRef(null);
  const running = useRef(false);
  const quoteRequestId = useRef(0);
  const currentDetailsKey = useRef("");
  const previousLines = useRef(lines);
  const retailCustomer = customers[0];
  const customerNumber = retailCustomer?.customerNumber || "";
  const isHonorDevice = /\bHONOR\b/i.test(String(context?.itemName ?? ""));

  const openRepairReceipt = () => {
    if (!postedPosNo) return;
    const query = new URLSearchParams({ applicationNo: postedPosNo });
    const receiptWindow = window.open(`/posted-sales-receipt?${query.toString()}`, "_blank", "noopener,noreferrer");
    if (receiptWindow) receiptWindow.opener = null;
  };

  useEffect(() => {
    let active = true;
    request("GET", "/SalesOrder/RepairCustomers").then((result) => {
      if (!active) return;
      if (result?.status === 200) setCustomers(result.data);
      else setError(warrantyError(result, "Unable to load Retail customers."));
    }).catch(() => { if (active) setError("Unable to load Retail customers."); });
    return () => { active = false; };
  }, []);

  const details = {
    salesHeaderDtls: { salesType: 1, productType: Number(productType), customerNumber, storeName: context.storeName,
      customerName: intake.customerName, mobileNo: intake.mobileNo, advanceAmt: 0 },
    itemLinesDtls: lines.map(({ itemNo, serialNo, imeiNo, qty, pricedIdForVarientCode, isServiceCharge }) =>
      ({ itemNo, serialNo, imeiNo, qty: qty ?? 1, pricedIdForVarientCode, isServiceCharge })),
    repairDetails: {
      originalPosNo: context.originalPosNo,
      originalDeviceSerialNo: context.serialNumber,
      originalDeviceSerialNumber: context.serialNumber,
      qclReferenceNo: intake.qclReferenceNo,
      reportedIssue: intake.reportedIssue,
      warrantyStatus: intake.warrantyStatus,
      coverageDecision: intake.coverageDecision,
      coverageReason: intake.coverageReason,
      serviceOutcome: intake.serviceOutcome,
      issuedItemLineIndexes: lines.map((_, index) => index),
      partWaivers: lines.flatMap((line, index) => line.waived && !line.isServiceCharge ? [{ lineIndex: index, reason: line.waiverReason }] : []),
      serviceFee: { waived: false, waiverReason: "" },
    },
  };
  const detailsKey = JSON.stringify(details);
  currentDetailsKey.current = detailsKey;
  const quote = quoteResult?.detailsKey === detailsKey ? quoteResult.quote : null;
  const quotePayable = valueFrom(quote, ["payable"]);
  const quoteVersion = valueFrom(quote, ["quoteVersion"]);
  const quoteGross = valueFrom(quote, ["gross", "grossTotal", "grossTotalAmount"]);
  const quoteTax = valueFrom(quote, ["gst", "totalGst", "totalGstAmount", "taxAmount"]);
  const quoteDiscount = valueFrom(quote, ["discount", "discountAmount"]);
  const quoteServiceCharge = valueFrom(quote, ["serviceCharge", "serviceFee", "serviceChargeAmount", "standard"]);
  const displayedGross = valueFrom(quote, ["grossTotal", "grossTotalAmount", "totalGross", "totalGrossAmount", "grossAmount", "grossPayable", "grossPayableAmount", "gross", "sellingPrice"]);
  const displayedGst = valueFrom(quote, ["totalGstAmount", "totalGSTAmount", "totalGST", "totalGst", "gstTotal", "totalTaxAmount", "totalTaxAmt", "gstAmount", "taxAmount", "tax", "gst"]);
  const displayedNet = quotePayable;
  const quoteLines = findQuoteLines(quote);
  const quoteLineFor = (line, index) => quoteLines.find((charge) =>
    charge.itemNo === line.itemNo || charge.itemNumber === line.itemNo || charge.itemCode === line.itemNo) ?? quoteLines[index] ?? {};
  const quotedItemLines = lines.map((line, index) => {
    const quoteLine = quoteLineFor(line, index);
    return {
      itemNo: quoteLine.itemNo ?? quoteLine.itemNumber ?? line.itemNo,
      qty: quoteLine.quantity ?? quoteLine.qty ?? line.qty ?? 1,
      quantity: quoteLine.quantity ?? quoteLine.qty ?? line.quantity ?? line.qty ?? 1,
      description: quoteLine.description ?? quoteLine.itemName ?? line.description,
      serialNo: quoteLine.serialNo ?? quoteLine.serialNumber ?? line.serialNo,
      imeiNo: quoteLine.imeiNo ?? quoteLine.imeiNumber ?? line.imeiNo,
      pricedIdForVarientCode: line.pricedIdForVarientCode ?? null,
      // QuoteRepair is authoritative. Submit only the canonical sales-line
      // values validated by UpdateItemSales, never quote display fields.
      mrp: quoteLine.standard ?? line.mrp,
      mop: quoteLine.standard ?? line.mop ?? line.mrp,
      sellingPrice: quoteLine.taxable ?? quoteLine.revisedMop ?? line.sellingPrice,
      taxPercentage: quoteLine.taxPercentage ?? line.taxPercentage,
      taxAmount: quoteLine.gst ?? line.taxAmount ?? line.taxAmt,
      lineItemAmt: quoteLine.payable ?? line.lineItemAmt,
      amountExclTax: quoteLine.taxable ?? line.amountExclTax,
      serviceCharge: quoteLine.serviceCharge ?? line.serviceCharge ?? 0,
      serviceChargeGst: quoteLine.serviceChargeGst ?? line.serviceChargeGst ?? 0,
    };
  });
  useEffect(() => {
    if (previousLines.current === lines) return;
    previousLines.current = lines;
    setPayments([]);
    setCheques([]);
    setQuoteResult(null);
    setQuoteReviewRequired(false);
  }, [lines]);
  useEffect(() => {
    setPayment((previous) => ({ ...previous, paymentAmount: displayMoney(displayedNet) }));
  }, [displayedNet]);
  const run = async (work) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch {
      setError("The request could not be confirmed. Check the connection and retry.");
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  const allLinesResolved = lines.every((line) => line.priceResolved
    && (!line.pricingRequired || line.pricedIdForVarientCode != null));
  const readyToQuote = Boolean(context.originalPosNo && context.serialNumber && customerNumber
    && intake.customerName.trim() && intake.mobileNo.trim() && intake.reportedIssue.trim()
    && intake.warrantyStatus && intake.coverageDecision && intake.coverageReason.trim()
    && intake.serviceOutcome && lines.length > 0 && allLinesResolved);
  const fetchQuote = useCallback(async (payload, key) => {
    const requestId = ++quoteRequestId.current;
    setQuoteLoading(true);
    setError("");
    try {
      const result = await request("POST", "/SalesOrder/QuoteRepair", payload);
      if (requestId !== quoteRequestId.current || key !== currentDetailsKey.current) return;
      if (result?.status >= 200 && result?.status < 300) {
        const returnedQuote = unwrapUpdatedQuote(result.data);
        setQuoteResult({ detailsKey: key, quote: returnedQuote });
        setError(hasQuoteContract(returnedQuote) ? ""
          : "The repair quote response is missing payable or quoteVersion.");
      } else {
        setQuoteResult(null);
        setError(quoteRequestError(result, "Unable to calculate the repair quote."));
      }
    } catch (requestError) {
      if (requestId === quoteRequestId.current && key === currentDetailsKey.current) {
        setQuoteResult(null);
        setError(quoteRequestError(requestError, "Unable to calculate the repair quote."));
      }
    } finally {
      if (requestId === quoteRequestId.current && key === currentDetailsKey.current) setQuoteLoading(false);
    }
  }, []);
  useEffect(() => {
    if (!readyToQuote) {
      quoteRequestId.current += 1;
      setQuoteLoading(false);
      return undefined;
    }
    const timer = window.setTimeout(() => fetchQuote(details, detailsKey), 350);
    return () => {
      window.clearTimeout(timer);
      quoteRequestId.current += 1;
    };
  }, [detailsKey, readyToQuote, fetchQuote]);
  const collected = payments.reduce((sum, line) => sum + Math.round(Number(line.paymentAmount) * 100), 0);
  const submissionIssues = [
    !customerNumber && "Retail customer account has not loaded",
    !productType && "Product type is missing",
    !context.storeName && "Store is missing",
    !intake.customerName.trim() && "Enter the customer name",
    !intake.mobileNo.trim() && "Enter the customer mobile number",
    !intake.reportedIssue.trim() && "Enter the reported issue",
    !intake.warrantyStatus && "Select the warranty status",
    !intake.coverageDecision && "Select the coverage decision",
    !intake.coverageReason.trim() && "Enter the coverage reason",
    !intake.serviceOutcome && "Select the service outcome",
    serviceQuoteError && "Honor service-charge quote must be loaded before posting",
    isHonorDevice && intake.warrantyStatus && lines.filter((line) => line.isServiceCharge).length !== 1
      && "The Honor service-charge line has not loaded",
    !allLinesResolved && "Resolve the price variant for each repair item",
    lines.some((line) => !line.isServiceCharge && line.waived && !line.waiverReason?.trim()) && "Enter a reason for each waived item charge",
    !context.originalPosNo || !context.serialNumber ? "Original sale details are missing" : "",
    quoteLoading && "Wait for the current repair quote to finish loading",
    !quote && !quoteLoading && "The repair quote has not loaded; change a repair detail to retry",
    quote && quotePayable == null && "The repair quote did not return a payable amount",
    quote && quoteVersion == null && "The repair quote did not return a quote version",
    quoteReviewRequired && "Review the updated quote and confirm it before posting",
    displayedNet > 0 && payments.length === 0 && "Add a payment for the Net Amount",
    collected !== Math.round(Number(displayedNet) * 100)
      && `Payment total (${displayMoney(collected / 100)}) does not equal Net Amount (${displayMoney(displayedNet)})`,
  ].filter(Boolean);
  const submit = () => run(async () => {
    if (!pending.current) {
      if (submissionIssues.length > 0 || !hasQuoteContract(quote)) {
        setError(submissionIssues.length ? submissionIssues.join(". ") + "."
          : "The repair quote is missing the payable amount or quote version.");
        return;
      }
      const body = new FormData();
      body.append("details", new Blob([JSON.stringify({
        ...details,
        itemLinesDtls: quotedItemLines,
        // The repair API reads these optimistic-concurrency fields at the
        // submission root; retain them in repairDetails for compatibility.
        expectedPayable: quotePayable,
        quoteVersion,
        linesAmountDtls: {
          grossTotal: quoteGross,
          discountAmount: quoteDiscount ?? 0,
          taxAmount: quoteTax,
          netAmount: quotePayable,
        },
        paymentLinesDtls: payments.map(({ paymentType, bankAccountNumber, paymentAmount,
          chequeNumber, chequeDate, cardNumber }) => ({ paymentType, bankAccountNumber,
          paymentAmount, chequeNumber, chequeDate, cardNumber })),
        repairDetails: { ...details.repairDetails, submissionId: crypto.randomUUID(),
          expectedPayable: quotePayable, quoteVersion },
      })], { type: "application/json" }), "details.json");
      body.append("storeName", context.storeName);
      if (!cheques.length) body.append("cheque", new Blob(), "empty");
      else cheques.forEach((file) => body.append("cheque", file));
      files.forEach((file) => body.append("repairAttachments", file));
      pending.current = body;
    }
    const result = await request("POST", "/SalesOrder/UpdateItemSales?storeName=" + encodeURIComponent(context.storeName),
      pending.current, "multipart/form-data");
    if ([200, 201].includes(result?.status) || String(result?.data?.status || "").toUpperCase() === "SUCCESS") {
      pending.current = null;
      setPosted(result.data);
      setShowSuccessNotification(true);
      const posNo = result.data?.posNo || result.data?.applicationNo;
      setPostedPosNo(posNo || "");
      return;
    }
    const status = result?.response?.status;
    if (status >= 400 && status < 500) {
      pending.current = null;
      const updatedQuote = unwrapUpdatedQuote(result.response?.data);
      if (hasQuoteContract(updatedQuote)) {
        setQuoteResult({ detailsKey, quote: updatedQuote });
        setQuoteReviewRequired(true);
      }
      else if (status === 409 || status === 422) {
        pending.current = null;
        setQuoteResult(null);
        setQuoteReviewRequired(true);
        fetchQuote(details, detailsKey);
      }
    }
    setError(warrantyError(result, "Posting could not be confirmed. Retry to check the same submission."));
  });
  const paymentMatchesNet = Boolean(quote) && Number.isFinite(Number(displayedNet))
    && collected === Math.round(Number(displayedNet) * 100);
  const paymentInputDisabled = busy || Boolean(pending.current);

  if (posted) return <Stack spacing={2}>
    <SuccessNotification
      showNotification={showSuccessNotification}
      setShowNotification={setShowSuccessNotification}
      notificationMsg="Successfully Created"
      alertMessage={`The Repair Invoice Created Successfully with POS No ${postedPosNo || posted.applicationNo || "—"}`}
      openInNewTab={postedPosNo ? openRepairReceipt : undefined}
    />
    <Alert severity="success">
      Repair sale recorded. POS: {postedPosNo || "—"}. Status: {posted.status || posted.salesStatus || posted.syncStatus || "—"}.
    </Alert>
  </Stack>;
  return <Stack spacing={2}>
    {error && <Alert severity="error">{error}</Alert>}
    <Section title="Repair items" subtitle="Review replacement parts and any applicable waivers">
    {quoteReviewRequired && <Alert severity="warning" action={<Button color="inherit" size="small"
      onClick={() => setQuoteReviewRequired(false)}>I reviewed the updated quote</Button>}>
      The backend returned an updated quote. Review the refreshed line amounts and totals before posting.
    </Alert>}
    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2 }}>
      <Table size="small" aria-label="Repair items" sx={{ minWidth: 1150 }}>
        <TableHead sx={{ bgcolor: "action.hover" }}>
          <TableRow>
            <TableCell sx={{ fontWeight: 700 }}>Item name</TableCell>
            <TableCell sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>Item code</TableCell>
            <TableCell sx={{ fontWeight: 700, width: 140 }}>Quantity</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>Original MOP (Nu)</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>Service charge (Nu)</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>Revised MOP (Nu)</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>GST (Nu)</TableCell>
            {canWaive && <TableCell sx={{ fontWeight: 700 }}>Waiver</TableCell>}
            <TableCell align="center" sx={{ fontWeight: 700, width: 72 }}>Action</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line, index) => {
            const quoteLine = quoteLineFor(line, index);
            const originalMop = valueFrom(quoteLine, ["originalMop", "originalMOP"])
              ?? valueFrom(line, ["mop", "mrp", "MOP"]);
            const serviceCharge = line.isServiceCharge
              ? valueFrom(quoteLine, ["serviceCharge", "serviceFee", "standard"]) ?? line.serviceCharge ?? quoteServiceCharge
              : null;
            const revisedMop = valueFrom(quoteLine, ["sellingPrice", "revisedMop", "mopAfterServiceCharge", "adjustedMop", "revisedMOP", "mop", "mrp"])
              ?? valueFrom(line, ["sellingPrice", "mrp"]);
            const gst = valueFrom(quoteLine, ["serviceChargeGst", "gst", "gstAmount", "totalGst", "totalGstAmount", "taxAmount", "taxAmt", "tax_Amount"])
              ?? valueFrom(line, ["serviceChargeGst", "gst", "gstAmount", "taxAmount", "taxAmt", "tax_Amount"]);
            return <React.Fragment key={line.key}>
            <TableRow hover>
              <TableCell><Typography variant="body2" fontWeight={600}>{line.description || "—"}</Typography></TableCell>
              <TableCell sx={{ whiteSpace: "nowrap" }}>{line.itemNo || "—"}</TableCell>
              <TableCell align="right">{line.qty ?? "—"}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{displayMoney(originalMop)}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{displayMoney(serviceCharge)}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{displayMoney(revisedMop)}</TableCell>
              <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{displayMoney(gst)}</TableCell>
              {canWaive && <TableCell>
                {!line.isServiceCharge &&
                <FormControlLabel sx={{ m: 0 }} label="Waive charge" control={<Checkbox size="small" checked={Boolean(line.waived)}
                  disabled={busy || Boolean(pending.current)}
                  onChange={(event) => setLines(lines.map((row, i) => i === index ? { ...row, waived: event.target.checked } : row))} />} />}
              </TableCell>}
              <TableCell align="center">
                <Tooltip title="Delete item">
                  <span><IconButton aria-label={`Delete ${line.itemNo}`} color="error" size="small"
                    disabled={line.isServiceCharge || busy || Boolean(pending.current)}
                    onClick={() => setLines((previous) => previous.filter((_, i) => i !== index))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton></span>
                </Tooltip>
              </TableCell>
            </TableRow>
            {!line.isServiceCharge && line.waived && <TableRow>
              <TableCell colSpan={canWaive ? 9 : 8} sx={{ pt: 0, borderTop: 0 }}>
                <TextField label="Item waiver reason" size="small" fullWidth value={line.waiverReason ?? ""}
                  disabled={busy || Boolean(pending.current)}
                  onChange={(event) => setLines(lines.map((row, i) => i === index ? { ...row, waiverReason: event.target.value } : row))} />
              </TableCell>
            </TableRow>}
            </React.Fragment>;
          })}
          {!lines.length && <TableRow><TableCell colSpan={canWaive ? 9 : 8}>
            <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>No repair items added. Add parts above if required.</Typography>
          </TableCell></TableRow>}
          <TableRow sx={{ bgcolor: "action.hover" }}>
            <TableCell colSpan={canWaive ? 8 : 7} align="right" sx={{ fontWeight: 700 }}>Gross Total</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700 }}>{displayMoney(displayedGross)}</TableCell>
          </TableRow>
          <TableRow sx={{ bgcolor: "action.hover" }}>
            <TableCell colSpan={canWaive ? 8 : 7} align="right" sx={{ fontWeight: 700 }}>Total GST Amount</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700 }}>{displayMoney(displayedGst)}</TableCell>
          </TableRow>
          <TableRow sx={{ bgcolor: "action.hover" }}>
            <TableCell colSpan={canWaive ? 8 : 7} align="right" sx={{ fontWeight: 700 }}>Net Amount</TableCell>
            <TableCell align="right" sx={{ fontWeight: 700 }}>{displayMoney(displayedNet)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
    <Box sx={fields}>
      <Button variant="outlined" component="label" disabled={busy || Boolean(pending.current)}>
        {files.length ? files.length + " supporting files selected" : "Choose supporting files"}
        <input type="file" hidden multiple accept={warrantyAttachmentAccept} onChange={(event) => setFiles(Array.from(event.target.files))} />
      </Button>
    </Box>
    </Section>
    <Section title="Payment Details" subtitle="Choose a payment method and add payment lines, as in the POS invoice">
      {quote && !(Number(quotePayable) > 0) && <Alert severity="info">The backend quote has no payable amount due; no payment entry is required.</Alert>}
      {Number(displayedNet) > 0 && <>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(4, minmax(0, 1fr))" }, gap: 1.5 }}>
          <TextField label="Payment Amount" type="number" size="small" value={payment.paymentAmount}
            disabled={paymentInputDisabled} onChange={(event) =>
              setPayment((previous) => ({ ...previous, paymentAmount: event.target.value }))} />
          <TextField select label="Payment Method" size="small" value={payment.paymentType}
            disabled={paymentInputDisabled} onChange={(event) => {
              const id = event.target.value;
              setPayment((previous) => ({ ...previous, paymentType: id }));
              fetchBankBasedOnPaymentType(id);
            }}>
            {paymentType?.map((type) => <MenuItem key={type.id} value={String(type.id)}>{type.type}</MenuItem>)}
          </TextField>
          <TextField select label="Bank A/C Name" size="small" value={payment.bankAccountNumber}
            disabled={paymentInputDisabled}
            onChange={(event) => setPayment({ ...payment, bankAccountNumber: event.target.value })}>
            {banks?.map((bank) => <MenuItem key={bank.id} value={String(bank.id)}>{bank.bankName}</MenuItem>)}
          </TextField>
          {payment.paymentType === "2" && <>
            <TextField label="Cheque Number" size="small" value={payment.chequeNumber}
              disabled={paymentInputDisabled} onChange={(event) => setPayment({ ...payment, chequeNumber: event.target.value })} />
            <TextField label="Cheque Date" type="date" InputLabelProps={{ shrink: true }} size="small" value={payment.chequeDate}
              disabled={paymentInputDisabled} onChange={(event) => setPayment({ ...payment, chequeDate: event.target.value })} />
          </>}
          {payment.paymentType === "3" && <TextField label="Card Number" size="small" value={payment.cardNumber}
            disabled={paymentInputDisabled} onChange={(event) => setPayment({ ...payment, cardNumber: event.target.value })} />}
          {payment.paymentType === "2" && <Button variant="outlined" component="label" disabled={paymentInputDisabled}>
            {cheques.length ? `${cheques.length} cheque file(s) selected` : "Choose cheque files"}
            <input type="file" hidden multiple accept={warrantyAttachmentAccept}
              onChange={(event) => setCheques(Array.from(event.target.files))} />
          </Button>}
          <Box sx={{ display: "flex", alignItems: "center" }}>
            <Tooltip title="Add payment">
              <span><IconButton aria-label="Add payment" color="primary"
                disabled={paymentInputDisabled || !(Number(payment.paymentAmount) > 0)}
                onClick={() => {
                  const selectedType = paymentType?.find((type) => String(type.id) === payment.paymentType);
                  const bankItem = banks?.find((bank) => String(bank.id) === payment.bankAccountNumber);
                  setPayments((previous) => [...previous, {
                    ...payment,
                    paymentAmount: Number(payment.paymentAmount),
                    chequeDate: payment.chequeDate.replace(/-/g, "/"),
                    paymentTypeName: selectedType?.type || "",
                    bankItem: bankItem || null,
                  }]);
                  setPayment({ ...emptyPayment, paymentAmount: displayMoney(displayedNet) });
                }}><AddBoxIcon /></IconButton></span>
            </Tooltip>
          </Box>
        </Box>
        {payments.length > 0 && <PaymentDetailsTable paymentLines={payments}
          deletePaymentItemHandle={(_, index) => setPayments((previous) => previous.filter((__, i) => i !== index))} />}
        {quote && Number(displayedNet) > 0 && <Typography variant="body2" color={paymentMatchesNet ? "success.main" : "text.secondary"}>
          {paymentMatchesNet ? "Payment total matches the net amount." : "Payment total must match the net amount before posting."}
        </Typography>}
      </>}
    </Section>
    <Box sx={{ display: "flex", justifyContent: "flex-end", pt: 1 }}>
    <Button variant="contained" size="large" onClick={submit}
      disabled={busy}>
      {pending.current ? "Retry same invoice" : "Post Invoice"}
    </Button>
    </Box>
  </Stack>;
}
