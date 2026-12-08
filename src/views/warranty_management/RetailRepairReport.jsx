import React, { useEffect, useState } from "react";
import { Dialog, DialogActions, DialogContent, DialogTitle, Typography,
  Alert, Autocomplete, Box, Button, LinearProgress, Pagination, Stack, Table, TableBody,
  TableCell, TableHead, TableRow, TextField,
} from "@mui/material";
import Route from "../../routes/Route";
import { Title } from "../../ui";
import { warrantyError } from "../../services/warrantyReplacementService";

const base = "/warranty-repair/report";
const fields = [
  ["repairReference", "Repair Reference"], ["qclReference", "QCL Reference"], ["office", "Office"],
  ["postingDate", "Posting Date"], ["originalPosNo", "Original POS"], ["newPosNo", "New Retail POS"],
  ["originalDevice", "Original Device"], ["outcome", "Outcome"], ["chargeDecision", "Charge Decision"],
  ["finalPayable", "Final Payable (Nu)"],
];
const empty = { officeId: "", fromDate: "", toDate: "" };
const allOffices = { id: "ALL", name: "All offices" };
const pageSize = 20;
const get = (path, responseType) => Route("GET", base + path, localStorage.getItem("access_token"),
  null, null, "application/json", responseType, { redirectOnForbidden: false });
const query = ({ officeId, fromDate, toDate }) => {
  const params = new URLSearchParams({ fromDate, toDate });
  if (officeId !== allOffices.id && officeId !== "" && officeId != null) params.set("officeId", officeId);
  return params;
};
const format = (key, value) => {
  if (value == null) return "—";
  if (key === "finalPayable") return Number(value).toLocaleString(undefined, {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  if (key === "outcome" || key === "chargeDecision") return String(value).replace(/_/g, " ");
  return value;
};

export default function RetailRepairReport() {
  const [options, setOptions] = useState(null);
  const [form, setForm] = useState(empty);
  const [applied, setApplied] = useState(null);
  const [page, setPage] = useState(0);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [attachmentView, setAttachmentView] = useState(null);
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    let active = true;
    get("/filters").then((response) => {
      if (!active) return;
      if (response?.status !== 200) {
        setError(warrantyError(response, "Unable to load offices."));
        return;
      }
      const filters = response.data;
      const officeId = filters.allOfficesAllowed ? allOffices.id
        : filters.offices.length === 1 ? filters.offices[0].id : "";
      const initial = { officeId, fromDate: filters.today, toDate: filters.today };
      setOptions(filters);
      setForm(initial);
      if (officeId) setApplied(initial);
    }).catch(() => { if (active) setError("Unable to load offices."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!applied) return;
    let active = true;
    setLoading(true);
    setResults(null);
    setError("");
    const params = query(applied);
    params.set("page", page);
    params.set("size", pageSize);
    get("?" + params).then((response) => {
      if (!active) return;
      if (response?.status === 200) setResults(response.data);
      else setError(warrantyError(response, "Unable to load repairs."));
    }).catch(() => { if (active) setError("Unable to load repairs."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [applied, page]);

  const search = (event) => {
    event.preventDefault();
    if (form.officeId === "" || !form.fromDate || !form.toDate) {
      setError("Select an office and enter both dates.");
      return;
    }
    if (form.toDate < form.fromDate) { setError("To date must be on or after From date."); return; }
    setExportError("");
    setPage(0);
    setApplied({ ...form });
  };

  const download = async () => {
    if (!applied || exporting) return;
    setExporting(true);
    setExportError("");
    try {
      const response = await get("/export?" + query(applied), "blob");
      if (response?.status !== 200 || !(response.data instanceof Blob)) {
        setExportError(warrantyError(response, "Unable to download the Retail Repair report."));
        return;
      }
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = "retail-repair-report.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      setExportError("Unable to download the Retail Repair report.");
    } finally {
      setExporting(false);
    }
  };

  const offices = [...(options?.allOfficesAllowed ? [allOffices] : []), ...(options?.offices ?? [])];
  const selectedOffice = offices.find((office) => office.id === form.officeId) ?? null;

  useEffect(() => {
    if (!attachmentView) return;
    if (attachmentView.documents || attachmentView.error) return;
    let active = true;
    const reference = attachmentView.reference;
    get("/attachments?" + new URLSearchParams({ repairReference: reference })).then((result) => {
      if (!active) return;
      setAttachmentView(result?.status === 200
        ? { reference, documents: result.data }
        : { reference, error: warrantyError(result, "Unable to load repair attachments.") });
    }).catch(() => {
      if (active) setAttachmentView({ reference, error: "Unable to load repair attachments." });
    });
    return () => { active = false; };
  }, [attachmentView]);

  const downloadAttachment = async (file) => {
    if (!file.downloadUrl?.startsWith(base + "/attachment?")) return;
    const result = await get(file.downloadUrl.slice(base.length), "blob");
    if (result?.status !== 200 || !(result.data instanceof Blob)) {
      setError("Unable to download the repair attachment.");
      return;
    }
    const url = URL.createObjectURL(result.data);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.documentName;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  return <Stack spacing={2} sx={{ p: 2 }}>
    <Title title="Retail Repair Report" />
    <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1.5} onSubmit={search}>
      <Autocomplete disablePortal disableClearable size="small" sx={{ minWidth: 200 }}
        options={offices} value={selectedOffice} getOptionLabel={(office) => office.name}
        isOptionEqualToValue={(option, office) => option.id === office.id}
        renderOption={(props, office) => <li {...props} key={office.id}>{office.name}</li>}
        onChange={(_, office) => setForm((current) => ({ ...current, officeId: office.id }))}
        renderInput={(params) => <TextField {...params} label="Office" helperText={options?.regionName || undefined} />} />
      <TextField required type="date" label="From date" size="small" value={form.fromDate}
        InputLabelProps={{ shrink: true }} onChange={(event) => setForm({ ...form, fromDate: event.target.value })} />
      <TextField required type="date" label="To date" size="small" value={form.toDate}
        InputLabelProps={{ shrink: true }} onChange={(event) => setForm({ ...form, toDate: event.target.value })} />
      <Button type="submit" variant="contained" disabled={loading || !selectedOffice}>Search</Button>
      <Button type="button" variant="outlined" onClick={download} disabled={loading || exporting || !results}>
        {exporting ? "Downloading…" : "Download Excel"}
      </Button>
    </Stack>
    {loading && <LinearProgress aria-label="Loading Retail Repair report" />}
    {error && <Alert severity="error">{error}</Alert>}
    {exportError && <Alert severity="error">{exportError}</Alert>}
    {options && !options.allOfficesAllowed && options.offices.length === 0 &&
      <Alert severity="info">No offices are available in your report scope.</Alert>}
    {results && (results.content.length ? <Box sx={{ overflowX: "auto" }}>
      <Table size="small" aria-label="Retail repairs">
        <TableHead><TableRow>{fields.map(([key, label]) => <TableCell key={key}>{label}</TableCell>)}<TableCell>Attachments</TableCell></TableRow></TableHead>
        <TableBody>{results.content.map((row) => <TableRow key={row.repairReference} hover>
          {fields.map(([key]) => <TableCell key={key}>{format(key, row[key])}</TableCell>)}
          <TableCell><Button onClick={() => setAttachmentView({ reference: row.repairReference })}>View files</Button></TableCell>
        </TableRow>)}</TableBody>
      </Table>
    </Box> : <Alert severity="info">No posted Retail repairs match these filters.</Alert>)}
    {results?.totalPages > 1 && <Pagination count={results.totalPages} page={page + 1}
      onChange={(_, nextPage) => setPage(nextPage - 1)} />}
    <Dialog open={Boolean(attachmentView)} onClose={() => setAttachmentView(null)} fullWidth maxWidth="sm">
      <DialogTitle>Repair attachments</DialogTitle>
      <DialogContent dividers>
        {attachmentView?.error && <Alert severity="error">{attachmentView.error}</Alert>}
        {attachmentView && !attachmentView.documents && !attachmentView.error && <LinearProgress />}
        {attachmentView?.documents?.length === 0 && <Typography>No supporting files.</Typography>}
        {attachmentView?.documents?.map((file) => <Button key={file.downloadUrl}
          onClick={() => downloadAttachment(file)}>{file.documentName}</Button>)}
      </DialogContent>
      <DialogActions><Button onClick={() => setAttachmentView(null)}>Close</Button></DialogActions>
    </Dialog>
  </Stack>;
}
