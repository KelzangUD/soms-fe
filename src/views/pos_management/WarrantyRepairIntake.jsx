import React, { useEffect, useState } from "react";
import { Alert, Box, Card, CardContent, CardHeader, Chip, Divider, LinearProgress, MenuItem, Stack, TextField } from "@mui/material";
import { useSearchParams } from "react-router-dom";
import { Title } from "../../ui";
import Route from "../../routes/Route";
import RetailRepairLookups from "./RetailRepairLookups";
import RetailRepairSaleForm from "./RetailRepairSaleForm";
import { warrantyError } from "../../services/warrantyReplacementService";

const emptyIntake = { customerName: "", mobileNo: "", reportedIssue: "", qclReferenceNo: "",
  coverageDecision: "", coverageReason: "", warrantyStatus: "", serviceOutcome: "" };
const fieldGrid = { display: "grid", gridTemplateColumns: { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))" }, gap: 2 };
const serviceChargeItemCode = "OM-SVC-0000047";
const honorServiceDescription = "Honered Services charges";
const deviceBrand = (device) => device?.brand ?? device?.brandName ?? device?.deviceBrand ?? device?.originalDeviceBrand
  ?? device?.originalDevice?.brand ?? device?.originalDeviceDetails?.brand ?? "";

export default function WarrantyRepairIntake() {
  const [params] = useSearchParams();
  const serialNumber = params.get("serialNumber");
  const originalPosNo = params.get("originalPosNo");
  const [context, setContext] = useState(null);
  const [error, setError] = useState("");
  const [intake, setIntake] = useState(emptyIntake);
  const [lines, setLines] = useState([]);
  const [serviceQuoteError, setServiceQuoteError] = useState("");
  const updateField = (event) => {
    const { name, value } = event.target;
    setIntake((previous) => ({ ...previous, [name]: value }));
  };

  useEffect(() => {
    setContext(null);
    setError("");
    setIntake(emptyIntake);
    setLines([]);
    setServiceQuoteError("");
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

  useEffect(() => {
    const isHonor = String(deviceBrand(context)).trim().toUpperCase() === "HONOR";
    setLines((previous) => previous.filter((line) => !line.isServiceCharge));
    setServiceQuoteError("");
    if (!context || !isHonor || !intake.warrantyStatus) return undefined;

    let active = true;
    Route("POST", "/warranty-repair/service-charge/quote", localStorage.getItem("access_token"), {
      itemCode: serviceChargeItemCode,
      originalDeviceSerialNo: context.serialNumber,
      originalPosNo: context.originalPosNo,
      warrantyStatus: intake.warrantyStatus,
    }, null, "application/json", undefined, { redirectOnForbidden: false })
      .then((response) => {
        if (!active) return;
        if (response?.status !== 200) {
          setServiceQuoteError(warrantyError(response, "Unable to load the Honor service charge."));
          return;
        }
        setLines((previous) => [
          ...previous.filter((line) => !line.isServiceCharge),
          {
            ...response.data,
            key: crypto.randomUUID(),
            itemNo: response.data?.itemNo ?? serviceChargeItemCode,
            description: honorServiceDescription,
            qty: 1,
            quantity: 1,
            isServiceCharge: true,
            priceResolved: true,
            pricingRequired: false,
            priceLocatorDTOs: [],
          },
        ]);
      })
      .catch(() => { if (active) setServiceQuoteError("Unable to load the Honor service charge."); });
    return () => { active = false; };
  }, [context, intake.warrantyStatus]);

  return <Stack spacing={2.5} sx={{ p: { xs: 1.5, md: 3 }, maxWidth: 1440, mx: "auto" }}>
    <Box>
      <Title title="Warranty Repair" />
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.5 }}>
        <Chip size="small" color="primary" variant="outlined" label="Retail service" />
        <Box component="span" sx={{ color: "text.secondary", typography: "body2" }}>
          Record the device issue, confirm coverage, then review parts and charges.
        </Box>
      </Stack>
    </Box>
    {error && <Alert severity="error">{error}</Alert>}
    {serviceQuoteError && <Alert severity="error">{serviceQuoteError}</Alert>}
    {!error && !context && <LinearProgress aria-label="Loading repair details" />}
    {context && <>
      <Card variant="outlined">
        <CardHeader title="Original sale" subheader="Device linked to the selected warranty report" />
        <Divider />
        <CardContent><Box sx={fieldGrid}>
          {[["Original POS", context.originalPosNo], ["Device code", context.itemNumber],
            ["Device name", context.itemName]].map(([label, value]) => <TextField key={label}
            label={label} value={value ?? "—"} size="small" fullWidth InputProps={{ readOnly: true }} />)}
        </Box></CardContent>
      </Card>
      <Card variant="outlined">
        <CardHeader title="Repair intake" subheader="Customer contact and service assessment" />
        <Divider />
        <CardContent><Box sx={fieldGrid}>
          <TextField label="Sales type" value="Retail" size="small" fullWidth InputProps={{ readOnly: true }} />
          <TextField label="QCL reference" name="qclReferenceNo" value={intake.qclReferenceNo} onChange={updateField} size="small" fullWidth />
          <TextField required label="Customer name" name="customerName" value={intake.customerName} onChange={updateField} size="small" fullWidth />
          <TextField required type="tel" label="Mobile number" name="mobileNo" value={intake.mobileNo} onChange={updateField} size="small" fullWidth />
          <TextField required multiline minRows={2} label="Reported issue" name="reportedIssue" value={intake.reportedIssue}
            onChange={updateField} size="small" fullWidth sx={{ gridColumn: "1 / -1" }} />
          <TextField required select label="Coverage decision" name="coverageDecision" value={intake.coverageDecision}
            onChange={updateField} size="small" fullWidth>
            <MenuItem value="COVERED">Covered</MenuItem><MenuItem value="NOT_COVERED">Not covered</MenuItem>
          </TextField>
          <TextField required select label="Warranty status" name="warrantyStatus" value={intake.warrantyStatus}
            onChange={updateField} size="small" fullWidth>
            <MenuItem value="IN_WARRANTY">In warranty</MenuItem><MenuItem value="OUT_OF_WARRANTY">Out of warranty</MenuItem>
          </TextField>
          <TextField required select label="Service outcome" name="serviceOutcome" value={intake.serviceOutcome}
            onChange={updateField} size="small" fullWidth>
            <MenuItem value="REPAIRED">Repaired</MenuItem><MenuItem value="HANDSET_REPLACED">Handset replaced</MenuItem>
          </TextField>
          <TextField required label="Coverage reason" name="coverageReason" value={intake.coverageReason}
            onChange={updateField} size="small" fullWidth />
        </Box></CardContent>
      </Card>
      <Card variant="outlined">
        <CardHeader title="Parts and service pricing" subheader="Search available items and check the service fee" />
        <Divider />
        <CardContent><RetailRepairLookups key={context.originalPosNo + ":" + context.serialNumber + ":" + intake.warrantyStatus}
          context={context} warrantyStatus={intake.warrantyStatus}
          onAdd={(line) => setLines((previous) => {
            if (line.isServiceCharge && previous.some((item) => item.isServiceCharge)) return previous;
            return [...previous, { ...line, key: crypto.randomUUID() }];
          })} /></CardContent>
      </Card>
      <RetailRepairSaleForm key={context.originalPosNo + ":" + context.serialNumber} context={context}
        intake={intake} lines={lines} setLines={setLines} serviceQuoteError={serviceQuoteError} />
    </>}
  </Stack>;
}
