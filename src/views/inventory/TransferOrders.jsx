import React, { useState, useEffect } from "react";
import {
  Box, Button, Dialog, DialogActions, DialogContent, DialogContentText,
  DialogTitle, Grid, IconButton, Tooltip,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import AddIcon from "@mui/icons-material/Add";
import EditIcon from "@mui/icons-material/Edit";
import LocalShippingIcon from "@mui/icons-material/LocalShipping";
import VisibilityIcon from "@mui/icons-material/Visibility";
import CreateTransferOrder from "./CreateTransferOrder";
import ViewTransferOrder from "./ViewTransferOrder";
import UpdateTransferOrder from "./UpdateTransferOrder";
import { LoaderDialog, Notification, RenderStatus } from "../../ui/index";
import { CustomDataTable } from "../../component/common/index";
import Route from "../../routes/Route";
import { useCommon } from "../../contexts/CommonContext";

const canDelete = (row) =>
  row?.status === "Not Shipped" && Boolean(row.transfer_order_no);

const TransferOrders = () => {
  const empID = localStorage.getItem("username");
  const access_token = localStorage.getItem("access_token");
  const { isMdUp } = useCommon();
  const userDetails = JSON.parse(localStorage.getItem("userDetails"));
  const [showNotification, setShowNotification] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState("");
  const [severity, setSeverity] = useState("info");
  const [open, setOpen] = useState(false);
  const [viewTransferOrderList, setViewTransferOrderList] = useState([]);
  const [edit, setEdit] = useState(false);
  const [view, setView] = useState(false);
  const [transferOrderDetails, setTransferOrderDetails] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [deleteOrderNo, setDeleteOrderNo] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const updateSuccessHandle = (message) => {
    setNotificationMsg(message);
    setSeverity("success");
    setShowNotification(true);
  };
  const selectedOrder = viewTransferOrderList.find(
    (order) => order.transfer_order_no === deleteOrderNo
  );

  const fetchTransferOrderList = async (showLoader = true) => {
    if (showLoader) setIsLoading(true);
    try {
      const res = await Route(
        "GET",
        `/transferOrder/viewTransferOrderList/${empID}`,
        access_token,
        null,
        null
      );
      if (res?.status !== 200) throw res;
      setViewTransferOrderList(
        res?.data?.map((item, index) => ({
          id: index,
          sl: index + 1,
          transfer_order_no: item?.transfer_Order_Number,
          transfer_from_code: item?.transfer_From_Name,
          transfer_to_code: item?.transfer_To_Name,
          posted_date: item?.stringTransferDate,
          status: item?.status,
        }))
      );
    } catch (err) {
      setNotificationMsg("Failed to load transfer orders. Please refresh the page.");
      setSeverity("error");
      setShowNotification(true);
    } finally {
      if (showLoader) setIsLoading(false);
    }
  };

  const confirmDelete = async () => {
    if (isDeleting || !canDelete(selectedOrder)) return;
    setIsDeleting(true);
    try {
      const res = await Route(
        "DELETE",
        `/transferOrder/deleteTransferOrder?transferOrderNo=${encodeURIComponent(deleteOrderNo)}`,
        access_token,
        undefined,
        null
      );
      if (res?.status !== 200) throw res;
      setViewTransferOrderList((orders) =>
        orders.filter((order) => order.transfer_order_no !== deleteOrderNo)
      );
      setSeverity("success");
      setNotificationMsg(res.data?.responseText || "Transfer order deleted.");
      setShowNotification(true);
      await fetchTransferOrderList(false);
    } catch (err) {
      setSeverity("error");
      setNotificationMsg(
        err?.response?.data?.responseText || err?.data?.responseText ||
          "Unable to delete transfer order."
      );
      setShowNotification(true);
    } finally {
      setDeleteOrderNo(null);
      setIsDeleting(false);
    }
  };

  const fetchViewTransferOrderDetails = async (transferOrderNo, type) => {
    const res = await Route(
      "GET",
      `/transferOrder/viewTransferOrderDetails?transferOrderNo=${transferOrderNo}`,
      access_token,
      null,
      null
    );
    if (res?.status === 200) {
      setTransferOrderDetails(res?.data);
      type === "view" ? setView(true) : setEdit(true);
    }
  };
  const updateTransferOrderShipment = async (transferOrderNo) => {
    const res = await Route(
      "PUT",
      `/transferOrder/transferOrderShipment?transferOrderNo=${transferOrderNo}&empId=${empID}`,
      access_token,
      null,
      null
    );
    if (res?.status === 200) {
      const response = await Route(
        "GET",
        `/transferOrder/viewTransferOrderList/${empID}`,
        access_token,
        null,
        null
      );
      if (response?.status === 200) {
        setViewTransferOrderList(
          response?.data?.map((item, index) => ({
            id: index,
            sl: index + 1,
            transfer_order_no: item?.transfer_Order_Number,
            transfer_from_code: item?.transfer_From_Name,
            transfer_to_code: item?.transfer_To_Name,
            posted_date: item?.stringTransferDate,
            status: item?.status,
          }))
        );
        setSeverity("success");
        setNotificationMsg(res?.data?.responseText);
        setShowNotification(true);
      }
    } else {
      setSeverity("error");
      setNotificationMsg(res?.response?.data?.responseText);
      setShowNotification(true);
    }
  };
  const editHandle = (params) => {
    fetchViewTransferOrderDetails(params?.row?.transfer_order_no, "edit");
  };
  const viewHandle = (params) => {
    fetchViewTransferOrderDetails(params?.row?.transfer_order_no, "view");
  };
  const shipHandle = (params) => {
    updateTransferOrderShipment(params?.row?.transfer_order_no);
  };
  const transfer_order_columns = [
    {
      field: "sl",
      headerName: "Sl. No",
      flex: isMdUp ? 0.4 : undefined,
      width: isMdUp ? undefined : 80,
    },
    {
      field: "transfer_order_no",
      headerName: "Transfer Order No",
      flex: isMdUp ? 2 : undefined,
      width: isMdUp ? undefined : 200,
    },
    {
      field: "transfer_from_code",
      headerName: "Transfer From Code",
      flex: isMdUp ? 2.4 : undefined,
      width: isMdUp ? undefined : 240,
    },
    {
      field: "transfer_to_code",
      headerName: "Transfer To Code",
      flex: isMdUp ? 2.4 : undefined,
      width: isMdUp ? undefined : 240,
    },
    {
      field: "posted_date",
      headerName: "Posted Date",
      flex: isMdUp ? 1.5 : undefined,
      width: isMdUp ? undefined : 150,
    },
    {
      field: "status",
      headerName: "Status",
      flex: isMdUp ? 1.3 : undefined,
      width: isMdUp ? undefined : 130,
      renderCell: (params) => <RenderStatus status={params?.row?.status} />,
    },
    {
      field: "action",
      headerName: "Action",
      minWidth: 150,
      flex: isMdUp ? 1.5 : undefined,
      width: isMdUp ? undefined : 150,
      renderCell: (params) => (
        <>
          <IconButton
            aria-label="edit"
            size="small"
            onClick={() => editHandle(params)}
            color="success"
          >
            <EditIcon fontSize="inherit" />
          </IconButton>
          <IconButton
            aria-label="view"
            size="small"
            onClick={() => viewHandle(params)}
            color="primary"
          >
            <VisibilityIcon fontSize="inherit" />
          </IconButton>
          <IconButton
            aria-label="ship"
            size="small"
            onClick={() => shipHandle(params)}
            color="secondary"
          >
            <LocalShippingIcon fontSize="inherit" />
          </IconButton>
          <Tooltip title={canDelete(params.row) ? "Delete Transfer Order" : "Only Not Shipped orders can be deleted"}>
            <span>
              <IconButton
                aria-label={`Delete transfer order ${params.row.transfer_order_no}`}
                size="small"
                color="error"
                disabled={!canDelete(params.row) || isDeleting}
                onClick={() => setDeleteOrderNo(params.row.transfer_order_no)}
              >
                <DeleteIcon fontSize="inherit" />
              </IconButton>
            </span>
          </Tooltip>
        </>
      ),
    },
  ];
  useEffect(() => {
    fetchTransferOrderList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
                <Grid
                  item
                  xs={12}
                  sx={{ display: "flex", justifyContent: "flex-end" }}
                >
                  <Button
                    variant="contained"
                    color="primary"
                    endIcon={<AddIcon />}
                    onClick={() => setOpen(true)}
                  >
                    Add New
                  </Button>
                </Grid>
                <Grid item container alignItems="center" xs={12}>
                  <CustomDataTable
                    rows={viewTransferOrderList}
                    cols={transfer_order_columns}
                  />
                </Grid>
              </Grid>
            </Box>
          </Grid>
        </Grid>
      </Box>
      {open && (
        <CreateTransferOrder
          open={open}
          setOpen={setOpen}
          fetchTransferOrderList={fetchTransferOrderList}
          userDetails={userDetails}
        />
      )}
      {view && (
        <ViewTransferOrder
          open={view}
          setOpen={setView}
          transferOrderDetails={transferOrderDetails}
        />
      )}
      {edit && (
        <UpdateTransferOrder
          open={edit}
          setOpen={setEdit}
          fetchTransferOrderList={() => fetchTransferOrderList(false)}
          transferOrderDetails={transferOrderDetails}
          onUpdateSuccess={updateSuccessHandle}
        />
      )}
      <Dialog
        open={canDelete(selectedOrder)}
        onClose={() => !isDeleting && setDeleteOrderNo(null)}
        aria-labelledby="delete-order-title"
        aria-describedby="delete-order-description"
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle id="delete-order-title" sx={{ display: "flex", gap: 1, alignItems: "center" }}>
          <WarningAmberIcon color="warning" />
          Delete transfer order?
        </DialogTitle>
        <DialogContent>
          <DialogContentText id="delete-order-description">
            Are you sure you want to delete transfer order <strong>{deleteOrderNo}</strong>?
            This action cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button autoFocus disabled={isDeleting} onClick={() => setDeleteOrderNo(null)}>
            Cancel
          </Button>
          <Button variant="contained" color="error" disabled={isDeleting} onClick={confirmDelete}>
            {isDeleting ? "Deleting…" : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>
      {showNotification && (
        <Notification
          open={showNotification}
          setOpen={setShowNotification}
          message={notificationMsg}
          severity={severity}
        />
      )}
      {isLoading && <LoaderDialog open={isLoading} />}
    </>
  );
};

export default TransferOrders;
