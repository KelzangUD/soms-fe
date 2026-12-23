import { useState } from "react";
import {
  Accordion, AccordionDetails, AccordionSummary, Alert, Box, Button,
  Dialog, Grid, MenuItem, TextField, Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { LoadingButton } from "@mui/lab";
import { Transition } from "../../component/common/index";

const defaults = [
  ["type", "Type", "ITEM"],
  ["uom", "UOM", "Number"],
  ["minimumQuantity", "Minimum Quantity", "1.00", "number"],
  ["maximumQuantity", "Maximum Quantity", "1.00", "number"],
  ["unitPrice", "Unit Price", "0.00", "number"],
  ["taxPercentage", "Tax Percentage", "0.00", "number"],
  ["priceExclTax", "Price Excl. Tax", "0.00", "number"],
  ["currencyCode", "Currency Code", ""],
];

function sourceValue(row, key) {
  const snake = key.replace(/[A-Z]/g, letter => "_" + letter.toLowerCase());
  return row[snake] ?? row[key];
}

const EditPricing = ({ action, details, onClose, onSave, isLoading }) => {
  const edit = action === "Edit";
  const copy = action === "Copy";
  const read = key => sourceValue(details, key);
  const [values, setValues] = useState(() => ({
    itemNumber: details.item_number ?? "",
    salesType: details.sales_type ?? "",
    customerType: read("customerType") ?? "",
    mrp: details.mrp ?? "",
    variantCode: details.variant_code ?? "",
    ...Object.fromEntries(defaults.map(([key, , fallback]) => [key, read(key) ?? fallback])),
  }));
  const missing = copy ? defaults.filter(([key]) => read(key) == null).map(([, label]) => label) : [];
  const field = key => ({
    fullWidth: true,
    value: values[key],
    onChange: event => setValues({ ...values, [key]: event.target.value }),
  });

  const submit = event => {
    event.preventDefault();
    const price = { mrp: Number(values.mrp), variantCode: values.variantCode };
    if (edit) return onSave(price);
    const body = { ...values, ...price, itemNumber: values.itemNumber.trim() };
    for (const key of Object.keys(body)) {
      if (body[key] === "") delete body[key];
    }
    for (const [key, , , type] of defaults) {
      if (type === "number" && key in body) body[key] = Number(body[key]);
    }
    onSave(body);
  };

  return (
    <Dialog fullWidth maxWidth="xl" open onClose={onClose} TransitionComponent={Transition}>
      <Box component="form" onSubmit={submit} sx={{ width: "100%" }}>
        <Grid container paddingX={4} paddingY={2}
          sx={{ backgroundColor: theme => theme.palette.bg.light, color: "#fff" }}>
          <Typography variant="subtitle1">{action} Pricing</Typography>
        </Grid>
        <Grid container padding={4} spacing={2}>
          {edit && (
            <Grid item xs={12} md={4}>
              <TextField fullWidth label="Description" value={details.description ?? ""} disabled />
            </Grid>
          )}
          <Grid item xs={12} md={edit ? 2 : 3}>
            <TextField label="Item Number" {...field("itemNumber")} autoFocus={!copy && !edit}
              required disabled={copy || edit} inputProps={{ pattern: ".*\\S.*" }} />
          </Grid>
          <Grid item xs={12} md={edit ? 2 : 3}>
            {edit ? <TextField fullWidth label="Current MOP" value={details.mrp} disabled /> :
              copy ? <TextField label="Sales Type" {...field("salesType")} disabled /> :
              <TextField select required label="Sales Type" {...field("salesType")}>
                <MenuItem value="Retail">Retail</MenuItem>
                <MenuItem value="TRADE">TRADE</MenuItem>
              </TextField>}
          </Grid>
          <Grid item xs={12} md={edit ? 2 : 3}>
            <TextField label={edit ? "New MOP" : "MOP"} {...field("mrp")} required
              type="number" inputProps={{ step: "any", min: 0 }} autoFocus={copy || edit} />
          </Grid>
          <Grid item xs={12} md={edit ? 2 : 3}>
            <TextField label="Variant Code" {...field("variantCode")} />
          </Grid>
          {missing.length > 0 && (
            <Grid item xs={12}>
              <Alert severity="warning">
                The source did not provide {missing.join(", ")}. These fields use the defaults shown below.
              </Alert>
            </Grid>
          )}
          {!edit && (
            <Grid item xs={12}>
              <Accordion defaultExpanded={copy}>
                <AccordionSummary expandIcon={<ExpandMoreIcon />}>Defaults</AccordionSummary>
                <AccordionDetails>
                  <Grid container spacing={2}>
                    {copy && <Grid item xs={12} md={3}>
                      <TextField label="Customer Type" {...field("customerType")} disabled />
                    </Grid>}
                    {defaults.map(([key, label, , type]) => (
                      <Grid item xs={12} md={3} key={key}>
                        <TextField label={label} {...field(key)} disabled={copy}
                          type={type || "text"}
                          inputProps={{ step: "any" }} />
                      </Grid>
                    ))}
                  </Grid>
                </AccordionDetails>
              </Accordion>
            </Grid>
          )}
        </Grid>
        <Grid container justifyContent="flex-end" paddingY={1} paddingX={4} marginBottom={2}>
          <LoadingButton variant="contained" type="submit" sx={{ mr: 2 }} loading={isLoading}>
            {edit ? "Update" : "Save"}
          </LoadingButton>
          <Button variant="outlined" onClick={onClose} color="error">Close</Button>
        </Grid>
      </Box>
    </Dialog>
  );
};

export default EditPricing;
