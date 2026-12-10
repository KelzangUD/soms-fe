import React, { useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, CircularProgress, Collapse, IconButton, LinearProgress,
  MenuItem, Pagination, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField,
  Tooltip, Typography,
} from "@mui/material";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import Route from "../../routes/Route";
import { Title } from "../../ui";
import { warrantyError } from "../../services/warrantyReplacementService";

const base = "/warranty-repair/report";
const pageSize = 20;
const emptyFilters = { storeId: "", fromDate: "", toDate: "" };
const request = (path, responseType) => Route("GET", path, localStorage.getItem("access_token"),
  null, null, "application/json", responseType, { redirectOnForbidden: false });
const storesFrom = (filters) => (filters?.offices || filters?.stores || []).map((store) => ({
  storeId: String(store.storeId ?? store.id),
  storeName: store.storeName ?? store.name ?? "",
})).filter((store) => store.storeId && store.storeId !== "undefined" && store.storeName);
const money = (value) => value == null || value === "" || !Number.isFinite(Number(value))
  ? "—" : `Nu ${Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateDisplay = (value) => {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
  return match ? `${match[1]}/${match[2]}/${match[3]}` : value;
};
const filenameFrom = (disposition) => {
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition || "")?.[1];
  if (utf8) {
    try { return decodeURIComponent(utf8.trim()); } catch { /* Try the plain filename. */ }
  }
  const plain = /(?:^|;)\s*filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(disposition || "");
  return (plain?.[1] || plain?.[2])?.trim() || "retail-repair-report.xlsx";
};
const display = (value) => value == null || value === "" ? "—" : value;

function RepairLines({ lines }) {
  return <Box sx={{ overflowX: "auto", px: 2, pb: 2 }}>
    <Table size="small" aria-label="Repair invoice lines" sx={{ minWidth: 1050, bgcolor: "background.paper" }}>
      <TableHead><TableRow sx={{ bgcolor: "action.hover" }}>
        {["Item Code", "Item Name", "Quantity", "Item MOP", "Service Charge", "Item GST",
          "Service Charge GST", "Line GST", "Line Net Amount"].map((heading) =>
          <TableCell key={heading} align={heading === "Item Name" || heading === "Item Code" ? "left" : "right"}
            sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{heading}</TableCell>)}
      </TableRow></TableHead>
      <TableBody>{lines.length ? lines.map((line, index) => <TableRow key={`${line.itemCode || "line"}-${index}`}>
        <TableCell>{display(line.itemCode)}</TableCell>
        <TableCell>{display(line.itemName)}</TableCell>
        <TableCell align="right">{display(line.quantity)}</TableCell>
        <TableCell align="right">{money(line.itemMop)}</TableCell>
        <TableCell align="right">{money(line.serviceCharge)}</TableCell>
        <TableCell align="right">{money(line.itemGst)}</TableCell>
        <TableCell align="right">{money(line.serviceChargeGst)}</TableCell>
        <TableCell align="right">{money(line.lineGst)}</TableCell>
        <TableCell align="right">{money(line.lineNetAmount)}</TableCell>
      </TableRow>) : <TableRow><TableCell colSpan={9}>
        <Typography variant="body2" color="text.secondary">No invoice lines were returned.</Typography>
      </TableCell></TableRow>}</TableBody>
    </Table>
  </Box>;
}

export default function RetailRepairReport() {
  const [options, setOptions] = useState(null);
  const [filters, setFilters] = useState(emptyFilters);
  const [applied, setApplied] = useState(null);
  const [page, setPage] = useState(0);
  const [report, setReport] = useState(null);
  const [loadingFilters, setLoadingFilters] = useState(true);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");
  const [expanded, setExpanded] = useState(() => new Set());

  const stores = useMemo(() => storesFrom(options), [options]);
  const canSelectAll = options?.canSelectAllInScope === true;
  const singleStoreScope = stores.length === 1 && !canSelectAll;
  const storeLocked = singleStoreScope || stores.length === 0;
  const scopeContractMissing = Boolean(options && typeof options.canSelectAllInScope !== "boolean");

  useEffect(() => {
    let active = true;
    request(`${base}/filters`).then((response) => {
      if (!active) return;
      if (response?.status !== 200) {
        setError(warrantyError(response, "Unable to load report filters."));
        return;
      }
      const data = response.data || {};
      const availableStores = storesFrom(data);
      const today = data.today || data.currentDate || "";
      const canAll = data.canSelectAllInScope === true;
      // Pick an authorized default office when ALL is unavailable (or the scope
      // response has not provided the ALL permission flag). Never infer ALL.
      const defaultStoreId = canAll ? "ALL" : availableStores[0]?.storeId || "";
      const initial = { storeId: defaultStoreId, fromDate: today, toDate: today };
      setOptions(data);
      setFilters(initial);
      if (defaultStoreId) setApplied(initial);
    }).catch((requestError) => {
      if (active) setError(warrantyError(requestError, "Unable to load report filters."));
    }).finally(() => { if (active) setLoadingFilters(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!applied) return undefined;
    let active = true;
    setLoading(true);
    setError("");
    setReport(null);
    const params = new URLSearchParams({
      storeId: applied.storeId,
      fromDate: applied.fromDate,
      toDate: applied.toDate,
      page: String(page),
      size: String(pageSize),
    });
    request(`${base}?${params.toString()}`).then((response) => {
      if (!active) return;
      if (response?.status === 200) setReport(response.data);
      else setError(warrantyError(response, "Unable to load the Retail Repair report."));
    }).catch((requestError) => {
      if (active) setError(warrantyError(requestError, "Unable to load the Retail Repair report."));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [applied, page]);

  const submit = (event) => {
    event.preventDefault();
    if (!filters.storeId || !filters.fromDate || !filters.toDate) {
      setError("Select a store and enter both dates.");
      return;
    }
    if (filters.toDate < filters.fromDate) {
      setError("To date must be on or after From date.");
      return;
    }
    setError("");
    setExportError("");
    setExpanded(new Set());
    setPage(0);
    setApplied({ ...filters });
  };

  const download = async () => {
    if (!applied || exporting) return;
    setExporting(true);
    setExportError("");
    const params = new URLSearchParams({
      storeId: applied.storeId,
      fromDate: applied.fromDate,
      toDate: applied.toDate,
    });
    try {
      const response = await request(`${base}/export?${params.toString()}`, "blob");
      if (response?.status !== 200 || !(response.data instanceof Blob)) {
        setExportError(warrantyError(response, "Unable to download the Retail Repair report."));
        return;
      }
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = filenameFrom(response.headers?.["content-disposition"]);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (requestError) {
      setExportError(warrantyError(requestError, "Unable to download the Retail Repair report."));
    } finally {
      setExporting(false);
    }
  };

  const rows = report?.content || [];
  const currentPage = Number(report?.page ?? page);
  const totalPages = Number(report?.totalPages ?? 0);
  const toggleExpanded = (posNo) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(posNo)) next.delete(posNo);
    else next.add(posNo);
    return next;
  });
  const tableHeaders = ["POS No.", "Store Name", "Posting Date", "Original POS No.", "Original Device",
    "Original MOP", "Original Device GST", "Invoice Gross", "Invoice GST", "Invoice Net", "Lines"];

  return <Stack spacing={2} sx={{ p: { xs: 1.5, md: 2 } }}>
    <Title title="Retail Repair Report" />
    <Box component="form" onSubmit={submit} sx={{
      display: "grid",
      gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "minmax(210px, 1.6fr) repeat(2, minmax(145px, 1fr)) auto auto" },
      gap: 1.5, alignItems: "start",
    }}>
      <TextField select required size="small" label="Store" value={filters.storeId} disabled={loadingFilters || storeLocked}
        helperText={options?.regionName || options?.scopeName || undefined}
        onChange={(event) => setFilters((current) => ({ ...current, storeId: event.target.value }))}>
        {canSelectAll && <MenuItem value="ALL">ALL</MenuItem>}
        {stores.map((store) => <MenuItem key={store.storeId} value={store.storeId}>{store.storeName}</MenuItem>)}
      </TextField>
      <TextField required type="date" label="From Date" size="small" value={filters.fromDate}
        InputLabelProps={{ shrink: true }} disabled={loadingFilters}
        onChange={(event) => setFilters((current) => ({ ...current, fromDate: event.target.value }))} />
      <TextField required type="date" label="To Date" size="small" value={filters.toDate}
        InputLabelProps={{ shrink: true }} disabled={loadingFilters}
        onChange={(event) => setFilters((current) => ({ ...current, toDate: event.target.value }))} />
      <Button type="submit" variant="contained" disabled={loadingFilters || loading || !filters.storeId}>Apply / Search</Button>
      <Box sx={{ display: "flex", justifyContent: "flex-end", justifySelf: { lg: "end" } }}>
        <Tooltip title="Download Excel">
          <span><IconButton aria-label="Download Excel" color="success" disabled={!applied || loadingFilters || loading || exporting}
            onClick={download}>
            {exporting ? <CircularProgress size={22} /> : <FileDownloadIcon />}
          </IconButton></span>
        </Tooltip>
      </Box>
    </Box>
    {scopeContractMissing && <Alert severity="warning">
      Report filters must include the backend canSelectAllInScope flag before the UI can offer ALL within your authorized scope.
    </Alert>}
    {options && stores.length === 0 && <Alert severity="info">No offices are available in your report scope.</Alert>}
    {error && <Alert severity="error">{error}</Alert>}
    {exportError && <Alert severity="error">{exportError}</Alert>}
    {(loadingFilters || loading || exporting) && <LinearProgress aria-label={exporting ? "Downloading Retail Repair report" : "Loading Retail Repair report"} />}
    {report && <>
      {rows.length ? <Box sx={{ overflowX: "auto", border: 1, borderColor: "divider", borderRadius: 1 }}>
        <Table size="small" aria-label="Retail Repair Report" sx={{ minWidth: 1320 }}>
          <TableHead><TableRow sx={{ bgcolor: "action.hover" }}>
            {tableHeaders.map((heading) => <TableCell key={heading} align={heading.includes("MOP") || heading.includes("GST")
              || heading.includes("Gross") || heading.includes("Net") ? "right" : "left"}
              sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>{heading}</TableCell>)}
          </TableRow></TableHead>
          <TableBody>{rows.map((row, index) => {
            const posNo = row.posNo ?? row.posNumber ?? `repair-${index}`;
            const isExpanded = expanded.has(posNo);
            const device = row.originalDevice;
            const deviceCode = row.originalItemCode ?? row.originalDeviceItemCode ?? row.originalDeviceCode
              ?? (typeof device === "object" ? device.itemCode ?? device.itemNumber : null);
            const deviceName = row.originalItemName ?? row.originalDeviceItemName ?? row.originalDeviceName
              ?? (typeof device === "object" ? device.itemName ?? device.description : null);
            const originalDevice = [deviceCode, deviceName].filter(Boolean).join(" — ")
              || (typeof device === "string" ? device : "—");
            return <React.Fragment key={posNo}>
              <TableRow hover>
                <TableCell>{display(posNo)}</TableCell>
                <TableCell>{display(row.storeName)}</TableCell>
                <TableCell>{dateDisplay(row.postingDate)}</TableCell>
                <TableCell>{display(row.originalPosNo)}</TableCell>
                <TableCell>{display(originalDevice)}</TableCell>
                <TableCell align="right">{money(row.originalMop)}</TableCell>
                <TableCell align="right">{money(row.originalDeviceGst)}</TableCell>
                <TableCell align="right">{money(row.invoiceGross)}</TableCell>
                <TableCell align="right">{money(row.invoiceGst)}</TableCell>
                <TableCell align="right">{money(row.invoiceNet)}</TableCell>
                <TableCell align="center">
                  <Tooltip title={isExpanded ? "Hide invoice lines" : "View invoice lines"}>
                    <IconButton aria-label={`${isExpanded ? "Hide" : "View"} invoice lines for ${posNo}`}
                      size="small" onClick={() => toggleExpanded(posNo)}>
                      {isExpanded ? <KeyboardArrowUpIcon /> : <KeyboardArrowDownIcon />}
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
              <TableRow><TableCell colSpan={tableHeaders.length} sx={{ p: 0, borderBottom: isExpanded ? undefined : 0 }}>
                <Collapse in={isExpanded} timeout="auto" unmountOnExit>
                  <Box sx={{ py: 1.5 }}>
                    <Typography variant="subtitle2" sx={{ px: 2, pb: 1 }}>Invoice Lines — {display(posNo)}</Typography>
                    <RepairLines lines={Array.isArray(row.invoiceLines) ? row.invoiceLines : []} />
                  </Box>
                </Collapse>
              </TableCell></TableRow>
            </React.Fragment>;
          })}</TableBody>
        </Table>
      </Box> : <Alert severity="info">No Retail Repair invoices match these filters.</Alert>}
      {totalPages > 1 && <Pagination count={totalPages} page={currentPage + 1}
        onChange={(_, nextPage) => setPage(nextPage - 1)} />}
    </>}
  </Stack>;
}
