import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle,
  Grid, MenuItem, TextField,
} from "@mui/material";
import { CustomDataTable, Transition } from "../../component/common/index";
import { all_item_columns } from "../../data/static";
import Route from "../../routes/Route";
import { useCommon } from "../../contexts/CommonContext";
import { LoaderDialog, Notification } from "../../ui/index";
import RepairFees from "./RepairFees";
import EditPricing from "./EditPricing";
import { getPricingPermissions } from "../../util/PermissionUtil";

const actionPermissions = {
  "Add New": "Create",
  Copy: "Create",
  Edit: "Update",
  Activate: "Update",
  Delete: "Delete",
};

const canPerform = (action, permissions = getPricingPermissions()) =>
  permissions.includes(actionPermissions[action]);

const statusLabel = (status) => status?.trim() || "Active";

async function request(method, path, body = null) {
  const response = await Route(method, path, localStorage.getItem("access_token"), body, null);
  if (!(response?.status >= 200 && response.status < 300)) throw response;
  return response.data;
}

const PricingDetails = () => {
  const { isMdUp } = useCommon();
  const [query, setQuery] = useState({
    page: 0, size: 20, search: "", status: "All", salesType: "All", sortModel: [],
  });
  const [result, setResult] = useState({ rows: [], totalElements: 0 });
  const [loadingPage, setLoadingPage] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState(null);
  const [dialog, setDialog] = useState(null);
  const { status, salesType, sortModel } = query;

  useEffect(() => {
    let current = true;
    async function loadPage() {
      setLoadingPage(true);
      const params = new URLSearchParams({ page: query.page, size: query.size });
      if (query.search) params.set("search", query.search);
      if (query.status !== "All") params.set("status", query.status);
      if (query.salesType !== "All") params.set("salesType", query.salesType);
      params.set("sortBy", query.sortModel[0]?.field || "pricing_id");
      params.set("sortDir", query.sortModel[0]?.sort || "desc");
      try {
        const data = await request("GET", `/Pricing?${params}`);
        if (!current) return;
        const pageMeta = data.page ?? data;
        if (!data.content.length && pageMeta.totalPages > 0 && query.page >= pageMeta.totalPages) {
          setQuery({ ...query, page: pageMeta.totalPages - 1 });
          return;
        }
        setResult({
          query,
          totalElements: pageMeta.totalElements,
          pagination: { page: pageMeta.number, pageSize: pageMeta.size },
          rows: data.content.map((item, index) => ({
            ...item, sl: pageMeta.number * pageMeta.size + index + 1, id: item.pricing_id,
            status: statusLabel(item.status), mrp: Number(item.mrp),
          })),
        });
      } catch {
        if (!current) return;
        setResult({ rows: [], totalElements: 0 });
        setNotice({ message: "Failed to load pricing", severity: "error" });
      } finally {
        if (current) setLoadingPage(false);
      }
    }
    loadPage();
    return () => { current = false; };
  }, [query]);

  const changeFilter = changes => {
    setQuery(previous => ({ ...previous, ...changes, page: 0 }));
  };

  const serverOptions = {
    paginationMode: "server",
    sortingMode: "server",
    filterMode: "server",
    rowCount: result.totalElements,
    paginationModel: result.query === query
      ? result.pagination
      : { page: query.page, pageSize: query.size },
    onPaginationModelChange: ({ page, pageSize }) => {
      setQuery(previous => ({
        ...previous, page: pageSize === previous.size ? page : 0, size: pageSize,
      }));
    },
    sortModel,
    onSortModelChange: model => changeFilter({ sortModel: model }),
    // The shared quick filter already debounces input by 500 ms.
    onFilterModelChange: model => changeFilter({
      search: (model.quickFilterValues || []).join(" ").trim(),
    }),
  };

  const onAction = useCallback((action, row) => {
    if (canPerform(action)) setDialog({ action, row });
  }, []);

  const columns = useMemo(() => {
    const permissions = getPricingPermissions();
    return all_item_columns(isMdUp, onAction, action => canPerform(action, permissions));
  }, [isMdUp, onAction]);
  const close = () => { if (!isLoading) setDialog(null); };
  const save = async (values) => {
    const { action, row } = dialog;
    if (!canPerform(action)) {
      setDialog(null);
      setNotice({ message: "You no longer have permission for this action.", severity: "error" });
      return;
    }
    const creating = action === "Add New" || action === "Copy";
    setIsLoading(true);
    try {
      if (creating) {
        await request("POST", "/Pricing", values);
      } else if (action === "Edit") {
        const query = new URLSearchParams({
          pricing_id: row.pricing_id, mrp: values.mrp,
          userId: localStorage.getItem("username"), variantCode: values.variantCode,
        });
        await request("PUT", `/Pricing/Update_Pricing?${query}`);
      } else if (action === "Activate") {
        await request("PUT", `/Pricing/${row.pricing_id}/activate`);
      } else if (action === "Delete") {
        await request("DELETE", `/Pricing/${row.pricing_id}`);
      }
      setDialog(null);
      const result = creating ? "created" : action === "Edit" ? "updated" : action === "Activate" ? "activated" : "deactivated";
      setNotice({ message: `Pricing ${result} successfully`, severity: "success" });
      setQuery(previous => ({ ...previous }));
    } catch (error) {
      const code = error?.response?.status ?? error?.status;
      let message = "Failed to save pricing";
      if (action === "Delete") message = "Failed to deactivate pricing";
      if (action === "Activate") message = "Failed to activate pricing";
      if ((creating || action === "Activate") && code === 409) message = "Active pricing already exists for this combination.";
      if (creating && code === 404) message = "Item not found. Check the item number.";
      setNotice({ message, severity: "error" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <Box sx={{ flexGrow: 1 }}>
        <Grid container spacing={4} alignItems="center" sx={{ px: 2 }}>
          <Grid item xs={12}>
            <Grid container spacing={2} alignItems="center">
              <Grid item xs={12} sm={4}>
                <TextField select fullWidth label="Status" value={status}
                  onChange={event => changeFilter({ status: event.target.value })}>
                  {["All", "Active", "In_Active"].map(value =>
                    <MenuItem key={value} value={value}>{value}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4}>
                <TextField select fullWidth label="Sales Type" value={salesType}
                  onChange={event => changeFilter({ salesType: event.target.value })}>
                  {["All", "Retail", "TRADE"].map(value =>
                    <MenuItem key={value} value={value}>{value}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid item xs={12} sm={4} textAlign="right">
                <RepairFees />
                {canPerform("Add New") && (
                  <Button variant="contained" onClick={() => onAction("Add New", {})}>Add New</Button>
                )}
              </Grid>
              <Grid item xs={12}>
                <CustomDataTable rows={result.rows} cols={columns} serverOptions={serverOptions} />
              </Grid>
            </Grid>
          </Grid>
        </Grid>
      </Box>
      {dialog && (dialog.action === "Delete" || dialog.action === "Activate" ? (
        <Dialog open fullWidth maxWidth="sm" onClose={close} TransitionComponent={Transition}>
          <DialogTitle>{dialog.action} - {dialog.row.item_number}</DialogTitle>
          <DialogContent>
            <Alert severity={dialog.action === "Delete" ? "warning" : "info"}>
              {`Are you sure you want to ${dialog.action.toLowerCase()} ${dialog.row.sales_type} pricing for ${dialog.row.item_number} (MOP ${dialog.row.mrp}, variant ${dialog.row.variant_code || "none"})?`}
            </Alert>
          </DialogContent>
          <DialogActions>
            <Button
              color={dialog.action === "Delete" ? "error" : "success"}
              variant="contained"
              disabled={isLoading}
              onClick={() => save()}
            >
              {dialog.action}
            </Button>
            <Button variant="outlined" onClick={close}>Cancel</Button>
          </DialogActions>
        </Dialog>
      ) : (
        <EditPricing action={dialog.action} details={dialog.row}
          onClose={close} onSave={save} isLoading={isLoading} />
      ))}
      {(isLoading || loadingPage) && <LoaderDialog open />}
      {notice && <Notification open {...notice} setOpen={() => setNotice(null)} />}
    </>
  );
};

export default PricingDetails;
