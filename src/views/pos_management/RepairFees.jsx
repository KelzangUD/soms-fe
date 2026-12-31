import { useState } from "react";
import {
  Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Table,
  TableBody, TableCell, TableContainer, TableHead, TableRow, TextField,
} from "@mui/material";
import Route from "../../routes/Route";
import { canManageRepairFees } from "../../util/PermissionUtil";

const base = "/warranty-repair/fee-bands";
const empty = { minimumPrice: "", maximumPrice: "", serviceCharge: "", effectiveFrom: "", effectiveTo: "" };
const fields = [
  ["minimumPrice", "Minimum price"], ["maximumPrice", "Maximum price (optional)"],
  ["serviceCharge", "Service charge"], ["effectiveFrom", "Effective from"], ["effectiveTo", "Effective to (optional)"],
];

export default function RepairFees() {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState([]);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!canManageRepairFees()) return null;
  const today = new Date().toLocaleDateString("sv-SE");

  async function request(method, suffix = "", body) {
    if (!canManageRepairFees()) throw new Error("Repair fee access is required.");
    const result = await Route(method, base + suffix, localStorage.getItem("access_token"),
      body, null, "application/json", undefined, { redirectOnForbidden: false });
    if (!(result?.status >= 200 && result.status < 300)) {
      const message = result?.response?.data?.message;
      throw new Error(typeof message === "string" ? message : "Unable to process repair fees. Check access and date or price overlaps.");
    }
    return result.data;
  }

  async function refresh(change) {
    setBusy(true);
    setError("");
    try {
      if (change) await change();
      setDraft(null);
      setRows([]);
      setRows(await request("GET"));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function save(event) {
    event.preventDefault();
    const { id, terms } = draft;
    refresh(() => request(id ? "PUT" : "POST", id ? "/" + id : "", {
      ...terms, maximumPrice: terms.maximumPrice || terms.maximumPrice === 0 ? terms.maximumPrice : null,
      effectiveTo: terms.effectiveTo || null,
    }));
  }

  return <>
    <Button disabled={busy} onClick={() => { setOpen(true); refresh(); }}>Manage Repair Fees</Button>
    <Dialog open={open} fullWidth maxWidth="md" onClose={() => !busy && setOpen(false)}>
      <DialogTitle>Repair fee bands</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error">{error}</Alert>}
        {draft ? <Stack component="form" id="fee-form" onSubmit={save} spacing={2} sx={{ pt: 1 }}>
          {fields.map(([key, label]) => {
            const date = key.startsWith("effective");
            return <TextField key={key} label={label} type={date ? "date" : "number"}
              required={key !== "maximumPrice" && key !== "effectiveTo"} disabled={busy}
              InputLabelProps={{ shrink: true }} value={draft.terms[key] ?? ""}
              inputProps={date ? { min: key === "effectiveTo" ? draft.terms.effectiveFrom || today : today }
                : { min: key === "serviceCharge" ? 0.01 : 0, step: 0.01 }}
              onChange={e => setDraft({ ...draft, terms: { ...draft.terms, [key]: e.target.value } })} />;
          })}
        </Stack> : <TableContainer><Table size="small">
          <TableHead><TableRow>{["Price range", "Charge", "Effective dates", "Status", "Actions"].map(label =>
            <TableCell key={label}>{label}</TableCell>)}</TableRow></TableHead>
          <TableBody>{rows.map(({ id, terms, status }) => <TableRow key={id}>
            <TableCell>{terms.minimumPrice} – {terms.maximumPrice ?? "No limit"}</TableCell>
            <TableCell>{terms.serviceCharge}</TableCell>
            <TableCell>{terms.effectiveFrom} – {terms.effectiveTo || "Ongoing"}</TableCell>
            <TableCell>{status}</TableCell>
            <TableCell>{status === "Active" && <>
              {terms.effectiveFrom > today && <Button disabled={busy} onClick={() => setDraft({ id, terms })}>Edit</Button>}
              <Button color="error" disabled={busy} onClick={() => {
                if (window.confirm("Deactivate this repair fee band?")) refresh(() => request("POST", "/" + id + "/deactivate"));
              }}>Deactivate</Button>
            </>}</TableCell>
          </TableRow>)}</TableBody>
        </Table></TableContainer>}
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => { setError(""); setDraft(null); if (!draft) setOpen(false); }}>
          {draft ? "Cancel" : "Close"}
        </Button>
        {draft ? <Button disabled={busy} type="submit" form="fee-form">Save</Button>
          : <Button disabled={busy || !!error} onClick={() => setDraft({ terms: empty })}>New fee band</Button>}
      </DialogActions>
    </Dialog>
  </>;
}
