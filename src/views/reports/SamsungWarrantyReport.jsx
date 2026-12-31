import { hasPagePermission } from "../../util/PermissionUtil";
import React, { useState, useEffect, useRef } from "react";
import {
  Autocomplete,
  Box,
  Grid,
  Button,
  IconButton,
  FormControl,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  Alert,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableFooter,
  TableHead,
  TableRow,
  Tooltip,
} from "@mui/material";
import { jwtDecode } from "jwt-decode";
import { useNavigate } from "react-router-dom";
import FindReplaceIcon from "@mui/icons-material/FindReplace";
import BuildIcon from "@mui/icons-material/Build";
import { CustomDataTable, PrintSection } from "../../component/common/index";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import dayjs from "dayjs";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import Route from "../../routes/Route";
import { exportToExcel } from "react-json-to-excel";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { useReactToPrint } from "react-to-print";
import { useCommon } from "../../contexts/CommonContext";
import { LoaderDialog, Notification, Title } from "../../ui/index";
import { dateFormatterTwo } from "../../util/CommonUtil";
import {
  isWarrantyAttachmentAllowed, warrantyAttachmentAccept, warrantyAttachmentTypeError,
  warrantyReplacementService as warrantyApi,
} from "../../services/warrantyReplacementService";

const requesterRoles = [
  "Contact Center CCE", "CC Executive Region", "CC Executive Extension", "Regional Accountant",
];

const canRequestReplacement = (token, cachedRole) => {
  if (!token) return false;
  let roles;
  try {
    roles = jwtDecode(token).roles;
  } catch {
    return false;
  }
  return (Array.isArray(roles) ? roles : [cachedRole])
    .some((role) => requesterRoles.includes(role));
};

const SamsungWarrantyReport = () => {
  const navigate = useNavigate();
  const { regionsOrExtensions } = useCommon();
  const access_token = localStorage.getItem("access_token");
  const userDetails = JSON.parse(localStorage.getItem("userDetails"));
  const contentRef = useRef(null);
  const reactToPrintFn = useReactToPrint({ contentRef });
  const [printData, setPrintData] = useState([]);
  const [reports, setReports] = useState([]);
  const [params, setParams] = useState({
    extension: userDetails?.regionName,
    fromDate: dateFormatterTwo(new Date()),
    toDate: dateFormatterTwo(new Date()),
    posNo: "",
    serialNo: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [showNotification, setShowNotification] = useState(false);
  const [notificationMessage, setNotificationMessage] = useState("");
  const [severity, setSeverity] = useState("info");
  const [replacementSource, setReplacementSource] = useState(null);
  const [attachments, setAttachments] = useState([]);
  const [attachmentError, setAttachmentError] = useState("");
  const [application, setApplication] = useState({ reason: "", warrantyType: "", replacementSerialNumber: "" });
  const [submission, setSubmission] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [replacementLookup, setReplacementLookup] = useState(null);
  const replacementSerial = application.replacementSerialNumber.trim();
  const originalSerial = replacementSource?.serialNumber;
  const matchedReplacement = replacementLookup?.serial === replacementSerial ? replacementLookup : null;
  const lookupValid = Boolean(matchedReplacement?.itemNo && replacementSerial.toLowerCase() !== String(originalSerial ?? "").toLowerCase());

  useEffect(() => {
    setReplacementLookup(null);
    if (!originalSerial || !replacementSerial) return;
    if (replacementSerial.toLowerCase() === String(originalSerial).toLowerCase()) {
      setReplacementLookup({ serial: replacementSerial, error: "Enter a different serial number from the original sale." });
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const query = new URLSearchParams({ warrantyReplacement: "true", serialNo: replacementSerial });
      const res = await Route("GET", "/SalesOrder/FetchBySerialNo?" + query, access_token, null, null);
      if (cancelled) return;
      if (res?.status === 200 && res.data?.available === "Y" && res.data?.itemNo) {
        setReplacementLookup({ serial: replacementSerial, itemNo: res.data.itemNo, description: res.data.description });
      } else {
        const error = res?.status === 200
          ? "This serial number is not on hand at your assigned stock location."
          : res?.response?.data?.message || "Unable to verify the replacement serial number.";
        setReplacementLookup({ serial: replacementSerial, error });
      }
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [access_token, originalSerial, replacementSerial]);
  const submitLock = useRef(false);
  const sourceLock = useRef(false);
  const canStartWarrantyAction = canRequestReplacement(access_token, userDetails?.roleName);
  const canStartRepair = hasPagePermission("Warranty Repair", "View") && hasPagePermission("Warranty Repair", "Create");
  const isWarrantyValid = (value) => value === true || value === 1 ||
    ["true", "yes", "y", "1", "active", "valid"].includes(String(value ?? "").trim().toLowerCase());
  const fetchReplacementSource = async (row) => {
    if (sourceLock.current) return;
    sourceLock.current = true;
    setIsLoading(true);
    try {
      const res = await warrantyApi.source(row.serial_number);
      if (res?.status === 200 && res.data?.serialNumber) {
        setAttachments([]);
        setAttachmentError("");
        setApplication({ reason: "", warrantyType: isWarrantyValid(row.warranty) ? "DEVICE" : "BATTERY", replacementSerialNumber: "" });
        setSubmission(null);
        setReplacementSource({ ...res.data, warranty: row.warranty, batteryWarranty: row.battery_warranty });
      } else {
        setNotificationMessage(res?.response?.data?.message || "Unable to fetch the sold device details.");
        setSeverity("error");
        setShowNotification(true);
      }
    } finally {
      sourceLock.current = false;
      setIsLoading(false);
    }
  };
  const addAttachments = (event) => {
    const selected = Array.from(event.target.files);
    event.target.value = "";
    const files = [...attachments, ...selected];
    if (files.some((file) => !isWarrantyAttachmentAllowed(file))) {
      setAttachmentError(warrantyAttachmentTypeError);
      return;
    }
    if (files.some((file) => !file.size || file.name.length > 255)) {
      setAttachmentError("Select non-empty files with names of at most 255 characters.");
      return;
    }
    if (files.reduce((total, file) => total + file.size, 0) >= 10 * 1024 * 1024) {
      setAttachmentError("The combined attachment size must be under 10 MB.");
      return;
    }
    setAttachmentError("");
    setAttachments(files);
  };
  const submitReplacement = async () => {
    if (submitLock.current || submission?.success || submission?.unknown || (replacementSerial && !lookupValid)) return;
    submitLock.current = true;
    setSubmitting(true);
    setSubmission(null);
    try {
      const res = await warrantyApi.create({
        serialNumber: replacementSource.serialNumber,
        reason: application.reason.trim(),
        warrantyStatus: "IN_WARRANTY",
        warrantyType: application.warrantyType,
        replacementSerialNumber: application.replacementSerialNumber.trim() || null,
      }, attachments);
      if (res?.status >= 200 && res.status < 300 && res.data?.success) {
        setSubmission({ success: true, data: res.data });
      } else if (res?.status >= 200 && res.status < 300) {
        setSubmission({ message: res.data?.responseText || "The application could not be submitted." });
      } else if (res?.response) {
        setSubmission({ message: res.response.data?.message || "The application could not be submitted.", fields: res.response.data?.fieldErrors, reference: res.response.data?.errorReference });
      } else {
        setSubmission({ unknown: true, message: "The response was not received. Check your request history before submitting again; the application may have been received." });
      }
    } catch {
      setSubmission({ unknown: true, message: "The response was not received. Check your request history before submitting again; the application may have been received." });
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };
  const samsung_warranty_columns = [
    { field: "sl", headerName: "Sl.No", width: 40 },
    { field: "pos_no", headerName: "POS No", width: 140 },
    { field: "posting_date", headerName: "Posting Date", width: 100 },
    {
      field: "customer_name",
      headerName: "Customer Name",
      width: 250,
    },
    { field: "store_name", headerName: "Store Name", width: 250 },
    { field: "mobile_number", headerName: "Mobile Number", width: 110 },
    {
      field: "region_name",
      headerName: "Region Name",
      width: 100,
    },
    {
      field: "bank_account_number",
      headerName: "Bank Account",
      width: 300,
    },
    { field: "payment_type", headerName: "Payment Type", width: 100 },
    { field: "cheque_number", headerName: "Cheque Number", width: 110 },
    { field: "cheque_date", headerName: "Cheque Date", width: 100 },
    { field: "payment_amount", headerName: "Payment Amount", width: 120 },
    { field: "serial_number", headerName: "Serial Number", width: 130 },
    { field: "created_by", headerName: "Created User", width: 200 },
    { field: "warranty", headerName: "Warranty", width: 80 },
    { field: "battery_warranty", headerName: "Battery Warranty", width: 120 },
    {
      field: "replace",
      headerName: "Replace",
      width: 90,
      renderCell: ({ row }) => {
        let unavailableReason;
        if (!canStartWarrantyAction) unavailableReason = "Only CCE, CC, and Regional Accountant accounts can start a replacement.";
        else if (!String(row.serial_number ?? "").trim()) unavailableReason = "This sale has no serial number.";
        else if (!isWarrantyValid(row.warranty) && !isWarrantyValid(row.battery_warranty)) {
          unavailableReason = "Neither warranty is valid for this device.";
        }
        return (
          <Tooltip title={unavailableReason || "Start warranty replacement"}>
            <span>
              <IconButton aria-label="Start warranty replacement" color="primary"
                disabled={Boolean(unavailableReason)} onClick={() => fetchReplacementSource(row)}>
                <FindReplaceIcon fontSize="inherit" />
              </IconButton>
            </span>
          </Tooltip>
        );
      },
    },
    {
      field: "repair",
      headerName: "Repair",
      width: 70,
      renderCell: ({ row }) => (
        <Tooltip title={canStartRepair ? "Open Sales Order for repair" : "Warranty Repair View and Create permissions are required."}>
          <span>
            <IconButton aria-label="Open Sales Order for repair" color="primary"
              disabled={!canStartRepair || !row.serial_number || !row.pos_no} onClick={() => {
                const query = new URLSearchParams({ serialNumber: row.serial_number, originalPosNo: row.pos_no });
                navigate("/home/warranty-management/warranty-repair?" + query);
              }}>
              <BuildIcon fontSize="inherit" />
            </IconButton>
          </span>
        </Tooltip>
      ),
    },
  ];
  const fetchSamsungWarrantyReport = async () => {
    setIsLoading(true);
    try {
      const res = await Route(
        "GET",
        `/Report/samsungWarranty?extension=${params?.extension}&fromDate=${params?.fromDate}&toDate=${params?.toDate}&posNo=${params?.posNo}&serialNo=${params?.serialNo}`,
        access_token,
        null,
        null
      );
      if (res?.status === 200) {
        setReports(
          res?.data?.map((item, index) => ({
            id: index,
            sl: index + 1,
            pos_no: item?.pos_No,
            posting_date: item?.posting_date,
            customer_name: item?.customer_NAME,
            store_name: item?.store_name,
            mobile_number: item?.mobile_NUMBER,
            region_name: item?.region_NAME,
            bank_account_number: item?.bank_ACCOUNT_NUMBER,
            payment_type: item?.payment_TYPE,
            cheque_number: item?.cheque_NUMBER,
            cheque_date: item?.cheque_DATE,
            payment_amount: item?.payment_AMOUNT,
            serial_number: item?.serial_NUMBER,
            created_by: item?.created_by,
            warranty: item?.warranty,
            battery_warranty: item?.battery_Warranty,
          }))
        );
        setPrintData(
          res?.data?.map((item, index) => ({
            sl: index + 1,
            "POS No": item?.pos_No,
            "Posting Date": item?.posting_date,
            "Customer Name": item?.customer_NAME,
            "Store Name": item?.store_name,
            "Mobile Number": item?.mobile_NUMBER,
            "Region Name": item?.region_NAME,
            "Bank Account Number": item?.bank_ACCOUNT_NUMBER,
            "Payment Type": item?.payment_TYPE,
            "Cheque Number": item?.cheque_NUMBER,
            "Cheque Date": item?.cheque_DATE,
            "Payment Amount": item?.payment_AMOUNT,
            "Serial Number": item?.serial_NUMBER,
            "Created By": item?.created_by,
            Warranty: item?.warranty,
            "Battery Warranty": item?.battery_Warranty,
          }))
        );
      }
    } catch (err) {
      setNotificationMessage("Error Fetching Report");
      setSeverity("error");
      setShowNotification(true);
    } finally {
      setIsLoading(false);
    }
  };
  useEffect(() => {
    fetchSamsungWarrantyReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const regionOrExtensionHandle = (e, value) => {
    setParams((prev) => ({
      ...prev,
      extension: value?.id,
    }));
  };
  const fromDateHandle = (e) => {
    setParams((prev) => ({
      ...prev,
      fromDate: dateFormatterTwo(e?.$d),
    }));
  };
  const toDateHandle = (e) => {
    setParams((prev) => ({
      ...prev,
      toDate: dateFormatterTwo(e?.$d),
    }));
  };
  const posNoHandle = (e) => {
    setParams((prev) => ({
      ...prev,
      posNo: e?.target?.value,
    }));
  };
  const serialNoHandle = (e) => {
    setParams((prev) => ({
      ...prev,
      serialNo: e?.target?.value,
    }));
  };
  const exportJsonToPdfHandle = () => {
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "pt",
      format: "a4",
    });
    autoTable(doc, {
      head: [
        [
          "sl",
          "POS No",
          "Posting Date",
          "Customer Name",
          "Store Name",
          "Mobile Number",
          "Region Name",
          "Bank Account Number",
          "Payment Type",
          "Cheque Number",
          "Cheque Date",
          "Payment Amount",
          "Serial Number",
          "Created By",
          "Warranty",
          "Battery Warranty",
        ],
      ],
      body: printData?.map((item) => [
        item?.sl,
        item?.["POS No"],
        item?.["Posting Date"],
        item?.["Customer Name"],
        item?.["Store Name"],
        item?.["Mobile Number"],
        item?.["Region Name"],
        item?.["Bank Account Number"],
        item?.["Payment Type"],
        item?.["Cheque Number"],
        item?.["Cheque Date"],
        item?.["Payment Amount"],
        item?.["Serial Number"],
        item?.["Created By"],
        item?.Warranty,
        item?.["Battery Warranty"],
      ]),
      styles: {
        fontSize: 6,
        cellPadding: 5,
        overflow: "linebreak",
      },
      didDrawPage: (data) => {
        doc.setFontSize(12);
        doc.text("Warranty Report", data.settings.margin.left, 30);
      },
    });
    doc.save("Warranty Report");
  };

  return (
    <>
      <Box sx={{ flexGrow: 1 }}>
        <Grid container spacing={4} alignItems="center" sx={{ px: 2 }}>
          <Grid
            item
            xs={12}
            sx={{ display: "flex", justifyContent: "space-between" }}
          >
            <Box sx={{ width: "100%" }}>
              <Grid container spacing={2} alignItems="center">
                <Grid item container spacing={1} alignItems="center">
                  <Grid item xs={2}>
                    <FormControl>
                      <LocalizationProvider dateAdapter={AdapterDayjs}>
                        <DatePicker
                          label="From Date"
                          value={dayjs(params?.fromDate)}
                          onChange={fromDateHandle}
                        />
                      </LocalizationProvider>
                    </FormControl>
                  </Grid>
                  <Grid item xs={2}>
                    <FormControl>
                      <LocalizationProvider dateAdapter={AdapterDayjs}>
                        <DatePicker
                          label="To Date"
                          value={dayjs(params?.toDate)}
                          onChange={toDateHandle}
                        />
                      </LocalizationProvider>
                    </FormControl>
                  </Grid>
                  <Grid item xs={3}>
                    <Autocomplete
                      disablePortal
                      options={[
                        // { label: "ALL", id: "ALL" },
                        ...(regionsOrExtensions?.map((item) => ({
                          label: item?.extensionName,
                          id: item?.id,
                        })) || []),
                      ]}
                      value={params?.extension}
                      onChange={regionOrExtensionHandle}
                      renderInput={(params) => (
                        <TextField {...params} label="Region/Extension" />
                      )}
                      disabled={
                        userDetails?.roleName === "Administrator" ||
                        ["General Manager", "Marketing Officer"].includes(userDetails?.roleName) ||
                        userDetails?.roleName === "Regional Manager" ||
                        userDetails?.roleName === "Regional Accountant"
                          ? false
                          : true
                      }
                    />
                  </Grid>
                  <Grid item xs={2}>
                    <TextField
                      label="Pos No"
                      name="pos_no"
                      value={params?.posNo}
                      onChange={posNoHandle}
                    />
                  </Grid>
                  <Grid item xs={2}>
                    <TextField
                      label="Serial No"
                      name="serial_no"
                      value={params?.serialNo}
                      onChange={serialNoHandle}
                    />
                  </Grid>
                  <Grid item xs={1}>
                    <Button
                      variant="contained"
                      onClick={fetchSamsungWarrantyReport}
                      fullWidth
                    >
                      Search
                    </Button>
                  </Grid>
                </Grid>
                <Grid
                  item
                  container
                  sx={{
                    display: "flex",
                    justifyContent: "flex-end",
                  }}
                >
                  <PrintSection
                    exportExcel={() =>
                      exportToExcel(printData, "Warranty_Report")
                    }
                    exportPdf={exportJsonToPdfHandle}
                    handlePrint={reactToPrintFn}
                  />
                </Grid>
                <Grid
                  item
                  container
                  alignItems="center"
                  xs={12}
                  ref={contentRef}
                >
                  <CustomDataTable
                    rows={reports}
                    cols={samsung_warranty_columns}
                  />
                </Grid>
              </Grid>
            </Box>
          </Grid>
        </Grid>
      </Box>
      {isLoading && <LoaderDialog open={isLoading} />}
      <Dialog open={Boolean(replacementSource)} onClose={() => { if (!submitting) setReplacementSource(null); }} fullWidth maxWidth="md">
        <DialogTitle>Warranty Replacement</DialogTitle>
        <DialogContent dividers>
          <Title title="Sale Details (Read Only)" />
          <Grid container spacing={2} sx={{ mt: 0, mb: 2 }}>
            {[
              ["POS No", replacementSource?.originalPosNo],
              ["Serial Number", replacementSource?.serialNumber],
              ["Item Number", replacementSource?.itemNumber],
              ["Item Description", replacementSource?.itemDescription],
              ["Store", replacementSource?.storeName || replacementSource?.storeId],
              ["Sale Date", replacementSource?.originalSaleDate],
              ["Sub Inventory", replacementSource?.subInventoryId],
              ["Locator", replacementSource?.locatorId],
              ["Warranty", replacementSource?.warranty],
              ["Battery Warranty", replacementSource?.batteryWarranty],
            ].map(([label, value]) => <Grid item xs={12} sm={6} key={label}><TextField fullWidth label={label} value={value ?? ""} InputProps={{ readOnly: true }} /></Grid>)}
            <Grid item xs={12}>
              <TableContainer component={Paper} variant="outlined">
                <Table size="small" aria-label="Original payment details">
                  <TableHead>
                    <TableRow>
                      <TableCell>Payment Method</TableCell>
                      <TableCell align="right">Amount</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {replacementSource?.originalPayments?.length ? (
                      replacementSource.originalPayments.map(({ method, amount }, index) => (
                        <TableRow key={index}>
                          <TableCell>{method || "—"}</TableCell>
                          <TableCell align="right">{amount ?? "—"}</TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow><TableCell colSpan={2}>No payment details available.</TableCell></TableRow>
                    )}
                  </TableBody>
                  <TableFooter>
                    {[
                      ["GST Amount", replacementSource?.gstAmount],
                      ["Net Amount", replacementSource?.netAmount],
                    ].filter(([, amount]) => amount != null).map(([label, amount]) => (
                      <TableRow key={label}>
                        <TableCell component="th" scope="row">{label}</TableCell>
                        <TableCell align="right">{amount}</TableCell>
                      </TableRow>
                    ))}
                  </TableFooter>
                </Table>
              </TableContainer>
            </Grid>
          </Grid>
          <Title title="Replacement" />
          <Grid container spacing={2} sx={{ mt: 0 }}>
            <Grid item xs={12} sm={6}><TextField select fullWidth required label="Warranty Type" value={application.warrantyType} disabled={submitting || submission?.success || submission?.unknown} onChange={(e) => setApplication({ ...application, warrantyType: e.target.value })}>{isWarrantyValid(replacementSource?.warranty) && <MenuItem value="DEVICE">Device</MenuItem>}{isWarrantyValid(replacementSource?.batteryWarranty) && <MenuItem value="BATTERY">Battery</MenuItem>}</TextField></Grid>
            <Grid item xs={12} sm={6}>
              <TextField fullWidth label="Replacement Serial Number" value={application.replacementSerialNumber}
                disabled={submitting || submission?.success || submission?.unknown}
                onChange={(event) => setApplication({ ...application, replacementSerialNumber: event.target.value })}
                inputProps={{ maxLength: 100 }}
                error={Boolean(matchedReplacement?.error || submission?.fields?.replacementSerialNumber)}
                helperText={matchedReplacement?.error || submission?.fields?.replacementSerialNumber ||
                  (replacementSerial
                    ? lookupValid ? "On hand at your assigned stock location." : "Checking on-hand stock…"
                    : "Required when automatic exchange is enabled")} />
            </Grid>
            {lookupValid && (
              <>
                <Grid item xs={12} sm={6}><TextField fullWidth label="Replacement Item Code"
                  value={matchedReplacement.itemNo} InputProps={{ readOnly: true }} /></Grid>
                <Grid item xs={12} sm={6}><TextField fullWidth label="Replacement Item Name"
                  value={matchedReplacement.description || ""} InputProps={{ readOnly: true }} /></Grid>
              </>
            )}
            <Grid item xs={12}><TextField fullWidth required label="Reason" value={application.reason} disabled={submitting || submission?.success || submission?.unknown} onChange={(e) => setApplication({ ...application, reason: e.target.value })} inputProps={{ maxLength: 200 }} error={Boolean(submission?.fields?.reason)} helperText={submission?.fields?.reason} /></Grid>
            <Grid item xs={12}>
              <Button component="label" variant="outlined" disabled={submitting || submission?.success || submission?.unknown}>
                Attach Files
                <input hidden multiple type="file" accept={warrantyAttachmentAccept}
                  aria-label="Warranty attachments" onChange={addAttachments} />
              </Button>
              {attachments.map((file, index) => (
                <Box key={index} sx={{ display: "flex", alignItems: "center", gap: 1, mt: 1 }}>
                  <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>{file.name}</Typography>
                  <Button size="small" disabled={submitting || submission?.success || submission?.unknown}
                    onClick={() => {
                      setAttachments((current) => current.filter((_, i) => i !== index));
                      setAttachmentError("");
                    }}>
                    Remove
                  </Button>
                </Box>
              ))}
              {attachmentError && <Alert severity="error" onClose={() => setAttachmentError("")} sx={{ mt: 1 }}>{attachmentError}</Alert>}
            </Grid>
            {submission && <Grid item xs={12}><Alert severity={submission.success ? "success" : submission.unknown ? "warning" : "error"}>{submission.success ? <><Typography>{submission.data.responseText || "Application submitted successfully."}</Typography><Typography>Request number: {submission.data.requestNo || "—"}</Typography><Typography>Status: {submission.data.status || "—"}</Typography><Typography>POS: {submission.data.originalPosNo || "—"} · Store: {submission.data.storeName || "—"}</Typography>{submission.data.submittedAt && <Typography>Submitted at: {submission.data.submittedAt}</Typography>}</> : <>{submission.message}{submission.reference && <Typography>Reference: {submission.reference}</Typography>}{submission.fields && Object.entries(submission.fields).map(([field, message]) => <Typography key={field}>{field}: {message}</Typography>)}</>}</Alert></Grid>}
          </Grid>
        </DialogContent>
        <DialogActions><Button disabled={submitting} onClick={() => setReplacementSource(null)}>{submission?.success ? "Close" : "Cancel"}</Button><Button variant="contained" disabled={submitting || submission?.success || submission?.unknown || Boolean(attachmentError) || !application.reason.trim() || !application.warrantyType || Boolean(replacementSerial && !lookupValid)} onClick={submitReplacement}>{submitting ? "Submitting..." : "Submit"}</Button></DialogActions>
      </Dialog>
      {showNotification && severity === "error" && (
        <Notification
          open={showNotification}
          setOpen={setShowNotification}
          message={notificationMessage}
          severity={severity}
        />
      )}
    </>
  );
};

export default SamsungWarrantyReport;
