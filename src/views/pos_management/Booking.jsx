import React, { useEffect, useRef, useState } from "react";
import {
  Alert, Autocomplete, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, IconButton,
  Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import PictureAsPdfIcon from "@mui/icons-material/PictureAsPdf";
import Route from "../../routes/Route";
import { Transition } from "../../component/common/index";
import { LoaderDialog, Notification, Title } from "../../ui";
import BookingStockStatus from "../../ui/BookingStockStatus";
import { bookingAccess } from "../../util/bookingAccess";
import { dateFormatterTwo } from "../../util/CommonUtil";
import { exportToExcel } from "react-json-to-excel";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

const value = (row, ...keys) => keys.map((key) => row?.[key]).find((item) => item !== undefined && item !== null) || "";
const stored = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
const stockStatus = (row) => value(row, "booking_status", "bookingStatus");
const canCancelBooking = (status, serialNumber) =>
  ["ACTIVE", "BOOKED"].includes(String(status || "").trim().toUpperCase()) && Boolean(String(serialNumber || "").trim());
const sameLocation = (left, right) => String(left || "").trim().toUpperCase() === String(right || "").trim().toUpperCase();
const initialForm = (user) => ({
  customerName: "", customerMobileNo: "", customerCid: "",
  remarks: "", preferredStoreId: user.storeId || "", storeName: user.regionName || "",
  subInventoryId: user.subInventory || "", locatorId: user.locator || "",
});

const Booking = () => {
  const token = localStorage.getItem("access_token");
  const user = stored("userDetails", {});
  const { canView, canCreate } = bookingAccess(stored("privileges", []), user.roleName);
  const isCC = ["Contact Center CCE", "CC Executive Region", "CC Executive Extension"].includes(user.roleName);
  const [form, setForm] = useState(() => initialForm(user));
  const [creating, setCreating] = useState(false);
  const busy = useRef(false);
  const [stores, setStores] = useState([]);
  const [serial, setSerial] = useState("");
  const [matches, setMatches] = useState([]);
  const [selectedStock, setSelectedStock] = useState(null);
  const [lines, setLines] = useState([]);
  const [booking, setBooking] = useState(null);
  const [bookingNo, setBookingNo] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [historyDates, setHistoryDates] = useState(() => ({ fromDate: dateFormatterTwo(new Date()), toDate: dateFormatterTwo(new Date()) }));
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const showError = (response, fallback) => setNotice({ severity: "error", message: response?.response?.data?.detail || response?.response?.data?.message || response?.response?.data?.error || fallback });
  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  useEffect(() => {
    let active = true;
    const load = async () => {
      const storeResponse = await Route("GET", "/Common/FetchStore", token, null, null, "application/json", undefined, { redirectOnForbidden: false });
      if (!active) return;
      if (storeResponse?.status === 200) setStores(storeResponse.data || []);
    };
    if (canView) load();
    return () => { active = false; };
  }, [canView, token]);

  const fetchHistory = async (dates = historyDates) => {
    if (isCC && (!user.regionName || !user.subInventory || !user.locator || user.locator === "Select")) {
      setHistory([]);
      setNotice({ severity: "error", message: "Your assigned store, sub-inventory and locator are required to view booking history." });
      return;
    }
    if (!dates.fromDate || !dates.toDate || dates.toDate < dates.fromDate) {
      setNotice({ severity: "error", message: "Select a valid date range." });
      return;
    }
    setHistoryLoading(true);
    try {
      const query = new URLSearchParams({ ...dates, extension: isCC ? user.regionName : "ALL", status: "ALL" });
      const response = await Route("GET", `/Report/booking?${query}`, token, null, null, "application/json", undefined, { redirectOnForbidden: false });
      if (response?.status !== 200) { setHistory([]); showError(response, "Unable to fetch booking history."); return; }
      setHistory((response.data || []).filter((row) => !isCC || (sameLocation(row.storeName, user.regionName) && sameLocation(row.subInventoryId, user.subInventory) && sameLocation(row.locatorId, user.locator))));
    } finally { setHistoryLoading(false); }
  };

  useEffect(() => {
    if (canView) fetchHistory();
    // Fetch today's history when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canView]);

  const lookupSerial = async () => {
    if (!canCreate || !creating || busy.current) return;
    if (!serial.trim() || !form.preferredStoreId || !form.storeName || !form.subInventoryId || !form.locatorId || form.locatorId === "Select") {
      return setNotice({ severity: "error", message: "Your assigned store, sub-inventory and locator are required to search stock." });
    }
    busy.current = true;
    setLoading(true);
    try {
      setMatches([]); setSelectedStock(null);
      const response = await Route("GET", `/OnHand/Fetch_OnHand_Items?storeName=${encodeURIComponent(form.storeName)}&item=ALL&locator_id=${encodeURIComponent(form.locatorId || "ALL")}&serialNo=${encodeURIComponent(serial.trim())}&imei_no=ALL`, token, null, null, "application/json", undefined, { redirectOnForbidden: false });
      if (response?.status !== 200) return showError(response, "Unable to look up this device.");
      const eligible = (response.data || []).filter((row) => sameLocation(value(row, "sub_inventory_id"), form.subInventoryId) && sameLocation(value(row, "locator_id"), form.locatorId) && value(row, "serial_number") === serial.trim());
      if (!eligible.length) return setNotice({ severity: "info", message: "No device was found at your assigned stock location." });
      setMatches(eligible);
      setSelectedStock(eligible.length === 1 ? eligible[0] : null);
    } finally { busy.current = false; setLoading(false); }
  };

  const clearStock = () => { setMatches([]); setSelectedStock(null); };

  const addLine = () => {
    if (!canCreate || !creating || busy.current) return;
    if (!selectedStock) return setNotice({ severity: "error", message: "Select a stock location for the device first." });
    const bookingStatus = stockStatus(selectedStock);
    const serialNumber = String(value(selectedStock, "serial_number", "serialNumber"));
    const imeiNumber = String(value(selectedStock, "imei_number", "imeiNumber"));
    if (bookingStatus !== "AVAILABLE") return setNotice({ severity: "error", message: "This device is unavailable for booking." });
    if (lines.some((line) => line.serialNumber === serialNumber || (imeiNumber && line.imeiNumber === imeiNumber))) return setNotice({ severity: "error", message: "This device has already been added to the booking." });
    setLines((current) => [...current, { storeId: Number(form.preferredStoreId), subInventoryId: value(selectedStock, "sub_inventory_id", "subInventoryId"), locatorId: value(selectedStock, "locator_id", "locatorId"), itemNumber: value(selectedStock, "item", "itemNumber"), itemDescription: value(selectedStock, "item_description", "itemDescription"), quantity: 1, serialNumber, imeiNumber, bookingStatus }]);
    setMatches([]); setSelectedStock(null); setSerial("");
  };

  const submit = async () => {
    if (!canCreate || !creating || busy.current) return;
    const { storeName, subInventoryId, locatorId, ...header } = form;
    if (!header.customerName.trim() || !header.customerMobileNo.trim() || !header.preferredStoreId || !lines.length) {
      return setNotice({ severity: "error", message: "Customer name, mobile number, preferred store, and at least one device are required." });
    }
    busy.current = true;
    setLoading(true);
    try {
      const response = await Route("POST", "/Booking", token, { ...header, preferredStoreId: Number(header.preferredStoreId), lines: lines.map(({ itemDescription, bookingStatus, ...line }) => line) }, null, "application/json", undefined, { redirectOnForbidden: false });
      if (response?.status === 200) {
        setBooking(response.data); setCreating(false); setLines([]); setNotice({ severity: "success", message: `Booking ${response.data?.bookingNo} created.` });
        window.dispatchEvent(new CustomEvent("soms:booking-created"));
        fetchHistory();
      } else showError(response, "Booking could not be created. Check booking expiry configuration and your permission.");
    } finally { busy.current = false; setLoading(false); }
  };

  const findBooking = async (number = bookingNo) => {
    if (!canView || !number.trim() || busy.current) return;
    if (booking?.bookingNo === number.trim()) {
      setBooking(null);
      return;
    }
    busy.current = true;
    setLoading(true);
    try {
      const response = await Route("GET", `/Booking?bookingNo=${encodeURIComponent(number.trim())}`, token, null, null, "application/json", undefined, { redirectOnForbidden: false });
      if (response?.status === 200) {
        const lines = response.data?.lines || [];
        if (isCC && (!user.storeId || !user.subInventory || !user.locator || !lines.length || !lines.every((line) => String(line.storeId) === String(user.storeId) && sameLocation(line.subInventoryId, user.subInventory) && sameLocation(line.locatorId, user.locator)))) {
          setBooking(null); setNotice({ severity: "error", message: "This booking is outside your assigned stock location." }); return;
        }
        setBooking(response.data); setCreating(false);
      } else showError(response, "Booking was not found.");
    } finally { busy.current = false; setLoading(false); }
  };

  const startBooking = () => {
    setBooking(null); setForm(initialForm(user)); setLines([]); setSerial(""); clearStock();
    setCreating(true);
  };

  const openCancelDialog = (serialNumber, bookingNumber = "") => {
    setCancelReason("");
    setCancelTarget({ serialNumber: String(serialNumber).trim(), bookingNo: bookingNumber });
  };

  const closeCancelDialog = () => {
    if (busy.current) return;
    setCancelTarget(null);
    setCancelReason("");
  };

  const confirmCancelBooking = async () => {
    if (!cancelTarget || busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const response = await Route(
        "POST",
        "/Booking/cancel",
        token,
        {
          serialNumber: cancelTarget.serialNumber,
          cancellationReason: cancelReason.trim(),
        },
        null,
        "application/json",
        undefined,
        { redirectOnForbidden: false }
      );
      if (response?.status >= 200 && response.status < 300) {
        const cancelledSerial = cancelTarget.serialNumber;
        setCancelTarget(null);
        setCancelReason("");
        setNotice({ severity: "success", message: `Booking cancelled for serial ${cancelledSerial}.` });
        window.dispatchEvent(new CustomEvent("soms:booking-created"));
        if (canView) fetchHistory();
        if (booking?.bookingNo) {
          const refreshed = await Route(
            "GET",
            `/Booking?bookingNo=${encodeURIComponent(booking.bookingNo)}`,
            token,
            null,
            null,
            "application/json",
            undefined,
            { redirectOnForbidden: false }
          );
          if (refreshed?.status === 200) setBooking(refreshed.data);
        }
        if (selectedStock && String(value(selectedStock, "serial_number", "serialNumber")).trim() === cancelledSerial) {
          const onHand = await Route(
            "GET",
            `/OnHand/Fetch_OnHand_Items?storeName=${encodeURIComponent(form.storeName)}&item=ALL&locator_id=${encodeURIComponent(form.locatorId || "ALL")}&serialNo=${encodeURIComponent(cancelledSerial)}&imei_no=ALL`,
            token,
            null,
            null,
            "application/json",
            undefined,
            { redirectOnForbidden: false }
          );
          if (onHand?.status === 200) {
            const eligible = (onHand.data || []).filter((row) => sameLocation(value(row, "sub_inventory_id"), form.subInventoryId) && sameLocation(value(row, "locator_id"), form.locatorId) && value(row, "serial_number") === cancelledSerial);
            setMatches(eligible);
            setSelectedStock(eligible.length === 1 ? eligible[0] : null);
          }
        }
      } else {
        showError(response, "Unable to cancel booking.");
      }
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const exportHistoryExcel = () => exportToExcel(history.map((row) => ({
    "Booking No.": row.bookingNo, "Booking Date": row.bookingDate,
    "Customer Name": row.customerName, "Mobile Number": row.customerMobileNo,
    "Item Code": row.itemNumber, "Item Description": row.itemDescription,
    "Serial Number": row.serialNumber, "Store": row.storeName,
    "Sub-inventory": row.subInventoryId, "Locator": row.locatorId,
    "Expiry Date": row.expiresAt, "Status": row.status,
    "Fulfilled Date": row.fulfilledAt, "Fulfilled POS No.": row.fulfilledPosNo,
    "Remarks": row.remarks,
  })), "Booking_History");

  const exportHistoryPdf = () => {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.text("Booking History", 14, 15);
    autoTable(doc, {
      startY: 20,
      head: [["Booking No.", "Date", "Customer", "Mobile", "Item", "Serial", "Store", "Sub-inventory", "Locator", "Status"]],
      body: history.map((row) => [row.bookingNo, row.bookingDate, row.customerName, row.customerMobileNo, row.itemDescription || row.itemNumber, row.serialNumber, row.storeName, row.subInventoryId, row.locatorId, row.status].map((cell) => cell ?? "")),
      styles: { fontSize: 7 },
    });
    doc.save("Booking_History.pdf");
  };

  if (!canView) return <Alert severity="error">You do not have permission to view Booking.</Alert>;
  return <Box sx={{ flexGrow: 1, px: 2 }}>
    <Grid container spacing={2}>
      <Grid item xs={12}><Title title="Booking Details" /></Grid>
      <Grid item xs={12}><Card sx={{ p: 2 }}><Grid container spacing={2} alignItems="center">
        <Grid item xs={12} md={4}><TextField fullWidth label="Find booking number" value={bookingNo} onChange={(event) => setBookingNo(event.target.value)} onKeyDown={(event) => event.key === "Enter" && findBooking()} /></Grid>
        <Grid item><Button variant="contained" disabled={loading || !bookingNo.trim()} onClick={() => findBooking()}>Search Booking</Button></Grid>
        {canCreate && <Grid item><Button variant="outlined" disabled={loading || creating} onClick={startBooking}>New Booking</Button></Grid>}
      </Grid></Card></Grid>
      {!creating && <Grid item xs={12}><Card sx={{ p: 2 }}><Typography variant="h6">Booking History</Typography><Grid container spacing={2} alignItems="center" sx={{ mt: 0 }}>
        <Grid item xs={12} md={3}><TextField fullWidth type="date" label="From Date" InputLabelProps={{ shrink: true }} value={historyDates.fromDate} onChange={(event) => setHistoryDates((current) => ({ ...current, fromDate: event.target.value }))} /></Grid>
        <Grid item xs={12} md={3}><TextField fullWidth type="date" label="To Date" InputLabelProps={{ shrink: true }} value={historyDates.toDate} onChange={(event) => setHistoryDates((current) => ({ ...current, toDate: event.target.value }))} /></Grid>
        <Grid item><Button variant="contained" disabled={historyLoading} onClick={() => fetchHistory()}>Search History</Button></Grid>
        <Grid item sx={{ marginLeft: "auto" }}><IconButton aria-label="Download Excel" title="Download Excel" color="success" disabled={historyLoading || !history.length} onClick={exportHistoryExcel}><FileDownloadIcon /></IconButton><IconButton aria-label="Download PDF" title="Download PDF" color="error" disabled={historyLoading || !history.length} onClick={exportHistoryPdf}><PictureAsPdfIcon /></IconButton></Grid>
        <Grid item xs={12}><Box sx={{ overflowX: "auto" }}><Table size="small"><TableHead><TableRow>{["Booking No.", "Date", "Customer", "Mobile", "Item", "Serial", "Store", "Sub-inventory", "Locator", "Status", "Action"].map((label) => <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead><TableBody>{history.map((row, index) => <TableRow key={`${row.bookingNo}-${index}`}><TableCell><Button onClick={() => findBooking(row.bookingNo)}>{row.bookingNo}</Button></TableCell><TableCell>{row.bookingDate}</TableCell><TableCell>{row.customerName}</TableCell><TableCell>{row.customerMobileNo}</TableCell><TableCell>{row.itemDescription || row.itemNumber}</TableCell><TableCell>{row.serialNumber}</TableCell><TableCell>{row.storeName}</TableCell><TableCell>{row.subInventoryId}</TableCell><TableCell>{row.locatorId}</TableCell><TableCell>{row.status}</TableCell><TableCell>{canCancelBooking(row.status, row.serialNumber) && <Button size="small" color="error" variant="outlined" disabled={loading} onClick={() => openCancelDialog(row.serialNumber, row.bookingNo)}>Cancel Booking</Button>}</TableCell></TableRow>)}{!history.length && <TableRow><TableCell colSpan={11}>No bookings found.</TableCell></TableRow>}</TableBody></Table></Box></Grid>
      </Grid></Card></Grid>}
      {booking && <Grid item xs={12}><Card sx={{ p: 2 }}><Grid container spacing={2}><Grid item xs={12}><Typography variant="h6">{booking.bookingNo} <Chip size="small" label={booking.status} variant="outlined" /></Typography></Grid>
        {[['Customer Name', booking.customerName], ['Mobile', booking.customerMobileNo], ['Preferred Store', stores.find((store) => String(store.id) === String(booking.preferredStoreId))?.name || booking.preferredStoreId], ['Expires', booking.expiresAt], ['Remarks', booking.remarks]].map(([label, item]) => <Grid item xs={12} md={4} key={label}><TextField fullWidth label={label} value={item || "—"} InputProps={{ readOnly: true }} /></Grid>)}
        <Grid item xs={12}><LineTable lines={booking.lines || []} readOnly onCancel={(serialNo) => openCancelDialog(serialNo, booking.bookingNo)} /></Grid>
      </Grid></Card></Grid>}
      {canCreate && creating && <><Grid item xs={12}><Card sx={{ p: 2 }}><Grid container spacing={2}>
        <Grid item xs={12} md={4}><TextField fullWidth required label="Customer name" value={form.customerName} onChange={update("customerName")} /></Grid><Grid item xs={12} md={4}><TextField fullWidth required label="Mobile number" value={form.customerMobileNo} onChange={update("customerMobileNo")} /></Grid>
        <Grid item xs={12} md={4}><TextField fullWidth label="CID" value={form.customerCid} onChange={update("customerCid")} /></Grid>
        <Grid item xs={12} md={4}><TextField fullWidth label="Preferred store" value={form.storeName} InputProps={{ readOnly: true }} /></Grid>
        <Grid item xs={12} md={4}><TextField fullWidth label="Sub-inventory" value={form.subInventoryId} InputProps={{ readOnly: true }} /></Grid>
        <Grid item xs={12} md={4}><TextField fullWidth label="Stock location" value={form.locatorId} InputProps={{ readOnly: true }} /></Grid>
        <Grid item xs={12}><TextField fullWidth label="Remarks" value={form.remarks} onChange={update("remarks")} /></Grid>
      </Grid></Card></Grid>
      <Grid item xs={12}><Card sx={{ p: 2 }}><Grid container spacing={2} alignItems="center"><Grid item xs={12} md={5}><TextField fullWidth label="Serial number" value={serial} onChange={(event) => { setSerial(event.target.value); clearStock(); }} onKeyDown={(event) => event.key === "Enter" && lookupSerial()} /></Grid><Grid item><Button variant="contained" disabled={loading || !serial.trim()} onClick={lookupSerial}>Search Serial</Button></Grid></Grid>
        {matches.length > 1 && <Autocomplete sx={{ mt: 2 }} options={matches} getOptionLabel={(item) => `${value(item, "locator_id", "locatorId")} — ${value(item, "item_description", "itemDescription")}`} onChange={(_, item) => setSelectedStock(item)} renderInput={(params) => <TextField {...params} label="Select stock location" />} />}
        {selectedStock && <Box sx={{ mt: 2, display: "flex", gap: 2, alignItems: "center", flexWrap: "wrap" }}><Typography>{value(selectedStock, "item")} — {value(selectedStock, "item_description")}</Typography><BookingStockStatus status={stockStatus(selectedStock)} /><Button disabled={loading || stockStatus(selectedStock) !== "AVAILABLE"} onClick={addLine}>Add device</Button>{canCancelBooking(stockStatus(selectedStock), value(selectedStock, "serial_number", "serialNumber")) && <Button color="error" variant="outlined" size="small" disabled={loading} onClick={() => openCancelDialog(value(selectedStock, "serial_number", "serialNumber"))}>Cancel Booking</Button>}</Box>}
      </Card></Grid>
      <Grid item xs={12}><LineTable lines={lines} onRemove={(index) => setLines((current) => current.filter((_, lineIndex) => lineIndex !== index))} /><Button sx={{ mt: 2 }} variant="contained" disabled={loading || !lines.length || !form.customerName.trim() || !form.customerMobileNo.trim()} onClick={submit}>Create Booking</Button></Grid></>}
    </Grid>
    {cancelTarget && (
      <Dialog open fullWidth maxWidth="sm" onClose={closeCancelDialog} TransitionComponent={Transition}>
        <DialogTitle>Cancel Booking - {cancelTarget.serialNumber}</DialogTitle>
        <DialogContent>
          <Alert severity="warning" sx={{ mb: 2 }}>
            {`Are you sure you want to cancel the booking for serial number ${cancelTarget.serialNumber}? The item status will return to AVAILABLE.`}
          </Alert>
          <TextField
            fullWidth
            multiline
            minRows={2}
            label="Cancellation Reason (Optional)"
            value={cancelReason}
            onChange={(event) => setCancelReason(event.target.value)}
            inputProps={{ maxLength: 500 }}
            helperText={`${cancelReason.length}/500`}
            disabled={loading}
          />
        </DialogContent>
        <DialogActions>
          <Button color="error" variant="contained" disabled={loading} onClick={confirmCancelBooking}>
            Confirm Cancel
          </Button>
          <Button variant="outlined" disabled={loading} onClick={closeCancelDialog}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    )}
    {loading && <LoaderDialog open={loading} />}{notice && <Notification open setOpen={() => setNotice(null)} message={notice.message} severity={notice.severity} />}
  </Box>;
};

const LineTable = ({ lines, onRemove, onCancel, readOnly }) => <Table size="small" sx={{ mt: 2 }}><TableHead><TableRow>{["Item code", "Description", "Location", "Quantity", "Serial", "IMEI", "Status", ...(readOnly ? ["Action"] : [""])].map((header) => <TableCell key={header}>{header}</TableCell>)}</TableRow></TableHead><TableBody>{lines.map((line, index) => {
  const lineSerial = String(value(line, "serialNumber", "serial_number"));
  const status = value(line, "lineStatus", "line_status");
  return <TableRow key={`${lineSerial}-${index}`}><TableCell>{value(line, "itemNumber", "item_number")}</TableCell><TableCell>{value(line, "itemDescription", "item_description")}</TableCell><TableCell>{value(line, "locatorId", "locator_id")}</TableCell><TableCell>{line.quantity}</TableCell><TableCell>{lineSerial}</TableCell><TableCell>{String(value(line, "imeiNumber", "imei_number"))}</TableCell><TableCell>{readOnly ? <Chip size="small" label={status || "—"} variant="outlined" /> : <BookingStockStatus status={line.bookingStatus} />}</TableCell>{readOnly ? <TableCell>{canCancelBooking(status, lineSerial) && onCancel && <Button size="small" color="error" variant="outlined" onClick={() => onCancel(lineSerial)}>Cancel Booking</Button>}</TableCell> : <TableCell><IconButton aria-label="remove line" onClick={() => onRemove(index)}><DeleteIcon /></IconButton></TableCell>}</TableRow>;
})}</TableBody></Table>;

export default Booking;
