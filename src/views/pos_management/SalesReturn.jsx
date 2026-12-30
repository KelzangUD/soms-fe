import React, { useState } from "react";
import {
  Alert, Box, Button, Card, Dialog, DialogActions, DialogContent, DialogTitle,
  Grid, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField,
} from "@mui/material";
import GetAppIcon from "@mui/icons-material/GetApp";
import Route from "../../routes/Route";
import { Notification, LoaderDialog, Title } from "../../ui/index";

const amount = (value) => Number.isFinite(Number(value)) ? Number(value).toFixed(2) : "0.00";
const errorMessage = (response, fallback) => response?.response?.data?.message || response?.response?.data?.detail || response?.data?.message || fallback;
const isStaffEmi = (header) => /employee|staff/i.test(String(header?.sales_Type || header?.salesType || "")) && /emi/i.test(String(header?.sales_Type || header?.salesType || ""));

export default function SalesReturn() {
  const userId = localStorage.getItem("username");
  const token = localStorage.getItem("access_token");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoice, setInvoice] = useState(null);
  const [serviceRemarks, setServiceRemarks] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [notice, setNotice] = useState({ open: false, severity: "info", message: "" });
  const notify = (message, severity = "info") => setNotice({ open: true, severity, message });
  const header = invoice?.salesHeaderDtls || {};
  const lines = invoice?.originalSalesLines || invoice?.itemLinesDtls || [];
  const payments = invoice?.paymentLinesDtls || [];
  const staffEmi = isStaffEmi(header);
  const totals = [
    ["Gross Total", invoice?.grossTotal ?? invoice?.linesAmountDtls?.gross_Total],
    ["GST Amount", invoice?.taxAmount ?? invoice?.linesAmountDtls?.tax_Amount],
    ["Discount Amount", invoice?.discountAmount ?? invoice?.linesAmountDtls?.discount_Amount],
    ["TDS Amount", invoice?.tdsAmount ?? invoice?.linesAmountDtls?.tds_Amount],
    ["Net Amount", invoice?.netAmount ?? invoice?.linesAmountDtls?.net_Amount],
  ];

  const fetchInvoice = async () => {
    if (!invoiceNo.trim()) return notify("Invoice No is required.");
    setLoading(true);
    try {
      const response = await Route("GET", `/SalesOrder/GetInvoiceList?salesId=${encodeURIComponent(invoiceNo.trim())}&userId=${userId}`, token, null, null);
      if (response?.status !== 200) return notify(errorMessage(response, "Unable to fetch invoice."), "error");
      setInvoice(response.data);
      setServiceRemarks("");
      if (response.data?.eligibleForReturn === false || response.data?.status === "N") return notify(errorMessage(response, "This invoice is not eligible for return."), "error");
      if (response.data?.returnMode !== "FULL_INVOICE_ONLY") {
        setInvoice(null);
        return notify("This invoice is not configured for the full-invoice return flow.", "error");
      }
    } catch { notify("Unable to fetch invoice.", "error"); }
    finally { setLoading(false); }
  };
  const submit = () => {
    if (!invoice?.eligibleForReturn) return notify("This invoice is not eligible for return.", "error");
    if (!serviceRemarks.trim()) return notify("Return reason is required.");
    setConfirmOpen(true);
  };

  const postReturn = async () => {
    if (!confirmOpen || loading) return;
    setConfirmOpen(false);
    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("details", new Blob([JSON.stringify({
        itemLinesDtls: lines,
        paymentLinesDtls: payments,
        salesHeaderDtls: { invoiceNo: invoiceNo.trim(), serviceRemarks: serviceRemarks.trim() },
        userId,
      })], { type: "application/json" }), "data.json");
      // Keep the established multipart field for the backend's existing cheque handling.
      formData.append("cheque", new File([""], "cheque.png"));
      const response = await Route("POST", "/SalesOrder/UpdateSalesReturn", token, formData, null, "multipart/form-data");
      if ([200, 201].includes(response?.status)) {
        const returnNo = response.data?.salesReturnNo || response.data?.returnNo || response.data?.invoiceNo;
        notify(`Sales return posted successfully${returnNo ? `: ${returnNo}` : ""}.`, "success");
        setInvoice(null); setInvoiceNo(""); setServiceRemarks("");
      } else notify(errorMessage(response, "Unable to post sales return."), "error");
    } catch { notify("Unable to post sales return.", "error"); }
    finally { setLoading(false); }
  };

  return <Box sx={{ px: 2 }}><Grid container spacing={3}>
    <Grid item xs={12}><Card><Title title="Sales Return" /><Grid container spacing={1} p={2} alignItems="center">
      <Grid item xs={12} md={4}><TextField fullWidth required label="Invoice No" value={invoiceNo} disabled={loading} onChange={(e) => setInvoiceNo(e.target.value)} /></Grid>
      <Grid item xs={12} md={3}><Button fullWidth variant="contained" endIcon={<GetAppIcon />} disabled={loading} onClick={fetchInvoice}>Fetch Details</Button></Grid>
    </Grid></Card></Grid>
    {invoice && <>
      <Grid item xs={12}><Alert severity="warning">Full invoice return only. All original lines and payment allocations will be reversed unchanged.</Alert>
        {staffEmi && <Alert severity="info" sx={{ mt: 1 }}>SAP payment cancellation is not applicable. Payroll/HRMS adjustment is required.</Alert>}</Grid>
      <Grid item xs={12}><Card><Title title="Customer Details" /><Grid container spacing={1} p={2}>
        {[["Sales Type", header.sales_Type ?? header.salesType], ["Customer Name", header.customerName], ["Customer No", header.customerNumber], ["Mobile No", header.mobileNo]].map(([label, value]) => <Grid item xs={12} md={3} key={label}><TextField fullWidth disabled label={label} value={value ?? ""} /></Grid>)}
      </Grid></Card></Grid>
      <Grid item xs={12}><Card><Title title="Original Invoice Lines" /><TableContainer component={Paper}><Table size="small"><TableHead><TableRow>
        <TableCell>Item No</TableCell><TableCell>Description</TableCell><TableCell>Serial No</TableCell><TableCell align="right">Quantity</TableCell><TableCell align="right">Original Line Amount</TableCell>
      </TableRow></TableHead><TableBody>{lines.map((line, index) => <TableRow key={line.salesId ?? index}>
        <TableCell>{line.itemNo}</TableCell><TableCell>{line.description}</TableCell><TableCell>{line.serialNo}</TableCell><TableCell align="right">{line.qty ?? line.quantity}</TableCell><TableCell align="right">{amount(line.originalLineItemAmount ?? line.lineItemAmount ?? line.line_ItmAmt)}</TableCell>
      </TableRow>)}</TableBody></Table></TableContainer><Grid container spacing={1} p={2}>{totals.map(([label, value]) => <Grid item xs={12} sm={6} md={2} key={label}><TextField fullWidth disabled label={label} value={amount(value)} /></Grid>)}</Grid></Card></Grid>
      <Grid item xs={12}><Card><Title title="Original Payment Allocation" /><TableContainer component={Paper}><Table size="small"><TableHead><TableRow>
        <TableCell>Original Payment ID</TableCell><TableCell>Payment Type</TableCell><TableCell align="right">Amount</TableCell><TableCell>Bank</TableCell><TableCell>Cheque/Card No</TableCell>
      </TableRow></TableHead><TableBody>{payments.map((payment, index) => <TableRow key={payment.originalPaymentId ?? index}>
        <TableCell>{payment.originalPaymentId}</TableCell><TableCell>{payment.paymentTypeName ?? payment.paymentType}</TableCell><TableCell align="right">{amount(payment.paymentAmount)}</TableCell><TableCell>{payment.bankAccountNumber ?? payment.bankName}</TableCell><TableCell>{payment.chequeNumber ?? payment.cardNumber}</TableCell>
      </TableRow>)}</TableBody></Table></TableContainer></Card></Grid>
      <Grid item xs={12}><Card><Title title="Return Details" /><Grid p={2}><TextField fullWidth required multiline minRows={2} label="Return Reason" value={serviceRemarks} disabled={loading || !invoice.eligibleForReturn} onChange={(e) => setServiceRemarks(e.target.value)} /></Grid></Card></Grid>
      <Grid item xs={12} display="flex" justifyContent="flex-end" gap={1}><Button variant="contained" disabled={loading || !invoice.eligibleForReturn} onClick={submit}>Create & Post Full Return</Button><Button variant="outlined" color="error" disabled={loading} onClick={() => { setInvoice(null); setInvoiceNo(""); setServiceRemarks(""); }}>Cancel</Button></Grid>
    </>}
  </Grid>
    <Dialog
      open={confirmOpen}
      onClose={() => setConfirmOpen(false)}
      aria-labelledby="sales-return-title"
      aria-describedby="sales-return-warning"
      maxWidth="xs"
      fullWidth
    >
      <DialogTitle id="sales-return-title">Post full sales return?</DialogTitle>
      <DialogContent>
        <Alert severity="warning" id="sales-return-warning">
          This will return all items on invoice <strong>{invoiceNo.trim()}</strong> and reverse the original payment allocation.
        </Alert>
      </DialogContent>
      <DialogActions>
        <Button autoFocus onClick={() => setConfirmOpen(false)}>Cancel</Button>
        <Button variant="contained" color="error" disabled={loading} onClick={postReturn}>
          Post Full Return
        </Button>
      </DialogActions>
    </Dialog>
    {loading && <LoaderDialog open={loading} />}
    {notice.open && <Notification open={notice.open} setOpen={(open) => setNotice((value) => ({ ...value, open }))} message={notice.message} severity={notice.severity} />}
  </Box>;
}
