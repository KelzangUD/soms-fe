import React, { useState, useEffect } from "react";
import { Box, Grid, IconButton, Button, FormControl } from "@mui/material";
import VisibilityIcon from "@mui/icons-material/Visibility";
import EditIcon from "@mui/icons-material/Edit";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import dayjs from "dayjs";
import ViewTransferOrder from "./ViewTransferOrder";
import UpdateTransferOrder from "./UpdateTransferOrder";
import { RenderStatus, LoaderDialog, Notification } from "../../ui/index";
import { CustomDataTable } from "../../component/common/index";
import Route from "../../routes/Route";
import { useCommon } from "../../contexts/CommonContext";
import { dateFormatterTwo } from "../../util/CommonUtil";

const TransferOrderOutward = () => {
  const empID = localStorage.getItem("username");
  const access_token = localStorage.getItem("access_token");
  const { isMdUp } = useCommon();
  const [transferOrderList, setTransferOrderList] = useState([]);
  const [transferOrderDetails, setTransferOrderDetails] = useState({});
  const [view, setView] = useState(false);
  const [edit, setEdit] = useState(false);
  const [params, setParams] = useState({
    fromDate: dateFormatterTwo(new Date()),
    toDate: dateFormatterTwo(new Date()),
  });
  const [showNotification, setShowNotification] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState("");
  const [severity, setSeverity] = useState("info");
  const [isLoading, setIsLoading] = useState(false);

  const fetchTransferOrderDetails = async (transferOrderNo, action) => {
    try {
      const res = await Route(
        "GET",
        `/transferOrder/viewInTransitTransferOrderDetails?transferOrderNo=${transferOrderNo}`,
        access_token,
        null,
        null
      );
      if (res?.status === 200) {
        setTransferOrderDetails(res?.data);
        if (action === "edit") setEdit(true);
        else setView(true);
      }
    } catch (err) {
      setNotificationMsg("Failed To Fetch Sales All Report");
      setSeverity("error");
      setShowNotification(true);
    }
  };
  const viewHandle = (params) => {
    fetchTransferOrderDetails(params?.row?.transfer_order_no, "view");
  };
  const editHandle = (params) => {
    fetchTransferOrderDetails(params?.row?.transfer_order_no, "edit");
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
      flex: isMdUp ? 1.6 : undefined,
      width: isMdUp ? undefined : 160,
    },
    {
      field: "transfer_from_code",
      headerName: "Transfer From Code",
      flex: isMdUp ? 2.5 : undefined,
      width: isMdUp ? undefined : 250,
    },
    {
      field: "transfer_to_code",
      headerName: "Transfer To Code",
      flex: isMdUp ? 2.5 : undefined,
      width: isMdUp ? undefined : 250,
    },
    {
      field: "posted_date",
      headerName: "Posted Date",
      flex: isMdUp ? 1 : undefined,
      width: isMdUp ? undefined : 120,
    },
    {
      field: "status",
      headerName: "Status",
      flex: isMdUp ? 1.2 : undefined,
      width: isMdUp ? undefined : 120,
      renderCell: (params) => <RenderStatus status={params?.row?.status} />,
    },
    {
      field: "action",
      headerName: "Action",
      flex: isMdUp ? 1 : undefined,
      width: isMdUp ? undefined : 100,
      renderCell: (params) => (
        <>
          {params?.row?.status === "In-Transit" && (
            <IconButton
              aria-label="edit transfer order"
              size="small"
              onClick={() => editHandle(params)}
              color="success"
            >
              <EditIcon fontSize="inherit" />
            </IconButton>
          )}
          <IconButton
            aria-label="view"
            size="small"
            onClick={() => viewHandle(params)}
            color="primary"
          >
            <VisibilityIcon fontSize="inherit" />
          </IconButton>
        </>
      ),
    },
  ];

  const fetchTransferOrderOutward = async (showLoader = true) => {
    if (showLoader) setIsLoading(true);
    try {
      const res = await Route(
        "GET",
        `/transferOrder/viewTransferOrderOutwardList/${empID}`,
        access_token,
        null,
        null
      );
      if (res?.status === 200) {
        const fromDate = params.fromDate;
        const toDate = params.toDate;
        const rows = (res?.data || []).map((item, index) => ({
            id: index,
            sl: index + 1,
            transfer_order_no: item?.transfer_Order_Number,
            transfer_from_code: item?.transfer_From_Name,
            transfer_to_code: item?.transfer_To_Name,
            posted_date: item?.stringTransferDate,
            status: item?.status,
          }));
        setTransferOrderList(rows.filter((row) => {
          const postedDate = row.posted_date || "";
          const dateParts = postedDate.split("-");
          const normalizedDate = dateParts.length === 3 && dateParts[0].length === 2
            ? `${dateParts[2]}-${dateParts[1]}-${dateParts[0]}`
            : postedDate;
          return normalizedDate >= fromDate && normalizedDate <= toDate;
        }));
      }
    } catch (err) {
      setNotificationMsg("Failed To Fetch Sales All Report");
      setSeverity("error");
      setShowNotification(true);
    } finally {
      if (showLoader) setIsLoading(false);
    }
  };
  useEffect(() => {
    fetchTransferOrderOutward();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const fromDateHandle = (value) => {
    if (!value?.isValid?.()) return;
    setParams((prev) => ({ ...prev, fromDate: dateFormatterTwo(value.toDate()) }));
  };
  const toDateHandle = (value) => {
    if (!value?.isValid?.()) return;
    setParams((prev) => ({ ...prev, toDate: dateFormatterTwo(value.toDate()) }));
  };
  const updateSuccessHandle = (message) => {
    setNotificationMsg(message);
    setSeverity("success");
    setShowNotification(true);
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
                <Grid item container xs={12} spacing={1} alignItems="center">
                  <Grid item xs={4} md={2}>
                    <FormControl fullWidth>
                      <LocalizationProvider dateAdapter={AdapterDayjs}>
                        <DatePicker
                          label="From*"
                          value={dayjs(params.fromDate)}
                          onChange={fromDateHandle}
                        />
                      </LocalizationProvider>
                    </FormControl>
                  </Grid>
                  <Grid item xs={4} md={2}>
                    <FormControl fullWidth>
                      <LocalizationProvider dateAdapter={AdapterDayjs}>
                        <DatePicker
                          label="To*"
                          value={dayjs(params.toDate)}
                          minDate={dayjs(params.fromDate)}
                          onChange={toDateHandle}
                        />
                      </LocalizationProvider>
                    </FormControl>
                  </Grid>
                  <Grid item xs={2}>
                    <Button variant="contained" onClick={fetchTransferOrderOutward}>
                      Search
                    </Button>
                  </Grid>
                </Grid>
                <Grid item container alignItems="center" xs={12}>
                  <CustomDataTable
                    rows={transferOrderList}
                    cols={transfer_order_columns}
                  />
                </Grid>
              </Grid>
            </Box>
          </Grid>
        </Grid>
      </Box>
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
          fetchTransferOrderList={() => fetchTransferOrderOutward(false)}
          transferOrderDetails={transferOrderDetails}
          destinationOnly
          onUpdateSuccess={updateSuccessHandle}
        />
      )}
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

export default TransferOrderOutward;

