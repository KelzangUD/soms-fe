import React, { useState } from "react";
import { Alert, Button, MenuItem, Stack, TextField } from "@mui/material";
import Route from "../../routes/Route";
import { warrantyError } from "../../services/warrantyReplacementService";

export default function RetailRepairLookups({ context, onAdd }) {
  const [by, setBy] = useState("serialNumber");
  const [value, setValue] = useState("");
  const [line, setLine] = useState(null);
  const [parts, setParts] = useState([]);
  const [partCode, setPartCode] = useState("");
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const read = async (path, params, onSuccess) => {
    setBusy(true);
    setError("");
    try {
      const response = await Route("GET", "/warranty-repair/" + path + "?" + new URLSearchParams(params),
        localStorage.getItem("access_token"), null, null, "application/json", undefined, { redirectOnForbidden: false });
      if (response?.status === 200) onSuccess(response.data);
      else setError(warrantyError(response, "Unable to load repair pricing."));
    } catch {
      setError("Unable to load repair pricing.");
    } finally {
      setBusy(false);
    }
  };

  const itemParams = by === "serialNumber" ? { serialNumber: value.trim() } : { item: partCode };
  const check = (params) => {
    setLine(null);
    read("items", params, (item) => {
      if (item.available === "Y") setLine(item);
      else setError("This item is unavailable at your assigned location.");
    });
  };
  const search = (event) => {
    event.preventDefault();
    if (by === "serialNumber") {
      check(itemParams);
      return;
    }
    setLine(null);
    setPartCode("");
    setParts([]);
    read("parts", { description: value.trim() }, (results) => {
      setParts(results);
      if (!results.length) setError("No matching parts are available at your assigned location.");
    });
  };
  const clearItem = () => { setLine(null); setParts([]); setPartCode(""); };

  return <Stack spacing={1.5}>
    <Stack component="form" direction={{ xs: "column", sm: "row" }} spacing={1} onSubmit={search}>
      <TextField select label="Search by" value={by} size="small" disabled={busy}
        onChange={(event) => { setBy(event.target.value); setValue(""); clearItem(); }}>
        <MenuItem value="serialNumber">Serial number</MenuItem>
        <MenuItem value="description">Description</MenuItem>
      </TextField>
      <TextField label={by === "serialNumber" ? "New serial number" : "Part description"} value={value}
        onChange={(event) => { setValue(event.target.value); clearItem(); }} size="small" disabled={busy} />
      <Button type="submit" variant="outlined" disabled={busy || value.trim().length < (by === "serialNumber" ? 1 : 2)}>Search</Button>
    </Stack>
    {parts.length > 0 && <TextField select label="Available parts" value={partCode} disabled={busy} size="small"
      onChange={(event) => { setPartCode(event.target.value); check({ item: event.target.value }); }}>
      {parts.map((part) => <MenuItem key={part.itemNumber} value={part.itemNumber}>
        {part.itemName} ({part.itemNumber})
      </MenuItem>)}
    </TextField>}
    {line && <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
      <TextField label="Item code" value={line.itemNo ?? ""} size="small" InputProps={{ readOnly: true }} />
      <TextField label="Item name" value={line.description ?? ""} size="small" InputProps={{ readOnly: true }} />
      {line.priceLocatorDTOs?.length > 0 && <TextField select label="Pricing variant"
        value={line.pricedIdForVarientCode == null ? "" : String(line.pricedIdForVarientCode)}
        disabled={busy} size="small" sx={{ minWidth: 180 }}
        onChange={(event) => read("price-variant", { ...itemParams, pricingId: event.target.value },
          (price) => setLine((previous) => ({ ...previous, mrp: price.mrp, pricedIdForVarientCode: price.pricedIdForVarientCode })))}>
        {line.priceLocatorDTOs.map((variant) => <MenuItem key={variant.pricingId} value={String(variant.pricingId)}>
          {variant.variantCode || variant.pricingId}
        </MenuItem>)}
      </TextField>}
      <TextField label="Item price (Nu)" value={line.mrp ?? ""} size="small" InputProps={{ readOnly: true }} />
      {onAdd && <Button variant="outlined" disabled={busy || (line.priceLocatorDTOs?.length > 1 && !line.pricedIdForVarientCode)}
        onClick={() => {
          onAdd({ itemNo: line.itemNo, description: line.description,
            serialNo: by === "serialNumber" ? value.trim() : "", qty: 1,
            pricedIdForVarientCode: line.pricedIdForVarientCode ?? null });
          setLine(null);
        }}>Add item</Button>}
    </Stack>}
    <Button sx={{ alignSelf: "flex-start" }} variant="outlined" disabled={busy}
      onClick={() => {
        setQuote(null);
        read("fee-quote", { serialNumber: context.serialNumber, originalPosNo: context.originalPosNo }, setQuote);
      }}>Check service fee</Button>
    {quote && <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
      <TextField label="Brand" value={quote.brand} size="small" InputProps={{ readOnly: true }} />
      <TextField label="Original price used (Nu)" value={quote.invoicePrice} size="small" InputProps={{ readOnly: true }} />
      <TextField label="Standard service fee (Nu)" value={quote.serviceFee} size="small" InputProps={{ readOnly: true }} />
    </Stack>}
    {error && <Alert severity="error">{error}</Alert>}
  </Stack>;
}
