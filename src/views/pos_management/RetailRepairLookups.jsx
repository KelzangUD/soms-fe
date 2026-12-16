import React, { useState } from "react";
import { Alert, Box, Button, Chip, MenuItem, Paper, Stack, TextField, Typography } from "@mui/material";
import Route from "../../routes/Route";
import { warrantyError } from "../../services/warrantyReplacementService";

const retailSalesType = 1;
const serviceChargeItemCode = "OM-SVC-0000047";
const itemAmounts = [
  ["MOP", ["mrp", "mop", "MOP"]],
  ["Gross", ["gross", "grossAmount", "grossTotal", "sellingPrice"]],
  ["Discount", ["discountAmt", "discountAmount", "discount_Value", "discount"]],
  ["Additional discount", ["additionalDiscount", "additional_Discount"]],
  ["Taxable amount", ["amountExclTax", "taxableAmount", "taxable"]],
  ["GST", ["taxAmount", "taxAmt", "gst", "gstAmount"]],
];
const amountValue = (object, keys) => {
  const value = keys.map((key) => object?.[key]).find((candidate) => candidate != null && candidate !== "");
  return value == null ? "—" : Number.isFinite(Number(value)) ? Number(value).toFixed(2) : value;
};

export default function RetailRepairLookups({ context, warrantyStatus, onAdd }) {
  const [by, setBy] = useState("serialNumber");
  const [value, setValue] = useState("");
  const [line, setLine] = useState(null);
  const [parts, setParts] = useState([]);
  const [partCode, setPartCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const repairContext = (params, quantity = 1) => ({
    ...params,
    quantity,
    warrantyStatus,
    originalDeviceSerialNumber: context?.serialNumber,
    originalPosNo: context?.originalPosNo,
  });

  const request = async (path, params) => {
    setBusy(true);
    setError("");
    try {
      const response = await Route("GET", "/warranty-repair/" + path + "?" + new URLSearchParams(params),
        localStorage.getItem("access_token"), null, null, "application/json", undefined, { redirectOnForbidden: false });
      if (response?.status === 200) return response.data;
      setError(warrantyError(response, "Unable to load repair item details."));
    } catch {
      setError("Unable to load repair item details.");
    } finally {
      setBusy(false);
    }
    return null;
  };
  const requestServiceChargeQuote = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await Route("POST", "/warranty-repair/service-charge/quote",
        localStorage.getItem("access_token"), {
          itemCode: serviceChargeItemCode,
          originalPosNo: context?.originalPosNo,
          originalDeviceSerialNo: context?.serialNumber,
          warrantyStatus,
        }, null, "application/json", undefined, { redirectOnForbidden: false });
      if (response?.status === 200) {
        const serviceLine = response.data;
        setLine({
          ...serviceLine,
          itemNo: serviceLine?.itemNo ?? serviceChargeItemCode,
          qty: serviceLine?.quantity ?? 1,
          isServiceCharge: true,
          priceResolved: true,
          pricingRequired: false,
          priceLocatorDTOs: [],
        });
        return;
      }
      setError(warrantyError(response, "Unable to quote the Honor service charge."));
    } catch {
      setError("Unable to quote the Honor service charge.");
    } finally {
      setBusy(false);
    }
  };

  const resolveVariant = async (item, searchParams, pricingId) => {
    setLine((current) => ({ ...current, pricingLoading: true, priceResolved: false }));
    const price = await request("price-variant", {
      ...repairContext(searchParams), pricingId, qty: 1, salesType: retailSalesType,
    });
    const hasBackendPrice = price && ["mrp", "mop", "MOP"].some((key) => price[key] != null && price[key] !== "");
    if (hasBackendPrice) {
      setLine((current) => ({
        ...current,
        ...price,
        itemNo: price.itemNo ?? item.itemNo,
        description: price.description ?? item.description,
        serialNo: price.serialNo ?? item.serialNo,
        imeiNo: price.imeiNo ?? price.imeiNumber ?? item.imeiNo ?? item.imeiNumber,
        priceLocatorDTOs: item.priceLocatorDTOs,
        selectedPricingId: String(price.pricedIdForVarientCode ?? pricingId),
        pricedIdForVarientCode: price.pricedIdForVarientCode ?? pricingId,
        priceResolved: true,
        pricingLoading: false,
        pricingRequired: true,
      }));
    } else {
      setLine((current) => ({ ...current, pricingLoading: false, priceResolved: false }));
      if (price) setError("The selected Retail price variant did not return a backend MOP. Choose another variant or contact support.");
    }
  };

  const check = async (searchParams) => {
    setLine(null);
    const item = await request("items", { ...repairContext(searchParams), salesType: retailSalesType });
    if (!item) return;
    if (item.available !== "Y") {
      setError("This item is unavailable at your assigned location.");
      return;
    }
    const variants = (item.priceLocatorDTOs || []).filter((variant) => variant?.pricingId != null);
    const pricingRequired = item.priceLocator === "Y" || variants.length > 0;
    if (variants.length === 1) {
      const pricingId = variants[0].pricingId;
      setLine({ ...item, priceLocatorDTOs: variants, selectedPricingId: String(pricingId), pricingRequired, priceResolved: false });
      await resolveVariant(item, searchParams, pricingId);
    } else if (variants.length > 1) {
      setLine({ ...item, priceLocatorDTOs: variants, selectedPricingId: "", pricingRequired: true, priceResolved: false });
    } else if (pricingRequired && item.pricedIdForVarientCode == null) {
      setLine({ ...item, priceLocatorDTOs: [], pricingRequired: true, priceResolved: false });
      setError("No valid Retail price variant was returned for this item.");
    } else {
      setLine({ ...item, priceLocatorDTOs: [], pricingRequired: false, priceResolved: true,
        selectedPricingId: item.pricedIdForVarientCode == null ? "" : String(item.pricedIdForVarientCode) });
    }
  };

  const search = async (event) => {
    event.preventDefault();
    setLine(null);
    if (!warrantyStatus) {
      setError("Select the warranty status before searching repair stock.");
      return;
    }
    if (by === "serialNumber") {
      await check({ serialNumber: value.trim() });
      return;
    }
    setParts([]);
    setPartCode("");
    const results = await request("parts", { description: value.trim(), salesType: retailSalesType });
    if (results) {
      setParts(results);
      if (!results.length) setError("No matching parts are available at your assigned location.");
    }
  };

  const selectPart = async (itemNumber) => {
    setPartCode(itemNumber);
    if (!warrantyStatus) {
      setError("Select the warranty status before searching repair stock.");
      return;
    }
    if (itemNumber === serviceChargeItemCode) {
      await requestServiceChargeQuote();
      return;
    }
    await check({ item: itemNumber });
  };

  const selectVariant = async (pricingId) => {
    if (!line || pricingId == null || pricingId === "") return;
    setLine((current) => ({ ...current, selectedPricingId: String(pricingId),
      pricedIdForVarientCode: pricingId, priceResolved: false }));
    const searchParams = by === "serialNumber" ? { serialNumber: value.trim() } : { item: partCode };
    await resolveVariant(line, searchParams, pricingId);
  };

  const clearItem = () => { setLine(null); setParts([]); setPartCode(""); };
  const variantRequired = Boolean(line?.pricingRequired);
  const canAdd = line?.priceResolved && (!variantRequired || line?.pricedIdForVarientCode != null)
    && !line?.pricingLoading && !busy;

  return <Stack spacing={1.5}>
    <Stack component="form" direction={{ xs: "column", md: "row" }} spacing={1.5} onSubmit={search}>
      <TextField select label="Search by" value={by} size="small" disabled={busy} sx={{ minWidth: { md: 190 } }}
        onChange={(event) => { setBy(event.target.value); setValue(""); clearItem(); }}>
        <MenuItem value="serialNumber">Serial number</MenuItem>
        <MenuItem value="description">Description</MenuItem>
      </TextField>
      <TextField label={by === "serialNumber" ? "Serial number" : "Part description"} value={value}
        onChange={(event) => { setValue(event.target.value); clearItem(); }} size="small" disabled={busy} fullWidth />
      <Button type="submit" variant="contained" disabled={busy || value.trim().length < (by === "serialNumber" ? 1 : 2)}>Search</Button>
    </Stack>
    {parts.length > 0 && <TextField select label="Available parts" value={partCode} disabled={busy} size="small" fullWidth
      onChange={(event) => selectPart(event.target.value)}>
      {parts.map((part) => <MenuItem key={part.itemNumber} value={part.itemNumber}>
        {part.itemName} ({part.itemNumber})
      </MenuItem>)}
    </TextField>}
    {line && <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
      <Stack spacing={1.5}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography variant="subtitle2">Selected repair item</Typography>
          {line.priceResolved && <Chip size="small" color="success" label="Price resolved" />}
          {line.pricingLoading && <Chip size="small" label="Loading price…" />}
          {variantRequired && !line.priceResolved && !line.pricingLoading && <Chip size="small" color="warning" label="Choose a price variant" />}
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", lg: "repeat(3, minmax(0, 1fr))" }, gap: 1.5 }}>
          <TextField label="Item code" value={line.itemNo ?? ""} size="small" fullWidth InputProps={{ readOnly: true }} />
          <TextField label="Item name" value={line.description ?? ""} size="small" fullWidth InputProps={{ readOnly: true }} />
          <TextField label="Serial number" value={line.serialNo ?? (by === "serialNumber" ? value.trim() : "—")} size="small" fullWidth InputProps={{ readOnly: true }} />
          <TextField label="IMEI" value={line.imeiNo ?? line.imeiNumber ?? "—"} size="small" fullWidth InputProps={{ readOnly: true }} />
          {line.priceLocatorDTOs?.length > 1 && <TextField select label="Retail price variant"
            value={line.selectedPricingId ?? ""} disabled={busy} size="small" fullWidth
            onChange={(event) => selectVariant(event.target.value)}>
            {line.priceLocatorDTOs.map((variant) => <MenuItem key={variant.pricingId} value={String(variant.pricingId)}>
              {variant.variantCode || variant.pricingId}
            </MenuItem>)}
          </TextField>}
          {itemAmounts.map(([label, keys]) => <TextField key={label} label={label}
            value={amountValue(line, keys)} size="small" fullWidth InputProps={{ readOnly: true }} />)}
        </Box>
        {onAdd && <Button sx={{ alignSelf: { sm: "flex-end" } }} variant="contained" disabled={!canAdd}
          onClick={() => {
            onAdd({ ...line, serialNo: line.serialNo ?? (by === "serialNumber" ? value.trim() : ""),
              imeiNo: line.imeiNo ?? line.imeiNumber ?? "", qty: line.quantity ?? line.qty ?? 1,
              pricedIdForVarientCode: line.pricedIdForVarientCode ?? null });
            setLine(null);
          }}>Add item</Button>}
      </Stack>
    </Paper>}
    {error && <Alert severity="error">{error}</Alert>}
  </Stack>;
}
