import React, { useEffect, useState } from "react";
import {
  Alert, Autocomplete, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, LinearProgress,
  Pagination, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import { Title } from "../../ui";
import { warrantyError, warrantyReplacementService as api } from "../../services/warrantyReplacementService";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const pageSize = 20;
const allOffices = { id: "ALL", label: "All offices" };
const appliedFilters = ({ storeId, ...dates }) => ({ ...dates, storeId });
const saveBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = window.document.createElement("a");
  link.href = url;
  link.download = filename;
  window.document.body.appendChild(link);
  link.click();
  link.remove();
  const revoke = URL.revokeObjectURL.bind(URL);
  window.setTimeout(() => revoke(url), 60000);
};
const exportFilename = (header = "") => {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
  if (encoded) {
    try { return decodeURIComponent(encoded.trim()); } catch { /* Fall back to filename. */ }
  }
  const match = /(?:^|;)\s*filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(header);
  return (match?.[1] || match?.[2])?.trim() || "warranty-replacement-history.xlsx";
};
const label = (value) => value?.replace(/_/g, " ");
const amount = (value) => value == null ? "—" : Number(value).toLocaleString(undefined, {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

function Fields({ fields }) {
  return <Box sx={{
    display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(3, minmax(0, 1fr))" }, gap: 1.5,
  }}>
    {fields.map(([name, value]) => <TextField key={name} label={name} value={value ?? "—"}
      size="small" InputProps={{ readOnly: true }} />)}
  </Box>;
}

function SaleDocument({ title, document }) {
  return (
    <Box component="section" sx={{ border: 1, borderColor: "divider", borderRadius: 1, overflow: "hidden" }}>
      <Title title={title} />
      <Stack spacing={1.5} sx={{ p: 2 }}>
        {!document ? <Typography variant="body2">No document recorded yet.</Typography> : (
          <>
            <Fields fields={[
              ["POS number", document.posNo], ["Posting date", document.postingDate],
              ["Invoice GST", amount(document.gst)], ["Invoice net amount", amount(document.netAmount)],
            ]} />
            <Typography variant="subtitle2">Invoice Lines</Typography>
            {document.lines?.length ? document.lines.map((line, index) => (
              <Box key={index} sx={{ p: 1.5, bgcolor: "action.hover", borderRadius: 1 }}>
                <Fields fields={[
                  ["Device or item", line.itemDescription], ["Item code", line.itemNumber], ["Quantity", line.quantity],
                  ["Serial number", line.serialNumber], ["IMEI", line.imeiNumber], ["MOP", amount(line.mop)],
                  ["Discount", amount(line.discount)], ["GST", amount(line.gst)], ["Net amount", amount(line.netAmount)],
                ]} />
              </Box>
            )) : <Typography variant="body2">No invoice lines recorded.</Typography>}
            <Typography variant="subtitle2">Payments</Typography>
            {document.payments?.length ? document.payments.map((payment, index) => (
              <Fields key={index} fields={[
                ["Payment method", payment.method], ["Amount", amount(payment.amount)], ["SAP status", label(payment.sapStatus)],
              ]} />
            )) : <Typography variant="body2">No payments recorded.</Typography>}
          </>
        )}
      </Stack>
    </Box>
  );
}

export default function WarrantyReplacementHistory() {
  const [stores, setStores] = useState([]);
  const [canSelectAll, setCanSelectAll] = useState(false);
  const [regionName, setRegionName] = useState("");
  const [filters, setFilters] = useState({ storeId: "", fromDate: "", toDate: "" });
  const [search, setSearch] = useState(null);
  const [page, setPage] = useState(0);
  const [report, setReport] = useState(null);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [attachmentError, setAttachmentError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    let active = true;
    api.getHistoryFilters().then((response) => {
      if (!active) return;
      if (response?.status === 200) {
        const availableStores = response.data.stores ?? [];
        const allowAll = response.data.canSelectAllInScope === true;
        const defaults = {
          storeId: allowAll ? allOffices.id : String(availableStores[0]?.storeId ?? ""),
          fromDate: response.data.today,
          toDate: response.data.today,
        };
        setCanSelectAll(allowAll);
        setStores(availableStores);
        setRegionName(response.data.regionName ?? "");
        setFilters(defaults);
        setSearch(defaults);
      } else {
        setError(warrantyError(response, "Unable to load report filters."));
        setLoading(false);
      }
    }).catch(() => {
      if (active) { setError("Unable to load report filters."); setLoading(false); }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!search) return;
    let active = true;
    setLoading(true);
    setReport(null);
    setError("");
    api.getHistoryReport({ ...appliedFilters(search), page, size: pageSize }).then((response) => {
      if (!active) return;
      if (response?.status === 200) setReport(response.data);
      else setError(warrantyError(response, "Unable to load warranty history."));
    }).catch(() => { if (active) setError("Unable to load warranty history."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, search]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    api.getHistoryDetails(selected).then((response) => {
      if (!active) return;
      if (response?.status === 200) setDetail(response.data);
      else setDetailError(warrantyError(response, "Unable to load exchange details."));
    }).catch(() => { if (active) setDetailError("Unable to load exchange details."); });
    return () => { active = false; };
  }, [selected]);

  const downloadExcel = async () => {
    if (!search || exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const response = await api.exportHistory(appliedFilters(search));
      if (response?.status !== 200 || !(response.data instanceof Blob)) {
        setExportError(warrantyError(response, "Unable to export warranty history."));
        return;
      }
      saveBlob(response.data, exportFilename(response.headers?.["content-disposition"]));
    } catch {
      setExportError("Unable to export warranty history.");
    } finally {
      setExporting(false);
    }
  };

  const downloadPdf = async () => {
    if (!search || !report || exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const rows = [];
      for (let index = 0; index < report.totalPages; index += 1) {
        const response = await api.getHistoryReport({ ...appliedFilters(search), page: index, size: pageSize });
        if (response?.status !== 200 || !Array.isArray(response.data?.content)) {
          setExportError(warrantyError(response, "Unable to export warranty history."));
          return;
        }
        rows.push(...response.data.content);
      }
      const doc = new jsPDF({ orientation: "landscape" });
      doc.text("Warranty Replacement History", 14, 15);
      autoTable(doc, {
        startY: 20,
        head: [["Request No.", "Store", "Original POS", "Return POS", "Return Date", "Replacement POS", "SAP Sync Status"]],
        body: rows.map((row) => [row.requestNo, row.storeName, row.originalPosNo, row.salesReturnNo, row.returnDate, row.replacementPosNo, label(row.sapSyncStatus)].map((cell) => cell ?? "—")),
        styles: { fontSize: 8 },
      });
      doc.save("warranty-replacement-history.pdf");
    } catch {
      setExportError("Unable to export warranty history.");
    } finally { setExporting(false); }
  };

  const showDocument = async (document) => {
    setAttachmentError("");
    try {
      const response = await api.download(document.downloadUrl);
      if (response?.status !== 200 || !(response.data instanceof Blob)) {
        setAttachmentError(warrantyError(response, "Unable to download the attachment."));
        return;
      }
      saveBlob(response.data, document.documentName || "attachment");
    } catch {
      setAttachmentError("Unable to download the attachment.");
    }
  };

  const officeOptions = [...(canSelectAll ? [allOffices] : []), ...stores.map(({ storeId, storeName }) => ({
    id: storeId, label: storeName,
  }))];
  const selectedOffice = officeOptions.find((office) => String(office.id) === String(filters.storeId))
    ?? (canSelectAll ? allOffices : officeOptions[0] ?? null);

  return <Stack spacing={2} sx={{ p: 2 }}>
    <Title title="Warranty Replacement History" />
    <Box component="form" sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "minmax(200px, 2fr) minmax(150px, 1fr) minmax(150px, 1fr) auto auto" }, gap: 1.5, alignItems: "start" }}
      onSubmit={(event) => {
        event.preventDefault();
        if (filters.toDate < filters.fromDate) { setError("To date must be on or after From date."); return; }
        setPage(0);
        setSearch({ ...filters });
      }}>
      <Autocomplete disablePortal disableClearable size="small" fullWidth
        options={officeOptions} value={selectedOffice}
        getOptionLabel={(office) => office.label}
        isOptionEqualToValue={(option, office) => option.id === office.id}
        renderOption={(props, office) => <li {...props} key={office.id}>{office.label}</li>}
        onChange={(_, office) => setFilters((current) => ({ ...current, storeId: office.id }))}
        renderInput={(params) => <TextField {...params} label="Office" helperText={regionName || undefined} />} />
      <TextField required type="date" label="From date" value={filters.fromDate} size="small"
        InputLabelProps={{ shrink: true }} onChange={(event) => setFilters({ ...filters, fromDate: event.target.value })} />
      <TextField required type="date" label="To date" value={filters.toDate} size="small"
        InputLabelProps={{ shrink: true }} onChange={(event) => setFilters({ ...filters, toDate: event.target.value })} />
      <Button type="submit" variant="contained" disabled={loading || !search}>Search</Button>
      <Box sx={{ display: "flex", justifyContent: "flex-end", justifySelf: { lg: "end" } }}>
        <IconButton aria-label="Download Excel" title="Download Excel" color="success" disabled={loading || !report || exporting} onClick={downloadExcel}><FileDownloadIcon /></IconButton>
        <IconButton aria-label="Download PDF" title="Download PDF" color="error" disabled={loading || !report?.content?.length || exporting} onClick={downloadPdf}><PictureAsPdfIcon /></IconButton>
      </Box>
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    {exportError && <Alert severity="error">{exportError}</Alert>}
    {loading && <LinearProgress aria-label="Loading warranty history" />}
    {report && (report.content.length ? <Box sx={{ overflowX: "auto" }}>
      <Table size="small" aria-label="Recorded warranty exchanges">
        <TableHead><TableRow>
          {["Request No.", "Store", "Original POS", "Return POS", "Return Date", "Replacement POS", "SAP Sync Status", "Details"]
            .map((heading) => <TableCell key={heading}>{heading}</TableCell>)}
        </TableRow></TableHead>
        <TableBody>{report.content.map((row) => <TableRow key={row.requestNo} hover>
          <TableCell>{row.requestNo}</TableCell><TableCell>{row.storeName}</TableCell>
          <TableCell>{row.originalPosNo}</TableCell><TableCell>{row.salesReturnNo}</TableCell>
          <TableCell>{row.returnDate}</TableCell><TableCell>{row.replacementPosNo ?? "—"}</TableCell>
          <TableCell>{label(row.sapSyncStatus) ?? "—"}</TableCell>
          <TableCell><Button onClick={() => { setDetail(null); setDetailError(""); setAttachmentError(""); setSelected(row.requestNo); }}>
            View Details
          </Button></TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </Box> : <Alert severity="info">No posted warranty returns match these filters.</Alert>)}
    {report?.totalPages > 1 && <Pagination count={report.totalPages} page={page + 1}
      onChange={(_, next) => setPage(next - 1)} />}
    <Dialog open={Boolean(selected)} aria-labelledby="warranty-history-request" onClose={() => setSelected(null)} maxWidth="lg" fullWidth>
      <DialogTitle id="warranty-history-request" sx={{ bgcolor: "primary.main", color: "primary.contrastText" }}>{selected}</DialogTitle>
      <DialogContent dividers>
        {detailError && <Alert severity="error">{detailError}</Alert>}
        {attachmentError && <Alert severity="error">{attachmentError}</Alert>}
        {!detail && !detailError && <LinearProgress aria-label="Loading exchange details" />}
        {detail && <Stack spacing={2}>
          <Fields fields={[
            ["Store", detail.request.storeName], ["Requester", detail.request.submittedBy],
            ["Status", label(detail.request.status)], ["SAP sync", label(detail.sapSyncStatus)], ["Reason", detail.request.reason],
            ["Replacement serial", detail.request.replacementSerialNumber],
            ["Replacement device", detail.request.replacementItemDescription],
            ["Replacement item code", detail.request.replacementItemNumber],
          ]} />
          {detail.request.salesReturnError && <Alert severity="warning">{detail.request.salesReturnError}</Alert>}
          {detail.request.exchangeRemark && <Typography variant="body2">{detail.request.exchangeRemark}</Typography>}
          <SaleDocument title="Original Sale" document={detail.originalSale} />
          <SaleDocument title="Sales Return" document={detail.salesReturn} />
          <SaleDocument title="Replacement Sale" document={detail.replacementSale} />
          {detail.request.actions?.length > 0 && <Title title="Approval History" />}
          {detail.request.actions?.map((action, index) => <Fields key={index} fields={[
            ["Action", label(action.action)], ["Role", action.role], ["User", action.userCode],
            ["Date", action.actionDate], ["Remarks", action.remarks],
          ]} />)}
          {detail.request.documents?.length > 0 && <Title title="Documents" />}
          {detail.request.documents?.map((document, index) => document.downloadUrl ? (
            <Button key={index} sx={{ alignSelf: "flex-start", textTransform: "none", textDecoration: "underline" }}
              onClick={() => showDocument(document)}>{document.documentName || "Attachment"}</Button>
          ) : <Typography key={index}>{document.documentName || "Attachment"}</Typography>)}
        </Stack>}
      </DialogContent>
      <DialogActions><Button onClick={() => setSelected(null)}>Close</Button></DialogActions>
    </Dialog>
  </Stack>;
}
