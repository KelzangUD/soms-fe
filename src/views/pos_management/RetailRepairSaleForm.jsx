import React, { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from "@mui/material";
import Route from "../../routes/Route";
import { useCommon } from "../../contexts/CommonContext";
import { getPagePermissions } from "../../util/PermissionUtil";
import { warrantyAttachmentAccept } from "../../services/warrantyReplacementService";

const emptyPayment = { paymentType: "", bankAccountNumber: "", paymentAmount: "", chequeNumber: "", chequeDate: "", cardNumber: "" };
const fields = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 1.5 };
const request = (method, path, data = null, type = "application/json") =>
  Route(method, path, localStorage.getItem("access_token"), data, null, type, undefined, { redirectOnForbidden: false });
const errorMessage = (result, fallback) => result?.response?.data?.detail
  || result?.response?.data?.message || fallback;
const money = (value) => Number(value).toFixed(2);

export default function RetailRepairSaleForm({ context, intake, lines, setLines }) {
  const { productsType, paymentType, banks, fetchBankBasedOnPaymentType } = useCommon();
  const canWaive = getPagePermissions("Warranty Repair").includes("Waive Repair Charges");
  const [customers, setCustomers] = useState([]);
  const [customerNumber, setCustomerNumber] = useState("");
  const [productType, setProductType] = useState("");
  const [waivedFee, setWaivedFee] = useState(false);
  const [feeReason, setFeeReason] = useState("");
  const [files, setFiles] = useState([]);
  const [cheques, setCheques] = useState([]);
  const [payments, setPayments] = useState([]);
  const [payment, setPayment] = useState(emptyPayment);
  const [quoteResult, setQuoteResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [posted, setPosted] = useState(null);
  const pending = useRef(null);
  const running = useRef(false);

  useEffect(() => {
    let active = true;
    request("GET", "/SalesOrder/RepairCustomers").then((result) => {
      if (!active) return;
      if (result?.status === 200) setCustomers(result.data);
      else setError(errorMessage(result, "Unable to load Retail customers."));
    });
    return () => { active = false; };
  }, []);

  const details = {
    salesHeaderDtls: { salesType: 1, productType: Number(productType), customerNumber,
      customerName: intake.customerName, mobileNo: intake.mobileNo, advanceAmt: 0 },
    itemLinesDtls: lines.map(({ itemNo, serialNo, qty, pricedIdForVarientCode }) =>
      ({ itemNo, serialNo, qty, pricedIdForVarientCode })),
    repairDetails: {
      originalPosNo: context.originalPosNo,
      originalDeviceSerialNo: context.serialNumber,
      qclReferenceNo: intake.qclReferenceNo,
      reportedIssue: intake.reportedIssue,
      warrantyStatus: intake.warrantyStatus,
      coverageDecision: intake.coverageDecision,
      coverageReason: intake.coverageReason,
      serviceOutcome: intake.serviceOutcome,
      issuedItemLineIndexes: lines.map((_, index) => index),
      partWaivers: lines.flatMap((line, index) => line.waived ? [{ lineIndex: index, reason: line.waiverReason }] : []),
      serviceFee: { waived: waivedFee, waiverReason: feeReason },
    },
  };
  const detailsKey = JSON.stringify(details);
  const quote = quoteResult?.detailsKey === detailsKey ? quoteResult.quote : null;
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
  const preview = () => run(async () => {
    const result = await request("POST", "/SalesOrder/QuoteRepair", details);
    if (result?.status !== 200) setError(errorMessage(result, "Unable to calculate the repair quote."));
    else setQuoteResult({ detailsKey, quote: result.data });
  });
  const collected = payments.reduce((sum, line) => sum + Math.round(Number(line.paymentAmount) * 100), 0);
  const submit = () => run(async () => {
    if (!pending.current) {
      if (!quote || collected !== Math.round(Number(quote.payable) * 100)) return;
      const body = new FormData();
      body.append("details", new Blob([JSON.stringify({
        ...details,
        paymentLinesDtls: payments,
        repairDetails: { ...details.repairDetails, submissionId: crypto.randomUUID(),
          expectedPayable: quote.payable, quoteVersion: quote.quoteVersion },
      })], { type: "application/json" }), "details.json");
      if (!cheques.length) body.append("cheque", new Blob(), "empty");
      else cheques.forEach((file) => body.append("cheque", file));
      files.forEach((file) => body.append("repairAttachments", file));
      pending.current = body;
    }
    const result = await request("POST", "/SalesOrder/UpdateItemSales?storeName=" + encodeURIComponent(context.storeName),
      pending.current, "multipart/form-data");
    if ([200, 201].includes(result?.status)) {
      pending.current = null;
      setPosted(result.data);
      return;
    }
    const status = result?.response?.status;
    if (status >= 400 && status < 500) {
      pending.current = null;
      if (result.response.data?.quote) setQuoteResult({ detailsKey, quote: result.response.data.quote });
    }
    setError(errorMessage(result, "Posting could not be confirmed. Retry to check the same submission."));
  });
  const ready = customerNumber && productType && intake.customerName.trim() && intake.mobileNo.trim()
    && intake.reportedIssue.trim() && intake.warrantyStatus && intake.coverageDecision
    && intake.coverageReason.trim() && intake.serviceOutcome
    && (!waivedFee || feeReason.trim()) && lines.every((line) => !line.waived || line.waiverReason?.trim());

  if (posted) return <Alert severity="success">Repair sale {posted.applicationNo} recorded in SOMS. SAP sync is queued.</Alert>;
  return <Stack spacing={2}>
    {error && <Alert severity="error">{error}</Alert>}
    <Box sx={fields}>
      <TextField select label="Retail customer account" size="small" value={customerNumber}
        disabled={busy || Boolean(pending.current)} onChange={(event) => setCustomerNumber(event.target.value)}>
        {customers.map((row) => <MenuItem key={row.customerNumber} value={row.customerNumber}>
          {row.customerName} ({row.customerNumber})
        </MenuItem>)}
      </TextField>
      <TextField select label="Product type" size="small" value={productType}
        disabled={busy || Boolean(pending.current)} onChange={(event) => setProductType(event.target.value)}>
        {productsType?.map((row) => <MenuItem key={row.id} value={row.id}>{row.type}</MenuItem>)}
      </TextField>
    </Box>
    {lines.map((line, index) => <Stack key={line.key} spacing={1} sx={{ p: 1.5, border: 1, borderColor: "divider" }}>
      <Typography>{line.itemNo} · {line.description}{line.serialNo ? " · " + line.serialNo : ""}</Typography>
      <Stack direction="row" spacing={1}>
        {!line.serialNo && <TextField label="Quantity" type="number" size="small" value={line.qty}
          inputProps={{ min: 1, step: 1 }} disabled={busy || Boolean(pending.current)}
          onChange={(event) => setLines(lines.map((row, i) => i === index ? { ...row, qty: Number(event.target.value) } : row))} />}
        {canWaive && <FormControlLabel label="Waive item charge" control={<Checkbox checked={Boolean(line.waived)}
          disabled={busy || Boolean(pending.current)}
          onChange={(event) => setLines(lines.map((row, i) => i === index ? { ...row, waived: event.target.checked } : row))} />} />}
        <Button disabled={busy || Boolean(pending.current)} onClick={() => setLines(lines.filter((_, i) => i !== index))}>Remove</Button>
      </Stack>
      {line.waived && <TextField label="Item waiver reason" size="small" value={line.waiverReason ?? ""}
        disabled={busy || Boolean(pending.current)}
        onChange={(event) => setLines(lines.map((row, i) => i === index ? { ...row, waiverReason: event.target.value } : row))} />}
    </Stack>)}
    {canWaive && <FormControlLabel label="Waive service fee" control={<Checkbox checked={waivedFee}
      disabled={busy || Boolean(pending.current)} onChange={(event) => setWaivedFee(event.target.checked)} />} />}
    {waivedFee && <TextField label="Service fee waiver reason" size="small" value={feeReason}
      disabled={busy || Boolean(pending.current)} onChange={(event) => setFeeReason(event.target.value)} />}
    <Box sx={fields}>
      <Button variant="outlined" component="label" disabled={busy || Boolean(pending.current)}>
        {files.length ? files.length + " supporting files selected" : "Choose supporting files"}
        <input type="file" hidden multiple accept={warrantyAttachmentAccept} onChange={(event) => setFiles(Array.from(event.target.files))} />
      </Button>
      <Button variant="outlined" disabled={!ready || busy || Boolean(pending.current)} onClick={preview}>Review charges</Button>
    </Box>
    {quote && <Stack spacing={1} sx={{ p: 1.5, bgcolor: "action.hover" }}>
      {quote.charges.map((line, index) => <Typography key={index}>
        {line.itemName} · Standard Nu {money(line.standard)} · Waived Nu {money(line.waived)} · GST Nu {money(line.gst)}
      </Typography>)}
      <Typography variant="subtitle1">Payable Nu {money(quote.payable)}</Typography>
    </Stack>}
    {quote && Number(quote.payable) > 0 && <>
      <Box sx={fields}>
        <TextField select label="Payment type" size="small" value={payment.paymentType}
          disabled={busy || Boolean(pending.current)} onChange={(event) => {
            const id = event.target.value;
            setPayment({ ...emptyPayment, paymentType: id });
            fetchBankBasedOnPaymentType(id);
          }}>
          {paymentType?.map((type) => <MenuItem key={type.id} value={String(type.id)}>{type.type}</MenuItem>)}
        </TextField>
        <TextField select label="Bank account" size="small" value={payment.bankAccountNumber}
          disabled={busy || Boolean(pending.current)}
          onChange={(event) => setPayment({ ...payment, bankAccountNumber: event.target.value })}>
          {banks?.map((bank) => <MenuItem key={bank.id} value={String(bank.id)}>{bank.bankName}</MenuItem>)}
        </TextField>
        <TextField label="Payment amount" type="number" size="small" value={payment.paymentAmount}
          disabled={busy || Boolean(pending.current)} onChange={(event) => setPayment({ ...payment, paymentAmount: event.target.value })} />
        {payment.paymentType === "2" && <>
          <TextField label="Cheque number" size="small" value={payment.chequeNumber}
            onChange={(event) => setPayment({ ...payment, chequeNumber: event.target.value })} />
          <TextField label="Cheque date" type="date" InputLabelProps={{ shrink: true }} size="small" value={payment.chequeDate}
            onChange={(event) => setPayment({ ...payment, chequeDate: event.target.value })} />
        </>}
        {payment.paymentType === "3" && <TextField label="Card reference" size="small" value={payment.cardNumber}
          onChange={(event) => setPayment({ ...payment, cardNumber: event.target.value })} />}
        <Button disabled={busy || Boolean(pending.current) || !payment.paymentType || !payment.bankAccountNumber
          || !(Number(payment.paymentAmount) > 0) || (payment.paymentType === "2" && (!payment.chequeNumber || !payment.chequeDate))}
          onClick={() => {
            setPayments([...payments, { ...payment, chequeDate: payment.chequeDate.replace(/-/g, "/"),
              paymentAmount: Number(payment.paymentAmount) }]);
            setPayment(emptyPayment);
          }}>Add payment</Button>
      </Box>
      {payments.some((row) => row.paymentType === "2") && <Button component="label" disabled={busy || Boolean(pending.current)}>
        Choose cheque files
        <input type="file" hidden multiple accept={warrantyAttachmentAccept} onChange={(event) => setCheques(Array.from(event.target.files))} />
      </Button>}
    </>}
    {payments.map((row, index) => <Stack key={index} direction="row" alignItems="center">
      <Typography>Payment Nu {money(row.paymentAmount)}</Typography>
      <Button disabled={busy || Boolean(pending.current)} onClick={() => setPayments(payments.filter((_, i) => i !== index))}>Remove</Button>
    </Stack>)}
    <Button variant="contained" onClick={submit}
      disabled={busy || (!pending.current && (!quote || collected !== Math.round(Number(quote.payable) * 100)))}>
      {pending.current ? "Retry same repair" : "Post Retail repair"}
    </Button>
  </Stack>;
}
