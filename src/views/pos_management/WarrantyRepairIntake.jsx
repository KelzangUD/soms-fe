import React, { useEffect, useState } from "react";
import { Alert, Box, LinearProgress, MenuItem, Stack, TextField } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import { Title } from "../../ui";
import Route from "../../routes/Route";
import RetailRepairLookups from "./RetailRepairLookups";
import RetailRepairSaleForm from "./RetailRepairSaleForm";
import { warrantyError } from "../../services/warrantyReplacementService";

const emptyIntake = { customerName: "", mobileNo: "", reportedIssue: "", qclReferenceNo: "",
  coverageDecision: "", coverageReason: "", warrantyStatus: "", serviceOutcome: "" };
const fieldGrid = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 2 };

export default function WarrantyRepairIntake() {
  const [params] = useSearchParams();
  const serialNumber = params.get("serialNumber");
  const originalPosNo = params.get("originalPosNo");
  const [context, setContext] = useState(null);
  const [error, setError] = useState("");
  const [intake, setIntake] = useState(emptyIntake);
  const [lines, setLines] = useState([]);
  const updateField = (event) => {
    const { name, value } = event.target;
    setIntake((previous) => ({ ...previous, [name]: value }));
  };

  useEffect(() => {
    setContext(null);
    setError("");
    setIntake(emptyIntake);
    setLines([]);
    if (!serialNumber || !originalPosNo) {
      setError("Open Repair from a device row in Warranty Report.");
      return;
    }
    let active = true;
    const query = new URLSearchParams({ serialNumber, originalPosNo });
    Route("GET", "/warranty-repair/context?" + query, localStorage.getItem("access_token"),
      null, null, "application/json", undefined, { redirectOnForbidden: false })
      .then((response) => {
        if (!active) return;
        if (response?.status === 200) setContext(response.data);
        else setError(warrantyError(response, "Unable to open this device for repair."));
      })
      .catch(() => { if (active) setError("Unable to open this device for repair."); });
    return () => { active = false; };
  }, [serialNumber, originalPosNo]);

  return <Stack spacing={2} sx={{ p: 2 }}>
    <Title title="Warranty Repair" />
    {error && <Alert severity="error">{error}</Alert>}
    {!error && !context && <LinearProgress aria-label="Loading repair details" />}
    {context && <>
      <Title title="Original Sale Reference" />
      <Box sx={fieldGrid}>
        {[
          ["Original POS", context.originalPosNo],
          ["Device code", context.itemNumber], ["Device name", context.itemName],
        ].map(([label, value]) => <TextField key={label} label={label} value={value ?? "—"}
          size="small" InputProps={{ readOnly: true }} />)}
      </Box>
      <Title title="Repair Intake" />
      <Box sx={fieldGrid}>
        <TextField label="Sales Type" value="Retail" size="small" InputProps={{ readOnly: true }} />
        <TextField label="QCL Reference" name="qclReferenceNo" value={intake.qclReferenceNo} onChange={updateField} size="small" />
        <TextField required label="Customer Name" name="customerName" value={intake.customerName} onChange={updateField} size="small" />
        <TextField required type="tel" label="Mobile Number" name="mobileNo" value={intake.mobileNo} onChange={updateField} size="small" />
        <TextField required multiline minRows={2} label="Reported Issue" name="reportedIssue" value={intake.reportedIssue}
          onChange={updateField} size="small" sx={{ gridColumn: "1 / -1" }} />
        <TextField required select label="Coverage Decision" name="coverageDecision" value={intake.coverageDecision}
          onChange={updateField} size="small">
          <MenuItem value="COVERED">Covered</MenuItem>
          <MenuItem value="NOT_COVERED">Not covered</MenuItem>
        </TextField>
        <TextField required select label="Warranty status" name="warrantyStatus" value={intake.warrantyStatus}
          onChange={updateField} size="small">
          <MenuItem value="IN_WARRANTY">In warranty</MenuItem>
          <MenuItem value="OUT_OF_WARRANTY">Out of warranty</MenuItem>
        </TextField>
        <TextField required select label="Outcome" name="serviceOutcome" value={intake.serviceOutcome}
          onChange={updateField} size="small">
          <MenuItem value="REPAIRED">Repaired</MenuItem>
          <MenuItem value="HANDSET_REPLACED">Handset replaced</MenuItem>
        </TextField>
        <TextField label="Coverage Reason" name="coverageReason" value={intake.coverageReason}
          onChange={updateField} size="small" />
      </Box>
      <RetailRepairLookups key={context.originalPosNo + ":" + context.serialNumber} context={context}
        onAdd={(line) => setLines((previous) => [...previous, { ...line, key: crypto.randomUUID() }])} />
      <RetailRepairSaleForm key={context.originalPosNo + ":" + context.serialNumber} context={context}
        intake={intake} lines={lines} setLines={setLines} />
    </>}
  </Stack>;
}
