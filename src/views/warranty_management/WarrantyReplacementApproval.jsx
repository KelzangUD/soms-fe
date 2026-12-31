import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Paper,
  IconButton, MenuItem, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  TextField, Tooltip, Typography,
} from "@mui/material";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { Link } from "react-router-dom";
import { CustomDataTable } from "../../component/common";
import { Title } from "../../ui";
import { canViewWarrantyReport, hasPagePermission } from "../../util/PermissionUtil";
import {
  warrantyError, warrantyReplacementService as api,
} from "../../services/warrantyReplacementService";

const statusLabel = (status) => status?.replace(/_/g, " ");
const previewTypes = { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" };

function ReadOnlyFields({ label, fields, children }) {
  return (
    <Box role="group" aria-label={label} sx={{
      display: "grid", gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
      gap: 1.5, p: 2, border: 1, borderColor: "divider", borderRadius: 1,
    }}>
      {fields.map(([field, value, fullWidth]) => (
        <TextField key={field} label={field} value={value ?? "—"} size="small" fullWidth
          multiline={Boolean(fullWidth)} InputProps={{ readOnly: true }}
          sx={fullWidth ? { gridColumn: "1 / -1" } : undefined} />
      ))}
      {children}
    </Box>
  );
}
const exchangeStatuses = ["EXCHANGE_QUEUED", "EXCHANGE_PROCESSING", "EXCHANGE_RECONCILE", "EXCHANGE_COMPLETED", "SALES_RETURN_FAILED", "SALES_RETURN_CREATED"];
const approvalStatuses = ["PENDING_RM", "PENDING_GM", "APPROVED", "REJECTED", "RETURNED_FOR_CORRECTION", ...exchangeStatuses];
const statusColumn = { field: "status", headerName: "Status", width: 205, valueFormatter: ({ value }) => statusLabel(value) };
const columns = [
  { field: "requestNo", headerName: "Request No.", width: 170 },
  { field: "originalPosNo", headerName: "Original POS", width: 145 },
  { field: "serialNumber", headerName: "Serial Number", width: 150 },
  { field: "itemDescription", headerName: "Item", minWidth: 160, flex: 1 },
  { field: "storeName", headerName: "Store", width: 145 },
  statusColumn,
];
const approvalColumns = [
  { field: "requestNo", headerName: "Request No.", minWidth: 170, flex: 1 },
  { field: "itemNumber", headerName: "Item Number", width: 130 },
  { field: "itemDescription", headerName: "Item", minWidth: 180, flex: 1.5 },
  { field: "submittedAt", headerName: "Submitted At", width: 180,
    valueFormatter: ({ value }) => value?.replace("T", " ").slice(0, 16) },
  statusColumn,
];

export function WarrantyRequestList({ mode, title }) {
  const role = JSON.parse(localStorage.getItem("userDetails") || "null")?.roleName;
  const pending = role === "Regional Manager" ? "PENDING_RM" : "PENDING_GM";
  const approver = ["Regional Manager", "General Manager"].includes(role);
  const readOnlyOfficer = ["Marketing Officer", "Audit Officer"].includes(role);
  const canViewApprovals = approver || readOnlyOfficer;
  const paged = canViewApprovals && ["history", "fulfillment"].includes(mode);
  const [status, setStatus] = useState(mode === "fulfillment" ? exchangeStatuses[0] : pending);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [requestNumberFilter, setRequestNumberFilter] = useState("");
  const [totalPages, setTotalPages] = useState(0);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [detail, setDetail] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [remarks, setRemarks] = useState("");
  const [approvalRemarks, setApprovalRemarks] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const lock = useRef(false);
  const loadSequence = useRef(0);
  const canUpdate = !readOnlyOfficer && hasPagePermission(title, "Update");
  const canDecide = mode === "approval" && approver && canUpdate && detail?.status === pending;
  const isRegionalVerification = canDecide && role === "Regional Manager";
  let decisionNotice;
  if (detail && approver) {
    if (mode !== "approval" && detail.status === pending) {
      decisionNotice = "Open this request from Warranty Replacement Approval to record a decision.";
    } else if (mode === "approval" && detail.status !== pending) {
      decisionNotice = "This request is no longer pending at your approval stage.";
    } else if (mode === "approval" && !canUpdate) {
      decisionNotice = "Your role needs Update permission on Warranty Replacement Approval to record a decision.";
    }
  }
  const canCorrect = mode === "requests" && canUpdate && ["DRAFT", "RETURNED_FOR_CORRECTION"].includes(detail?.status);

  const load = useCallback(async () => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    const res = paged
      ? await api.getHistory({ status, page, size: 20, requestNo: requestNumberFilter })
      : mode === "approval" && canViewApprovals
        ? await api.getApprovalQueue(role)
        : await api.getMyRequests();
    if (sequence !== loadSequence.current) return;
    if (res?.status === 200) {
      const results = paged ? res.data.content : res.data;
      setRows((results || []).filter((row) => mode !== "fulfillment" || exchangeStatuses.includes(row.status)));
      setTotalPages(paged ? res.data.totalPages : 0);
    } else {
      setRows([]);
      setNotice({ severity: "error", message: warrantyError(res, "Unable to load warranty requests.") });
    }
    setLoading(false);
  }, [canViewApprovals, mode, page, paged, requestNumberFilter, role, status]);

  useEffect(() => { load(); }, [load]);

  const openDetails = async (requestNo) => {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setRejecting(false);
    setRemarks("");
    setApprovalRemarks("");
    setBusy(true);
    try {
      const res = await api.getById(requestNo);
      if (res?.status === 200) setDetail(res.data);
      else setNotice({ severity: "error", message: warrantyError(res, "Unable to open the request.") });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const mutate = async (operation) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await operation();
      if (res?.status === 200 && res.data?.success) {
        setDetail(null);
        const message = res.data.responseText || "Warranty request updated.";
        const summary = res.data.status ? ` ${res.data.requestNo}: ${statusLabel(res.data.status)}.` : "";
        setNotice({ severity: "success", message: message + summary });
        await load();
      } else {
        setError(warrantyError(res, "The update could not be confirmed. Refresh the request before retrying."));
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  const submitDecision = (action) => {
    if (!canDecide || detail.version == null || (action === "REJECT" && !remarks.trim())) return;
    return mutate(() => api.decide(detail.requestNo, {
      action,
      remarks: (action === "REJECT" ? remarks : approvalRemarks).trim(),
      version: detail.version,
    }));
  };

  const viewDocument = async (document) => {
    setDownloading(true);
    setError("");
    try {
      const res = await api.download(document.downloadUrl);
      if (res?.status !== 200 || !(res.data instanceof Blob)) {
        setError("Unable to open the attachment.");
        return;
      }
      const extension = document.documentName?.split(".").pop()?.toLowerCase();
      const previewType = Object.hasOwn(previewTypes, extension) ? previewTypes[extension] : null;
      const file = previewType ? new Blob([res.data], { type: previewType }) : res.data;
      const url = URL.createObjectURL(file);
      const revokeObjectUrl = URL.revokeObjectURL.bind(URL);
      const link = window.document.createElement("a");
      link.href = url;
      if (previewType) {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      } else {
        link.download = document.documentName || "attachment";
      }
      window.document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => revokeObjectUrl(url), 60000);
    } catch {
      setError("Unable to open the attachment.");
    } finally {
      setDownloading(false);
    }
  };

  const saveCorrection = async () => {
    const { requestNo, version, reason, warrantyStatus, warrantyType, replacementSerialNumber } = detail;
    const saved = await api.update(requestNo, { version, reason, warrantyStatus, warrantyType, replacementSerialNumber });
    if (saved?.status !== 200 || !saved.data?.success) return saved;
    const refreshed = await api.getById(requestNo);
    if (refreshed?.status !== 200) return refreshed;
    setDetail(refreshed.data);
    return api.submit(requestNo, refreshed.data.version);
  };

  if (mode === "approval" && !canViewApprovals) {
    return <Alert severity="warning">You do not have access to the warranty approval queue.</Alert>;
  }

  return (
    <Box sx={{ p: 2 }}>
      <Title title={title} />
      <Stack spacing={2} sx={{ mt: 2 }}>
        {mode === "requests" && canViewWarrantyReport() && (
          <Button component={Link} to="/home/warranty-management/warranty-report" sx={{ alignSelf: "flex-start" }}>
            Open Warranty Report
          </Button>
        )}
        {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.message}</Alert>}
        {mode === "fulfillment" && (
          <Button variant="outlined" disabled={loading || busy} onClick={load} sx={{ alignSelf: "flex-start" }}>
            Refresh Exchange Status
          </Button>
        )}
        {paged && (
          <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1}
            onSubmit={(event) => {
              event.preventDefault();
              setPage(0);
              setRequestNumberFilter(search.trim());
            }}>
            <TextField select label="Status" size="small" value={status} sx={{ minWidth: 220 }}
              onChange={(event) => { setPage(0); setStatus(event.target.value); }}>
              {(mode === "fulfillment" ? exchangeStatuses : approvalStatuses).map((value) => (
                <MenuItem key={value} value={value}>{statusLabel(value)}</MenuItem>
              ))}
            </TextField>
            <TextField label="Request Number" size="small" value={search}
              onChange={(event) => setSearch(event.target.value)} />
            <Button type="submit" variant="outlined" disabled={loading}>Search</Button>
          </Stack>
        )}
        {loading && <Typography role="status">Loading warranty requests…</Typography>}
        <CustomDataTable pageSize={paged ? 20 : 10} rows={rows.map((row) => ({ ...row, id: row.requestNo }))} cols={[
          ...(mode === "approval" ? approvalColumns : columns),
          { field: "details", headerName: "Action", width: 120, sortable: false,
            renderCell: ({ row }) => (
              <Tooltip title="View details">
                <span>
                  <IconButton aria-label="View details" size="small" color="primary" disabled={busy || loading}
                    onClick={() => openDetails(row.requestNo)}>
                    <VisibilityIcon fontSize="inherit" />
                  </IconButton>
                </span>
              </Tooltip>
            ) },
        ]} />
        {paged && totalPages > 1 && (
          <Stack direction="row" alignItems="center" spacing={1}>
            <Button disabled={loading || page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Typography>Page {page + 1} of {totalPages}</Typography>
            <Button disabled={loading || page + 1 >= totalPages} onClick={() => setPage(page + 1)}>Next</Button>
          </Stack>
        )}
      </Stack>
      {detail && (
        <Dialog open fullWidth maxWidth="md" aria-labelledby="warranty-request-title"
          onClose={() => { if (!lock.current && !downloading) setDetail(null); }}>
          <DialogTitle id="warranty-request-title" sx={{ bgcolor: "primary.main", color: "primary.contrastText" }}>
            Warranty Request {detail.requestNo}
          </DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2}>
              {error && <Alert severity="error">{error}</Alert>}
              {decisionNotice && <Alert severity="info">{decisionNotice}</Alert>}
              <Stack component="section" spacing={1.5}>
                <Title title="Request Details" />
                <ReadOnlyFields label="Warranty request details" fields={[
                  ["Request number", detail.requestNo], ["Status", statusLabel(detail.status)],
                  ["Submitted by", detail.submittedBy], ["Submitted at", detail.submittedAt],
                  ["Original POS", detail.originalPosNo], ["Original serial", detail.serialNumber],
                  ["Original item code", detail.itemNumber ?? "—"], ["Original item name", detail.itemDescription ?? "—"],
                  ["Original sale date", detail.originalSaleDate], ["Store", detail.storeName],
                  ["Customer", detail.customerName], ["Customer number", detail.customerNumber],
                  ["Customer mobile", detail.customerMobileNumber],
                  ["Warranty status", statusLabel(detail.warrantyStatus)], ["Warranty type", detail.warrantyType],
                ].filter(([, value]) => value != null && value !== "")} />
              </Stack>
              <Stack component="section" spacing={1.5}>
                <Title title="Replacement Details" />
                <ReadOnlyFields label="Replacement details" fields={[
                  ["Replacement item code", detail.replacementItemNumber ?? "—"],
                  ["Replacement item name", detail.replacementItemDescription ?? "—"],
                  ["Replacement POS", detail.replacementPosNo],
                  ["Sales return reference", detail.salesReturnNo],
                ].filter(([, value]) => value != null && value !== "")}>
                  <TextField label="Replacement Serial Number" value={detail.replacementSerialNumber || ""}
                    disabled={busy && canCorrect} size="small" fullWidth inputProps={{ maxLength: 100 }}
                    InputProps={{ readOnly: !canCorrect }}
                    onChange={(event) => setDetail({
                      ...detail, replacementSerialNumber: event.target.value,
                      replacementItemNumber: null, replacementItemDescription: null,
                    })} />
                </ReadOnlyFields>
              </Stack>
              <Stack component="section" spacing={1.5}>
                <Title title="Remarks" />
                <TextField label="Reason" value={detail.reason || ""} disabled={busy && canCorrect}
                  size="small" fullWidth multiline minRows={2} inputProps={{ maxLength: 200 }}
                  InputProps={{ readOnly: !canCorrect }}
                  onChange={(event) => setDetail({ ...detail, reason: event.target.value })} />
                {detail.actions?.length > 0 && (
                  <>
                    <Typography variant="subtitle1" fontWeight={600}>Approval History</Typography>
                    <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 2, overflowX: "auto" }}>
                      <Table size="small" aria-label="Approval history" sx={{ minWidth: 620 }}>
                        <TableHead sx={{ bgcolor: "action.hover" }}>
                          <TableRow>
                            {["User Code", "Role", "Action", "Action Date", "Remarks"].map((heading) => (
                              <TableCell key={heading} sx={{ fontWeight: 700, whiteSpace: "nowrap" }}>
                                {heading}
                              </TableCell>
                            ))}
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {detail.actions.map((entry, index) => (
                            <TableRow key={`${entry.actionDate || "action"}-${index}`} hover>
                              <TableCell sx={{ whiteSpace: "nowrap", fontWeight: 500 }}>
                                {entry.userCode || "—"}
                              </TableCell>
                              <TableCell>
                                {entry.role || "—"}
                              </TableCell>
                              <TableCell>
                                <Chip size="small" variant="outlined" label={statusLabel(entry.action) || "—"} />
                              </TableCell>
                              <TableCell sx={{ whiteSpace: "nowrap" }}>{entry.actionDate || "—"}</TableCell>
                              <TableCell sx={{ whiteSpace: "pre-wrap", minWidth: 220, maxWidth: 440 }}>
                                {entry.remarks || "—"}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </TableContainer>
                  </>
                )}
              </Stack>
              {detail.documents?.length > 0 && (
                <Stack spacing={1.5}>
                  <Typography variant="subtitle1">Documents</Typography>
                  {detail.documents.map((document, index) => (
                    <Stack key={document.downloadUrl || index} direction="row" spacing={1}
                      alignItems="center" justifyContent="space-between">
                      <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
                        {document.documentName || "Attachment"}
                      </Typography>
                      <Button size="small" aria-label={`View ${document.documentName || "attachment"}`}
                        disabled={!document.downloadUrl || downloading || busy}
                        onClick={() => viewDocument(document)}>View</Button>
                    </Stack>
                  ))}
                </Stack>
              )}
              {canDecide && !rejecting && (
                <TextField label={isRegionalVerification ? "Verification Remarks (optional)" : "Approval Remarks (optional)"}
                  multiline minRows={2} value={approvalRemarks} disabled={busy} inputProps={{ maxLength: 2000 }}
                  onChange={(event) => setApprovalRemarks(event.target.value)} />
              )}
              {canDecide && rejecting && (
                <TextField autoFocus label="Rejection Reason" required multiline minRows={3}
                  value={remarks} disabled={busy} inputProps={{ maxLength: 2000 }}
                  helperText="The requester will see this reason in the approval history."
                  onChange={(event) => setRemarks(event.target.value)} />
              )}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button disabled={busy || downloading} onClick={() => setDetail(null)}>Close</Button>
            {canCorrect && (
              <Button variant="contained" disabled={busy || !detail.reason?.trim()}
                onClick={() => mutate(saveCorrection)}>Save and Resubmit</Button>
            )}
            {canDecide && !rejecting && (
              <>
                <Button color="error" disabled={busy || downloading || detail.version == null}
                  onClick={() => { setError(""); setRejecting(true); }}>Reject</Button>
                <Button variant="contained" disabled={busy || downloading || detail.version == null}
                  onClick={() => submitDecision("APPROVE")}>
                  {busy ? "Submitting…" : isRegionalVerification ? "Verify" : "Approved"}
                </Button>
              </>
            )}
            {canDecide && rejecting && (
              <>
                <Button disabled={busy} onClick={() => { setRejecting(false); setError(""); }}>Back</Button>
                <Button color="error" variant="contained" disabled={busy || downloading || !remarks.trim()}
                  onClick={() => submitDecision("REJECT")}>{busy ? "Submitting…" : "Confirm Rejection"}</Button>
              </>
            )}
          </DialogActions>
        </Dialog>
      )}
    </Box>
  );
}

export default function WarrantyReplacementApproval() {
  return <WarrantyRequestList mode="approval" title="Warranty Replacement Approval" />;
}
