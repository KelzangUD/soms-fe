import React, { useState, useEffect } from "react";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  FormHelperText,
  Grid,
  TextField,
  MenuItem,
  FormControl,
  InputLabel,
  IconButton,
  Select,
  Typography,
} from "@mui/material";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import AddBoxIcon from "@mui/icons-material/AddBox";
import FileUploadIcon from "@mui/icons-material/FileUpload";
import FileDownloadIcon from "@mui/icons-material/FileDownload";
import AddLineItem from "./AddLineItem";
import WarrantyRepairIntake from "./WarrantyRepairIntake";
import EditLineItem from "./EditLineItem";
import {
  Notification,
  LoaderDialog,
  ItemsNotFoundDialog,
  VisuallyHiddenInputComponent,
  SuccessNotification,
  Title,
} from "../../ui/index";
import {
  LineItemsTable,
  PaymentDetailsTable,
} from "../../component/pos_management/index";
import Route from "../../routes/Route";
import dayjs from "dayjs";
import { dateFormatter, downloadSampleHandle } from "../../util/CommonUtil";
import { useCommon } from "../../contexts/CommonContext";

const formatAmount = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount.toFixed(2) : "0.00";
};

const toCents = (value) => Math.round((Number(value) || 0) * 100);

const SalesOrder = () => {
  const {
    salesType,
    productsType,
    paymentType,
    fetchBankBasedOnPaymentType,
    banks,
    emiType, // Added by Tula
  } = useCommon();
  const user = localStorage.getItem("username");
  const userDetails = JSON.parse(localStorage?.getItem("userDetails"));
  const access_token = localStorage.getItem("access_token");
  const [showNotification, setShowNotification] = useState(false);
  const [notificationMsg, setNotificationMsg] = useState("");
  const [severity, setSeverity] = useState("info");
  const [isLoading, setIsLoading] = useState(false);
  const [openDialog, setOpenDialog] = useState(false);
  const [edit, setEdit] = useState(false);
  const [editLineItemIndex, setEditLineItemIndex] = useState(null);
  const [editDetails, setEditDetails] = useState({});
  const [customersList, setCustomersList] = useState([]);
  const [retailCustomerId, setRetailCustomerId] = useState(null);
  const [salesOrderDetails, setSalesOrderDetails] = useState({
    pos_no: "",
    postingDate: dateFormatter(new Date().toDateString()),
    salesType: "",
    productType: "",
    mobileNo: "",
    customerNumber: "",
    customerName: "",
    address: "",
    address1: "",
    city: "",
    serviceRemarks: "",
    advanceNo: "",
    advanceAmt: 0,
    adjType: "",
    storeName: userDetails?.regionName,
    advance_no: "",
    advance_amount: "",
    adj_type: "",
    amount: "",
    item_Number: "",
    interest: "",
    customerTypeId: "",
    customerTPNo: "",
    customerCID: "",
    customerGSTNo: "",
    emiType: "", //Added by Tula
  });
  const [linesAmount, setLinesAmount] = useState({
    grossTotal: 0.0,
    taxAmt: 0.0,
    discountedAmount: 0.0,
    advanceTaxAmount: 0.0,
    tdsAmount: 0.0,
    netAmount: 0.0,
    downPayment: 0.0,
  });
  const [paymentLines, setPaymentLines] = useState([]);
  const [paymentLinesItem, setPaymentLinesItem] = useState({
    paymentAmount: "0.00",
    paymentTypeItem: "",
    paymentType: "",
    paymentTypeName: "",
    bankItem: "",
    bankAccountNumber: "",
    chequeNumber: "",
    chequeDate: "",
    cardNumber: "",
    emiRefrenceNo: "",
    chequeCopy: "",
  });
  const [bulkUpload, setBulkUpload] = useState(false);
  const [lineItems, setLineItems] = useState([]);
  const [itemsNotFound, setItemsNotFound] = useState([]);
  const [openItemsNotFoundDialog, setOpenItemsNotFoundDialog] = useState(false);
  const [isFileUploaded, setIsFileUploaded] = useState(false);
  const [emiList, setEmiList] = useState([]);
  const [responseData, setResponseData] = useState({});
  const [lineItemDetail, setLineItemDetail] = useState({
    priceLocator: "",
    mrp: "",
    discPercentage: "",
    tdsAmount: "",
    discountedAmount: "",
    sellingPrice: "",
    taxPercentage: "",
    additionalDiscount: "",
    amountExclTax: "",
    advanceTaxAmount: "",
    volumeDiscount: "",
    itemTotalAddedQty: "",
    lineItemAmt: "",
    available: "",
    serialNoStatus: "",
    taxAmt: "",
    priceLocatorDTOs: "",
    pricedIdForVarientCode: "",
    serviceCharge: 0,
  });
  const [emiDuration, setEmiDuration] = useState({
    emiCycle: null,
    emiNo: null,
    item_Number: null,
    amount: null,
    interest: null,
    status: null,
    fromDate: dateFormatter(new Date()),
    toDate: "",
    emiEligibleStatus: null,
    emiCustomerType: null,
    emiType: null,
  });
  const [downPaymentStatus, setDownPaymentStatus] = useState("Yes");

  const getCustomerNumber = (customer) =>
    customer?.customer_NUMBER ||
    customer?.customerNumber ||
    customer?.customerCode ||
    "";

  const fetchCustomersList = async () => {
    const res = await Route(
      "GET",
      `/Customer/Common/Fetch_All_Customers?salesType=${salesOrderDetails?.salesType}&userId=${user}`,
      access_token,
      null,
      null,
    );

    if (res?.status === 200) {
      if (res?.data?.length === 0) {
        setNotificationMsg("Customers Not Found");
        setSeverity("info");
        setShowNotification(true);
      } else {
        setCustomersList(res?.data);

        // Retail sales use the default retail customer account. Load its code
        // immediately so it is included in the sales header submitted to the API.
        if (salesOrderDetails?.salesType === 1) {
          const customerID = res?.data?.[0]?.customerId;
          setRetailCustomerId(customerID || null);

          const customerNumberFromList = getCustomerNumber(res?.data?.[0]);
          if (customerNumberFromList) {
            setSalesOrderDetails((prev) => ({
              ...prev,
              customerNumber:
                prev.salesType === 1
                  ? customerNumberFromList
                  : prev.customerNumber,
            }));
          }

          if (customerID) {
            const customerRes = await Route(
              "GET",
              `/Customer/Common/Fetch_Customer_Dtls?customerId=${customerID}`,
              access_token,
              null,
              null,
            );

            if (customerRes?.status === 200) {
              setSalesOrderDetails((prev) =>
                prev.salesType === 1
                  ? {
                      ...prev,
                      customerNumber: getCustomerNumber(customerRes?.data),
                      customerTypeId: customerRes?.data?.customerTypeId,
                    }
                  : prev,
              );
            }
          }
        }
      }
    }
  };

  const fetchCustomersDetails = async (customerID) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      mobileNo: "",
      customerNumber: "",
      address: "",
      address1: "",
      city: "",
      customerTypeId: "",
    }));
    const res = await Route(
      "GET",
      `/Customer/Common/Fetch_Customer_Dtls?customerId=${customerID}`,
      access_token,
      null,
      null,
    );
    if (res?.status === 200) {
      setSalesOrderDetails((prev) => ({
        ...prev,
        mobileNo: res?.data?.mobile_NUMBER,
        customerNumber: getCustomerNumber(res?.data),
        address: res?.data?.address1,
        address1: res?.data?.address2,
        city: res?.data?.city,
        customerTypeId: res?.data?.customerTypeId,
      }));
    }
  };
  const fetchEMIList = async (employeeCode) => {
    const res = await Route(
      "GET",
      `/SalesOrder/GetEMIList?employeeCode=${employeeCode}`,
      access_token,
      null,
      null,
    );
    setIsLoading(true);
    try {
      if (res?.status === 200) {
        setEmiList(res?.data);
      }
    } catch (err) {
      setNotificationMsg("Error", err);
      setSeverity("error");
      setShowNotification(true);
    } finally {
      setIsLoading(false);
    }
  };
  const fetchItemDescription = async (itemNo) => {
    const res = await Route(
      "GET",
      `/SalesOrder/FetchByDescription?salesType=${salesOrderDetails?.salesType}&storeName=${userDetails?.regionName}&item=${itemNo}&subInventory=${userDetails?.subInventory}&locator=${userDetails?.locator}&serialNo&qty=1`,
      access_token,
      null,
      null,
    );
    if (res?.status === 200) {
      setLineItemDetail((prev) => ({
        ...prev,
        description: res?.data?.description,
        priceLocator: res?.data?.priceLocator,
        mrp: res?.data?.mrp,
        discPercentage: res?.data?.discPercentage,
        tdsAmount: parseInt(res?.data?.tdsAmount),
        discountedAmount: res?.data?.discountAmt,
        sellingPrice: res?.data?.sellingPrice,
        taxPercentage: parseInt(res?.data?.taxPercentage),
        additionalDiscount: parseInt(res?.data?.additionalDiscount),
        amountExclTax: res?.data?.amountExclTax,
        advanceTaxAmount: res?.data?.advanceTaxAmount,
        volumeDiscount: res?.data?.volumeDiscount,
        itemTotalAddedQty: res?.data?.itemTotlaAddedQty,
        lineItemAmt: res?.data?.lineItemAmt,
        available: res?.data?.available,
        serialNoStatus: res?.data?.serialNoStatus,
        taxAmt: res?.data?.taxAmount,
        priceLocatorDTOs: res?.data?.priceLocatorDTOs,
        pricedIdForVarientCode: res?.data?.pricedIdForVarientCode,
        serviceCharge: res?.data?.serviceCharge,
      }));
    }
  };
  const fetchEMIDetails = async (emiNo) => {
    const res = await Route(
      "GET",
      `/SalesOrder/GetEMIDetails?emiNo=${emiNo}`,
      access_token,
      null,
      null,
    );
    setIsLoading(true);
    try {
      if (res?.status === 200) {
        fetchItemDescription(res?.data[0]?.item_Number);
        setSalesOrderDetails((prev) => ({
          ...prev,
          amount: res?.data[0]?.amount,
          item_Number: res?.data[0]?.item_Number,
          interest: res?.data[0]?.interest,
        }));
      }
    } catch (err) {
      setNotificationMsg("Error", err);
      setSeverity("error");
      setShowNotification(true);
    } finally {
      setIsLoading(false);
    }
  };
  const fetchProductDetailsBasedOnItemList = async (file) => {
    setIsLoading(true);
    try {
      let data = new FormData();
      data.append("storeName", userDetails?.regionName);
      data.append("File", file);
      const res = await Route(
        "POST",
        `/SalesOrder/Product_Details`,
        access_token,
        data,
        null,
        "multipart/form-data",
      );
      if (res?.status === 200) {
        const foundItems = [];
        const notFoundItems = [];
        res?.data?.forEach((item) => {
          if (item?.remarks !== "Not-Available") {
            foundItems.push({
              priceLocator: item?.priceLocator,
              mrp: parseFloat(item?.mrp),
              discPercentage: parseFloat(item?.discPercentage),
              tdsAmount: parseFloat(item?.tdsAmount),
              discountedAmount: parseFloat(item?.discountAmt),
              sellingPrice: item?.sellingPrice,
              taxPercentage: parseFloat(item?.taxPercentage),
              additionalDiscount: parseFloat(item?.additionalDiscount),
              amountExclTax: item?.amountExclTax,
              advanceTaxAmount: item?.advanceTaxAmount,
              volumeDiscount: item?.volumeDiscount,
              itemTotalAddedQty: item?.itemTotlaAddedQty,
              lineItemAmt: parseFloat(item?.lineItemAmt),
              available: item?.available,
              serialNoStatus: item?.serialNoStatus,
              taxAmt: item?.taxAmount,
              priceLocatorDTOs: item?.priceLocatorDTOs,
              description: item?.description,
              itemNo: item?.itemNo,
              qty: 1,
              serialNo: item?.serialNo,
              subInventoryId: item?.sub_Inventory,
              locatorId: item?.locator,
              pricedIdForVarientCode: item?.pricedIdForVarientCode,
              installmentAmount: item?.installmentAmount,
              payableAmount: item?.payableAmount,
              emiInterestRate: item?.emiInterestRate,
              upiAmt: item?.upiAmt,
            });
          } else {
            notFoundItems.push({
              serialNo: item?.serialNo,
            });
          }
        });
        setLineItems(foundItems);
        if (notFoundItems?.length > 0) {
          setItemsNotFound(notFoundItems);
          setOpenItemsNotFoundDialog(true);
        }
      }
    } catch (error) {
      setNotificationMsg("Error", error);
      setSeverity("error");
      setShowNotification(true);
    } finally {
      setIsLoading(false);
    }
  };
  useEffect(() => {
    salesOrderDetails?.salesType !== "" && fetchCustomersList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesOrderDetails?.salesType, user]);
  useEffect(() => {
    fetchBankBasedOnPaymentType(paymentLinesItem?.paymentType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentLinesItem?.paymentType]);
  useEffect(() => {
    setPaymentLinesItem((prev) => ({
      ...prev,
      paymentAmount:
        salesOrderDetails?.salesType === 5
          ? formatAmount(linesAmount?.actualDownPayment)
          : formatAmount(linesAmount?.netAmount),
    }));
  }, [
    salesOrderDetails?.salesType,
    linesAmount?.actualDownPayment,
    linesAmount?.netAmount,
  ]);
  const salesTypeHandle = (e) => {
    resetStateHandle();
    setSalesOrderDetails((prev) => ({
      ...prev,
      salesType: parseInt(e?.target?.value),
    }));
    e?.target?.value === "2" ? setBulkUpload(true) : setBulkUpload(false);
    (e?.target?.value === "5" || e?.target?.value === "6") &&
      setSalesOrderDetails((prev) => ({
        ...prev,
        productType: parseInt(3),
      }));
  };
  const productsTypeHandle = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      productType: parseInt(e.target.value),
    }));
  };
  const customerNameHandle = (e, value) => {
    fetchCustomersDetails(value?.id);
    setSalesOrderDetails((prev) => ({
      ...prev,
      customerName: value?.label,
    }));
  };
  const customerNameInputHandle = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      customerName: e?.target?.value,
    }));
  };
  const mobileNoHandler = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      mobileNo: e?.target?.value,
    }));
  };
  const customerNumberHandler = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      customerNumber: e?.target?.value,
    }));
  };
  const addressHandler = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      address: e?.target?.value,
    }));
  };
  const address1Handler = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      address1: e?.target?.value,
    }));
  };
  const cityHandler = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      city: e?.target?.value,
    }));
  };

  const advanceOrEmiHandle = (e) => {
    if (e?.target?.value === "EMI") {
      fetchEMIList(
        salesOrderDetails?.customerName?.split(" (")[1]?.split(".")[0],
      );
    }
    setSalesOrderDetails((prev) => ({
      ...prev,
      adj_type: e?.target?.value,
      advance_amount: 0,
    }));
  };
  const advanceNoHandle = (e, value) => {
    fetchEMIDetails(value?.id.replaceAll("|", "%7C"));
    setSalesOrderDetails((prev) => ({
      ...prev,
      advance_no: value?.id.replaceAll("|", "%7C"),
      advanceNo: value?.id,
    }));
  };
  const fetchEMIEndDate = async () => {
    const res = await Route(
      "GET",
      `/emi/getEMI_EndDate?fromDate=${dateFormatter(
        emiDuration?.fromDate,
      )}&emiCycle=${emiDuration?.emiCycle}`,
      null,
      null,
      null,
    );
    if (res?.status === 200) {
      if (res?.data?.emiEligibleStatus === "0") {
        setEmiDuration((prev) => ({
          ...prev,
          toDate: res?.data?.toDate,
          emiEligibleStatus: res?.data?.emiEligibleStatus,
        }));
      } else {
        setNotificationMsg("EMI Not Eligible!");
        setSeverity("warning");
        setShowNotification(true);
      }
    }
  };
  useEffect(() => {
    emiDuration?.emiCycle !== null && fetchEMIEndDate();
    // eslint-disable-next-line
  }, [emiDuration?.emiCycle, emiDuration?.fromDate]);
  const emiCycleHandle = (e) => {
    setEmiDuration((prev) => ({
      ...prev,
      emiCycle: e?.target?.value,
    }));
  };

  const emiTypeHandle = (e) => {
    setEmiDuration((prev) => ({
      ...prev,
      emiType: e.target.value,
      emiCycle: null,
      toDate: "",
      emiEligibleStatus: null,
    }));
  };
  const emiFromDateHandle = (e) => {
    setEmiDuration((prev) => ({
      ...prev,
      fromDate: dateFormatter(e?.$d),
    }));
  };
  const customerTPNNoHandle = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      customerTPNo: e?.target?.value,
    }));
  };
  const customerCIDHandle = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      customerCID: e?.target?.value,
    }));
  };
  const customerGSTNoHandle = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      customerGSTNo: e?.target?.value,
    }));
  };
  const remarksHandle = (e) => {
    setSalesOrderDetails((prev) => ({
      ...prev,
      serviceRemarks: e?.target?.value,
    }));
  };
  const uploadCSVFileHandle = (e) => {
    fetchProductDetailsBasedOnItemList(e?.target?.files[0]);
  };
  const [addButtonClicked, setAddButtonClicked] = useState(false);
  const addButtonHandle = () => {
    setAddButtonClicked(true);
    const requiredFields = [
      salesOrderDetails?.salesType,
      salesOrderDetails?.productType,
      salesOrderDetails?.customerName,
    ];
    if (salesOrderDetails?.salesType === 2) {
      requiredFields.push(
        salesOrderDetails?.customerTPNo,
        // salesOrderDetails?.customerGSTNo
      );
    }
    if (salesOrderDetails?.salesType !== 5) {
      requiredFields?.push(salesOrderDetails?.customerCID);
    }
    const hasEmptyField = requiredFields.some((field) => field === "");

    if (!hasEmptyField) {
      setOpenDialog(true);
    }
  };
  const editLineItemHandle = (e, item, index) => {
    setEditLineItemIndex(index);
    setEditDetails(item);
    setEdit(true);
  };
  const deleteLineItemHandle = (e, indexToRemove) => {
    setLineItems((prev) => prev.filter((_, index) => index !== indexToRemove));
  };
  const paymentAmountHandle = (e) => {
    setPaymentLinesItem((prev) => ({
      ...prev,
      paymentAmount: e?.target?.value,
    }));
  };
  const paymentAmountBlurHandle = () => {
    setPaymentLinesItem((prev) => ({
      ...prev,
      paymentAmount: formatAmount(prev.paymentAmount),
    }));
  };
  const paymentHandle = (e) => {
    setPaymentLinesItem((prev) => ({
      ...prev,
      paymentTypeItem: e?.target?.value,
      paymentType: e?.target?.value?.id,
      paymentTypeName: e?.target?.value?.type,
    }));
  };
  const bankHandle = (e) => {
    setPaymentLinesItem((prev) => ({
      ...prev,
      bankItem: e?.target?.value,
      bankAccountNumber: e?.target?.value?.id,
    }));
  };
  const cardNoHandle = (e) => {
    setPaymentLinesItem((prev) => ({
      ...prev,
      cardNumber: e?.target?.value,
    }));
  };
  const chequeNoHandle = (e) => {
    setPaymentLinesItem((prev) => ({
      ...prev,
      chequeNumber: e?.target?.value,
    }));
  };
  const chequeDateHandle = (e) => {
    setPaymentLinesItem((prev) => ({
      ...prev,
      chequeDate: dateFormatter(e?.$d),
    }));
  };
  const chequeCopyHandle = (e) => {
    setIsFileUploaded(true);
    setPaymentLinesItem((prev) => ({
      ...prev,
      chequeCopy: e?.target?.files[0],
    }));
  };
  const addPaymentItemHandle = () => {
    setPaymentLines((prev) => [...prev, paymentLinesItem]);
    setPaymentLinesItem({
      paymentAmount: "0.00",
      paymentTypeItem: "",
      paymentType: "",
      paymentTypeName: "",
      bankItem: "",
      bankAccountNumber: "",
      chequeNumber: "",
      chequeDate: "",
      cardNumber: "",
      emiRefrenceNo: "",
      chequeCopy: "",
    });
  };
  const deletePaymentItemHandle = (e, indexToRemove) => {
    setPaymentLines((prev) =>
      prev.filter((_, index) => index !== indexToRemove),
    );
  };
  useEffect(() => {
    const totals = lineItems?.reduce(
      (accumulator, currentObject) => {
        accumulator.grossTotal +=
          currentObject?.mrp * parseInt(currentObject?.qty) || 0;
        accumulator.taxAmt += currentObject?.taxAmt || 0;
        accumulator.discountedAmount += currentObject?.discountedAmount || 0;
        accumulator.advanceTaxAmount += currentObject?.advanceTaxAmount || 0;
        accumulator.tdsAmount += currentObject?.tdsAmount || 0;
        accumulator.netAmount += currentObject?.lineItemAmt || 0;
        accumulator.downPayment += parseInt(currentObject?.downPayment) || 0;
        accumulator.actualDownPayment +=
          parseInt(currentObject?.actualDownPayment) || 0;
        accumulator.upiAmt += parseInt(currentObject?.upiAmt) || 0;
        return accumulator;
      },
      {
        grossTotal: 0,
        taxAmt: 0,
        discountedAmount: 0,
        advanceTaxAmount: 0,
        tdsAmount: 0,
        netAmount: 0,
        downPayment: 0,
        actualDownPayment: 0,
        upiAmt: 0,
      },
    );
    setLinesAmount((prev) => ({
      ...prev,
      ...totals,
    }));
  }, [lineItems]);
  const resetStateHandle = () => {
    setCustomersList([]);
    setRetailCustomerId(null);
    setSalesOrderDetails((prev) => ({
      ...prev,
      postingDate: dateFormatter(dayjs(new Date())),
      salesType: "",
      productType: "",
      mobileNo: "",
      customerNumber: "",
      customerName: "",
      address: "",
      address1: "",
      city: "",
      serviceRemarks: "",
      advanceNo: "",
      advanceAmt: 0,
      adjType: "",
      advance_no: "",
      advance_amount: "",
      adj_type: "",
      item_Number: "",
      interest: "",
      amount: "",
      customerTypeId: "",
      customerTPNo: "",
      customerCID: "",
      customerGSTNo: "",
      emiType:"",
    }));
    setPaymentLines([]);
    setPaymentLinesItem((prev) => ({
      ...prev,
      paymentAmount: "0.00",
      paymentType: "",
      paymentTypeName: "",
      bankAccountNumber: "",
      chequeNumber: "",
      chequeDate: "",
      cardNumber: "",
      emiRefrenceNo: "",
      chequeCopy: "",
    }));
    setBulkUpload(false);
    setLineItems([]);
    setLineItemDetail((prev) => ({
      ...prev,
      priceLocator: "",
      mrp: "",
      discPercentage: "",
      tdsAmount: "",
      discountedAmount: "",
      sellingPrice: "",
      taxPercentage: "",
      additionalDiscount: "",
      amountExclTax: "",
      advanceTaxAmount: "",
      volumeDiscount: "",
      itemTotalAddedQty: "",
      lineItemAmt: "",
      available: "",
      serialNoStatus: "",
      taxAmt: "",
      priceLocatorDTOs: "",
      pricedIdForVarientCode: "",
      serviceCharge: 0,
    }));
    setEmiDuration((prev) => ({
      ...prev,
      emiCycle: null,
      emiNo: null,
      item_Number: null,
      amount: null,
      interest: null,
      status: null,
      fromDate: dateFormatter(new Date()),
      toDate: "",
      emiEligibleStatus: null,
      emiCustomerType: null,
      emiType: null,
    }));
    setAddButtonClicked(false);
  };
  const validatePayment = () => {
    if (!salesOrderDetails) return false;
    let expectedAmountInCents = 0;
    let message = "";
    if (salesOrderDetails.salesType !== 5) {
      expectedAmountInCents = toCents(linesAmount?.netAmount);
      message = "Total Payment is Not equal to Net Payment!";
    } else {
      expectedAmountInCents = toCents(linesAmount?.actualDownPayment);
      message = "Total Payment is Not equal to Actual Payment!";
    }
    const totalPaymentInCents = paymentLines?.length
      ? paymentLines.reduce(
          (accumulator, currentObject) =>
            accumulator + toCents(currentObject?.paymentAmount),
          0,
        )
      : 0;
    if (expectedAmountInCents !== totalPaymentInCents) {
      setNotificationMsg(message);
      setSeverity("info");
      setShowNotification(true);
      return false;
    }
    // if (salesOrderDetails.customerCID === "") {
    //   setNotificationMsg(message);
    //   setSeverity("Please Enter Customer CID No!");
    //   setShowNotification(true);
    //   return false;
    // }
    return true;
  };

  const getRetailSalesHeader = async () => {
    if (salesOrderDetails.salesType !== 1 || salesOrderDetails.customerNumber) {
      return salesOrderDetails;
    }

    const customerID = retailCustomerId || customersList?.[0]?.customerId;
    if (!customerID) {
      setNotificationMsg("Retail customer code is not available. Please try again.");
      setSeverity("info");
      setShowNotification(true);
      return null;
    }

    const customerRes = await Route(
      "GET",
      `/Customer/Common/Fetch_Customer_Dtls?customerId=${customerID}`,
      access_token,
      null,
      null,
    );
    const customerNumber = getCustomerNumber(customerRes?.data);

    if (customerRes?.status !== 200 || !customerNumber) {
      setNotificationMsg("Unable to load the retail customer code. Please try again.");
      setSeverity("error");
      setShowNotification(true);
      return null;
    }

    const salesHeaderDtls = {
      ...salesOrderDetails,
      customerNumber,
      customerTypeId: customerRes?.data?.customerTypeId,
    };
    setSalesOrderDetails(salesHeaderDtls);
    return salesHeaderDtls;
  };

  const postHandle = async () => {
    if (validatePayment()) {
      setIsLoading(true);
      try {
        const salesHeaderDtls = await getRetailSalesHeader();
        if (!salesHeaderDtls) return;

        let formData = new FormData();
        if (paymentLines && parseInt(paymentLinesItem.paymentType) === 2) {
          for (let i = 0; i < paymentLines?.length; i++) {
            formData.append("cheque", paymentLines[i].chequeCopy);
          }
        } else {
          const placeholderFile = new File([""], "cheque.png");
          formData.append("cheque", placeholderFile);
        }
        formData?.append("storeName", userDetails?.regionName);
        let data = {
          paymentLinesDtls: paymentLines,
          salesHeaderDtls,
          linesAmountDtls: {
            grossTotal: linesAmount?.grossTotal,
            taxAmount: linesAmount?.taxAmt,
            discountAmount: linesAmount?.discountedAmount,
            additionalDiscount: 0,
            lotOfSaleDiscount: 0,
            tdsAmount: linesAmount?.tdsAmount,
            netAmount:
              salesOrderDetails.salesType !== 5
                ? linesAmount?.netAmount
                : linesAmount?.actualDownPayment,
          },
          emiInstallmentDetails: {
            fromDate: emiDuration?.fromDate,
            toDate: emiDuration?.toDate,
            emiDuration:
              emiDuration?.emiCycle === null
                ? 0
                : parseInt(emiDuration?.emiCycle),
            downPayment: linesAmount?.downPayment,
            interestRate:
              lineItems[0]?.emiInterestRate === null
                ? 0
                : parseFloat(lineItems[0]?.emiInterestRate).toFixed(2),
            payableAmount:
              lineItems[0]?.payableAmount === null
                ? 0
                : parseFloat(lineItems[0]?.payableAmount).toFixed(2),
            installmentAmount:
              lineItems[0]?.installmentAmount === null
                ? 0
                : parseFloat(lineItems[0]?.installmentAmount).toFixed(2),
            downPaymentStatus: downPaymentStatus,
            upiPercentage: linesAmount?.upiPercentage,
            upiAmt: linesAmount?.upiAmt,
            serviceCharge:
              lineItems[0]?.serviceCharge === null
                ? 0
                : parseFloat(lineItems[0]?.serviceCharge).toFixed(2),
          },
          userId: user,
        };
        if (salesOrderDetails?.adj_type === "EMI") {
          data.itemLinesDtls = lineItems?.map((item) => ({
            storeName: item?.storeName,
            subInventoryId: item?.subInventoryId,
            locatorId: item?.locatorId,
            description: item?.description,
            serialNo: item?.serialNo,
            qty: item?.qty,
            priceLocator: item?.priceLocator,
            discPercentage: item?.discPercentage,
            tdsAmount: item?.tdsAmount,
            itemNo: item?.itemNo,
            mrp: item?.mrp,
            discountedAmount: item?.discountedAmount,
            sellingPrice: item?.sellingPrice,
            taxPercentage: item?.taxPercentage,
            additionalDiscount: item?.additionalDiscount,
            amountExclTax: item?.amountExclTax,
            advanceTaxAmount: item?.advanceTaxAmount,
            itemTotalAddedQty: item?.itemTotalAddedQty,
            lineItemAmt: item?.lineItemAmt,
            available: item?.available,
            serialNoStatus: item?.serialNoStatus,
            taxAmt: item?.taxAmt,
            pricedIdForVarientCode: item?.pricedIdForVarientCode,
            volumeDiscount: item?.volumeDiscount,
            priceLocatorDTOs: item?.priceLocatorDTOs,
            serviceCharge: item?.serviceCharge,
          }));
        } else {
          data.itemLinesDtls = lineItems;
        }

        const jsonDataBlob = new Blob([JSON.stringify(data)], {
          type: "application/json",
        });
        formData.append("details", jsonDataBlob, "data.json");
        const res = await Route(
          "POST",
          `/SalesOrder/UpdateItemSales`,
          access_token,
          formData,
          null,
          "multipart/form-data",
        );
        if (res?.status === 201) {
          resetStateHandle();
          setResponseData(res?.data);
          setSeverity("success");
          setNotificationMsg("Successfully Created");
          setShowNotification(true);
        } else if (res?.status === 400) {
          setNotificationMsg(res?.response?.data?.status);
          setSeverity("info");
          setShowNotification(true);
        } else {
          setNotificationMsg("Failed to create the sales order. Try again!");
          setSeverity("error");
          setShowNotification(true);
        }
      } catch (error) {
        setNotificationMsg("Error", error);
        setSeverity("error");
        setShowNotification(true);
      } finally {
        setIsLoading(false);
      }
    } else {
      setNotificationMsg("Total Payment is Not equal to Net Payment!");
      setSeverity("info");
      setShowNotification(true);
    }
  };

  const openInNewTab = () => {
    // Store full data in localStorage
    localStorage.setItem("salesOrderData", JSON.stringify(responseData));
    const queryParams = new URLSearchParams();
    queryParams.append("applicationNo", responseData?.applicationNo);
    const newWindow = window.open(
      `/posted-sales-receipt?${queryParams.toString()}`,
      "_blank",
      "noopener,noreferrer",
    );

    if (newWindow) newWindow.opener = null;
  };
  return (
    <>
      <Box sx={{ px: 2 }}>
        <Grid container spacing={2} alignItems="center">
          <Grid item xs={12}>
            <Card>
              <Title title="Header" />
              <Grid container>
                <Alert severity="info" sx={{ width: "100%" }}>
                  For Staff EMI, Please Select EMI Number. Customer EMI is only
                  available between 1st and 20th of the Month. For device price
                  between Nu.30,000/- and Nu.39,999, please select EMI period
                  for 6 months.
                </Alert>
              </Grid>
              <Grid container p={2}>
                <Grid container spacing={1} mb={1}>
                  <Grid item xs={12} md={3}>
                    <TextField label="POS No" name="pos_no" disabled />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="Posting Date"
                      name="posting_date"
                      defaultValue={new Date().toDateString()}
                      disabled
                    />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <FormControl>
                      <InputLabel id="sales-type-select-label">
                        Sales Type
                      </InputLabel>
                      <Select
                        labelId="sales-type-select-label"
                        id="sales-type-select"
                        value={salesOrderDetails?.salesType}
                        label="Sales Type"
                        onChange={salesTypeHandle}
                      >
                        {salesType?.map((item) => (
                          <MenuItem value={item?.id} key={item?.id}>
                            {item?.type}
                          </MenuItem>
                        ))}
                      </Select>
                      {addButtonClicked &&
                        salesOrderDetails?.salesType === "" && (
                          <FormHelperText sx={{ color: "warning.main" }}>
                            Please select Sales Type!
                          </FormHelperText>
                        )}
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <FormControl>
                      <InputLabel id="product-type-select-label">
                        Product Type
                      </InputLabel>
                      <Select
                        labelId="product-type-select-label"
                        id="product-type-select"
                        value={salesOrderDetails?.productType}
                        label="Product Type"
                        onChange={productsTypeHandle}
                      >
                        {productsType?.map((item) => (
                          <MenuItem value={item?.id} key={item?.id}>
                            {item?.type}
                          </MenuItem>
                        ))}
                      </Select>
                      {addButtonClicked &&
                        salesOrderDetails?.productType === "" && (
                          <FormHelperText sx={{ color: "warning.main" }}>
                            Please select Product Type!
                          </FormHelperText>
                        )}
                    </FormControl>
                  </Grid>
                </Grid>
                <Grid container spacing={1} py={{ sx: 0, md: 1 }} mb={1}>
                  <Grid item xs={12} md={3}>
                    {salesOrderDetails?.salesType === 1 ? (
                      <TextField
                        label="Customer Name"
                        name="customerName"
                        required
                        value={salesOrderDetails?.customerName}
                        onChange={customerNameInputHandle}
                      />
                    ) : (
                      <Autocomplete
                        disablePortal
                        options={customersList?.map((item) => ({
                          id: item?.customerId,
                          label: item?.customer_NAME,
                        }))}
                        onChange={(event, newValue) => {
                          if (newValue === null) {
                            setSalesOrderDetails((prev) => ({
                              ...prev,
                              customerName: "",
                              mobileNo: "",
                              customerNumber: "",
                              address: "",
                              address1: "",
                              city: "",
                              customerTypeId: "",
                            }));
                          } else {
                            customerNameHandle(event, newValue);
                          }
                        }}
                        value={salesOrderDetails?.customerName}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            label="Customer Name"
                            helperText={
                              addButtonClicked &&
                              salesOrderDetails?.customerName === "" && (
                                <FormHelperText
                                  sx={{ color: "warning.main", ml: -0.5 }}
                                >
                                  Please select Customer Name!
                                </FormHelperText>
                              )
                            }
                          />
                        )}
                      />
                    )}
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="Mobile No"
                      name="mobile_no"
                      required
                      value={salesOrderDetails?.mobileNo}
                      disabled={
                        salesOrderDetails?.salesType === 1 ? false : true
                      }
                      onChange={mobileNoHandler}
                    />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="Code/ID"
                      name="customer_no"
                      required
                      value={salesOrderDetails?.customerNumber}
                      InputProps={{
                        readOnly: true,
                      }}
                    />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="Address"
                      name="address"
                      value={salesOrderDetails?.address}
                      disabled={
                        salesOrderDetails?.salesType === 1 ? false : true
                      }
                      onChange={addressHandler}
                    />
                  </Grid>
                </Grid>
                <Grid container spacing={1}>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="Address 1"
                      name="address 1"
                      value={salesOrderDetails?.address1}
                      disabled={
                        salesOrderDetails?.salesType === 1 ? false : true
                      }
                      onChange={address1Handler}
                    />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="City"
                      name="city"
                      value={salesOrderDetails?.city}
                      disabled={
                        salesOrderDetails?.salesType === 1 ? false : true
                      }
                      onChange={cityHandler}
                    />
                  </Grid>
                  {salesOrderDetails?.salesType === 4 && (
                    <>
                      <Grid item xs={12} md={3}>
                        <FormControl>
                          <InputLabel id="advance-emi-select-label">
                            Advance/EMI
                          </InputLabel>
                          <Select
                            labelId="advance-emi-select-label"
                            id="advance-emi-select"
                            value={salesOrderDetails?.adj_type}
                            label="Advance/EMI"
                            onChange={advanceOrEmiHandle}
                          >
                            <MenuItem value="Advance">Advance</MenuItem>
                            <MenuItem value="EMI">EMI</MenuItem>
                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid item xs={12} md={3}>
                        <Autocomplete
                          disablePortal
                          options={emiList?.map((item) => ({
                            id: item?.emiNo,
                            label: item?.emiNo,
                          }))}
                          onChange={(event, newValue) => {
                            if (newValue === null) {
                              setSalesOrderDetails((prev) => ({
                                ...prev,
                                item_Number: "",
                                interest: "",
                                amount: "",
                              }));
                            } else {
                              advanceNoHandle(event, newValue);
                            }
                          }}
                          value={salesOrderDetails?.advanceNo}
                          renderInput={(params) => (
                            <TextField {...params} label="EMI Number" />
                          )}
                        />
                      </Grid>
                      <Grid item xs={12} md={3} mt={{ xs: 0, md: 1 }}>
                        <TextField
                          label="Item Number"
                          name="item_number"
                          value={salesOrderDetails?.item_Number}
                          disabled
                        />
                      </Grid>
                      <Grid item xs={12} md={3} mt={{ xs: 0, md: 1 }}>
                        <TextField
                          label="Advance Amount"
                          name="advance_amount"
                          value={formatAmount(0)}
                          disabled
                        />
                      </Grid>
                      <Grid item xs={12} md={3} mt={{ xs: 0, md: 1 }}>
                        <TextField
                          label="Down Payment Amount"
                          name="down_payment_amount"
                          value={formatAmount(0)}
                          disabled
                        />
                      </Grid>
                      <Grid item xs={12} md={3} mt={{ xs: 0, md: 1 }}>
                        <TextField
                          label="Interest Amount"
                          name="interest_amount"
                          value={formatAmount(salesOrderDetails?.interest)}
                          disabled
                        />
                      </Grid>
                      <Grid item xs={12} md={3} mt={{ xs: 0, md: 1 }}>
                        <TextField
                          label="Final Amount"
                          name="city"
                          value={formatAmount(salesOrderDetails?.amount)}
                          disabled
                        />
                      </Grid>
                    </>
                  )}
                  {salesOrderDetails?.salesType === 5 && (
                    <>

                    <Grid
                        item
                        xs={12}
                        md={3}
                        sx={{
                          mt: salesOrderDetails?.salesType === 4 ? 1 : 0,
                        }}
                      >
                        <FormControl>
                          <InputLabel id="advance-emi-select-label">
                            EMI Type
                          </InputLabel>
                          <Select
                            labelId="advance-emi-select-label"
                            id="advance-emi-select"
                            value={emiDuration?.emiType ?? ""}
                            label="Advance/EMI"
                            onChange={emiTypeHandle}
                          >

                            {emiType?.map((item) => (
                              <MenuItem value={item?.emi_TYPE_ID} key={item?.emi_TYPE_ID}>
                            {item?.emi_TYPE}
                          </MenuItem>
                        ))}
                          </Select>
                        </FormControl>
                      </Grid>

                      <Grid
                        item
                        xs={12}
                        md={3}
                        sx={{
                          mt: salesOrderDetails?.salesType === 4 ? 1 : 0,
                        }}
                      >
                        <FormControl>
                          <InputLabel id="advance-emi-select-label">
                            EMI Cycle
                          </InputLabel>
                          <Select
                            labelId="advance-emi-select-label"
                            id="advance-emi-select"
                            value={emiDuration?.emiCycle ?? ""}
                            label="Advance/EMI"
                            onChange={emiCycleHandle}
                          >
                            {(emiDuration?.emiType == null || emiDuration.emiType === ""
                              ? []
                              : Number(emiDuration.emiType) === 1
                                ? [6, 12]
                                : [12, 18, 24]
                            ).map((months) => (
                              <MenuItem value={String(months)} key={months}>
                                {months} Months
                              </MenuItem>
                            ))}

                          </Select>
                        </FormControl>
                      </Grid>
                      <Grid item xs={12} md={3}>
                        <FormControl>
                          <LocalizationProvider dateAdapter={AdapterDayjs}>
                            <DatePicker
                              label="EMI From Date"
                              value={dayjs(emiDuration?.fromDate)}
                              onChange={emiFromDateHandle}
                              disabled
                            />
                          </LocalizationProvider>
                        </FormControl>
                      </Grid>
                      <Grid
                        item
                        xs={12}
                        md={3}
                        sx={{
                          mt: {
                            xs: 0,
                            md:
                              salesOrderDetails?.salesType === 4 ||
                              salesOrderDetails?.salesType === 5
                                ? 1
                                : 0,
                          },
                        }}
                      >
                        <FormControl>
                          <LocalizationProvider dateAdapter={AdapterDayjs}>
                            <DatePicker
                              label="EMI To Date"
                              value={dayjs(emiDuration?.toDate)}
                              disabled
                            />
                          </LocalizationProvider>
                        </FormControl>
                      </Grid>
                    </>
                  )}
                  {salesOrderDetails?.salesType !== 5 && (
                    <Grid item xs={12} md={3}>
                      <TextField
                        label="Customer CID"
                        name="customerCID"
                        required
                        onChange={customerCIDHandle}
                        value={salesOrderDetails?.customerCID}
                        sx={{
                          mt: {
                            xs: 0,
                            md:
                              salesOrderDetails?.salesType === 5 ||
                              salesOrderDetails?.salesType === 4
                                ? 1
                                : 0,
                          },
                        }}
                        helperText={
                          addButtonClicked &&
                          salesOrderDetails?.salesType !== 5 &&
                          salesOrderDetails?.customerCID === "" && (
                            <FormHelperText
                              sx={{ color: "warning.main", ml: -0.5 }}
                            >
                              Please Enter Customer CID!
                            </FormHelperText>
                          )
                        }
                      />
                    </Grid>
                  )}
                  <Grid
                    item
                    xs={12}
                    md={3}
                    sx={{
                      mt: {
                        xs: 0,
                        md:
                          salesOrderDetails?.salesType === 5 ||
                          salesOrderDetails?.salesType === 4
                            ? 1
                            : 0,
                      },
                    }}
                  >
                    <TextField
                      label="Customer TPN"
                      name="customerTPNo"
                      onChange={customerTPNNoHandle}
                      value={salesOrderDetails?.customerTPNo}
                      helperText={
                        addButtonClicked &&
                        salesOrderDetails?.salesType === 2 &&
                        salesOrderDetails?.customerTPNo === "" && (
                          <FormHelperText
                            sx={{ color: "warning.main", ml: -0.5 }}
                          >
                            Please Enter Customer TPN!
                          </FormHelperText>
                        )
                      }
                    />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <TextField
                      label="GST payer no"
                      name="customerGSTNo"
                      onChange={customerGSTNoHandle}
                      value={salesOrderDetails?.customerGSTNo}
                      sx={{ mt: 1 }}
                    />
                  </Grid>
                  <Grid
                    item
                    xs={12}
                    md={3}
                    sx={{
                      mt: {
                        xs: 0,
                        md:
                          salesOrderDetails?.salesType === 4 ||
                          salesOrderDetails?.salesType === 5
                            ? 1
                            : 1,
                      },
                    }}
                  >
                    <TextField
                      label="Remarks"
                      name="remarks"
                      onChange={remarksHandle}
                      value={salesOrderDetails?.serviceRemarks}
                    />
                  </Grid>
                </Grid>
              </Grid>
            </Card>
          </Grid>
          <Grid item xs={12}>
            <Card>
              <Grid
                container
                px={2}
                py={1}
                sx={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  backgroundColor: "bg.light",
                  color: "#eee",
                }}
              >
                <Grid item>
                  <Typography variant="subtitle1">Line</Typography>
                </Grid>
                <Grid item>
                  {bulkUpload && (
                    <IconButton
                      component="label"
                      role={undefined}
                      tabIndex={-1}
                      variant="outlined"
                    >
                      <FileUploadIcon
                        sx={{
                          color: "#eee",
                        }}
                      />
                      <VisuallyHiddenInputComponent
                        onChange={uploadCSVFileHandle}
                      />
                    </IconButton>
                  )}
                  {bulkUpload && (
                    <IconButton
                      aria-label="download"
                      onClick={() => downloadSampleHandle("BulkUploader")}
                    >
                      <FileDownloadIcon
                        sx={{
                          color: "#eee",
                        }}
                      />
                    </IconButton>
                  )}
                  <IconButton aria-label="add-line" onClick={addButtonHandle}>
                    <AddBoxIcon
                      sx={{
                        color: "#eee",
                      }}
                    />
                  </IconButton>
                </Grid>
              </Grid>
              <Grid container>
                <LineItemsTable
                  lineItems={lineItems}
                  deleteLineItemHandle={deleteLineItemHandle}
                  editLineItemHandle={editLineItemHandle}
                  linesAmount={linesAmount}
                />
              </Grid>
            </Card>
          </Grid>
          <Grid item xs={12}>
            <Card>
              <Title title="Payment Details" />
              <Grid container p={2}>
                <Grid container spacing={1}>
                  <Grid item xs={12} md={2}>
                    <TextField
                      label="Payment Amount"
                      name="payment_amount"
                      required
                      onChange={paymentAmountHandle}
                      onBlur={paymentAmountBlurHandle}
                      value={paymentLinesItem?.paymentAmount}
                    />
                  </Grid>
                  <Grid item xs={12} md={3}>
                    <FormControl>
                      <InputLabel id="payment-type-select-label">
                        Payment Type
                      </InputLabel>
                      <Select
                        labelId="payment-type-select-label"
                        id="payment-type-select"
                        label="Payment Type"
                        onChange={paymentHandle}
                        value={paymentLinesItem?.paymentTypeItem}
                      >
                        {paymentType?.map((item) => (
                          <MenuItem value={item} key={item?.id}>
                            {item?.type}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <FormControl>
                      <InputLabel id="bank-ac-name-select-label">
                        Bank A/C Name
                      </InputLabel>
                      <Select
                        labelId="bank-ac-name-select-label"
                        id="bank-ac-name-select"
                        label="Bank A/C Name"
                        onChange={bankHandle}
                        value={paymentLinesItem?.bankItem}
                      >
                        {banks?.map((item) => (
                          <MenuItem value={item} key={item?.id}>
                            {item?.bankName}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Grid>
                  {paymentLinesItem?.paymentType === "3" && (
                    <Grid item xs={12} md={2}>
                      <TextField
                        label="Card No"
                        name="card_no"
                        onChange={cardNoHandle}
                      />
                    </Grid>
                  )}
                  {paymentLinesItem?.paymentType === "2" && (
                    <>
                      <Grid item xs={12} md={2}>
                        <TextField
                          label="Cheque No"
                          name="cheque_no"
                          onChange={chequeNoHandle}
                        />
                      </Grid>
                      <Grid item xs={12} md={1}>
                        <FormControl>
                          <LocalizationProvider dateAdapter={AdapterDayjs}>
                            <DatePicker
                              label="Cheque Date"
                              onChange={chequeDateHandle}
                            />
                          </LocalizationProvider>
                        </FormControl>
                      </Grid>
                      <Grid item xs={12} md={2}>
                        <TextField
                          type="file"
                          label={isFileUploaded ? "File" : ""}
                          InputLabelProps={{ shrink: true }}
                          onChange={chequeCopyHandle}
                        />
                      </Grid>
                    </>
                  )}
                  <Grid
                    item
                    container
                    xs={1}
                    display="flex"
                    alignItems="center"
                  >
                    <IconButton aria-label="add" onClick={addPaymentItemHandle}>
                      <AddBoxIcon
                        sx={{
                          color: "addBtnColor.light",
                        }}
                      />
                    </IconButton>
                  </Grid>
                </Grid>
              </Grid>
              <Grid container padding={2}>
                <PaymentDetailsTable
                  paymentLines={paymentLines}
                  deletePaymentItemHandle={deletePaymentItemHandle}
                />
              </Grid>
            </Card>
          </Grid>
          <Grid container display="flex" justifyContent="flex-end" marginY={2}>
            <Button variant="contained" onClick={postHandle}>
              Post
            </Button>
            <Button
              variant="outlined"
              sx={{ ml: 2 }}
              onClick={() => resetStateHandle()}
              color="error"
            >
              Cancel
            </Button>
          </Grid>
        </Grid>
      </Box>
      {showNotification &&
        (severity === "error" ||
          severity === "info" ||
          severity === "warning") && (
          <Notification
            open={showNotification}
            setOpen={setShowNotification}
            message={notificationMsg}
            severity={severity}
          />
        )}
      {openDialog && (
        <AddLineItem
          open={openDialog}
          setOpen={setOpenDialog}
          storeName={salesOrderDetails?.storeName}
          salesType={salesOrderDetails?.salesType}
          productType={salesOrderDetails?.productType}
          setLineItems={setLineItems}
          userDetails={userDetails}
          itemNo={salesOrderDetails?.item_Number}
          lineItemDetails={lineItemDetail}
          adj_type={salesOrderDetails?.adj_type}
          user={user}
          emiCycle={emiDuration?.emiCycle}
          emiType={emiDuration?.emiType} //Added by Tula
          downPaymentStatus={downPaymentStatus}
          setDownPaymentStatus={setDownPaymentStatus}
        />
      )}
      {edit && (
        <EditLineItem
          open={edit}
          setOpen={setEdit}
          storeName={salesOrderDetails?.storeName}
          user={user}
          salesType={salesOrderDetails?.salesType}
          setLineItems={setLineItems}
          userDetails={userDetails}
          editDetails={editDetails}
          lineItems={lineItems}
          editLineItemIndex={editLineItemIndex}
          emiCycle={emiDuration?.emiCycle}
          emiType={emiDuration?.emiType} //Added by Tula
          downPaymentStatus={downPaymentStatus}
          setDownPaymentStatus={setDownPaymentStatus}
        />
      )}
      {isLoading && <LoaderDialog open={isLoading} />}
      {openItemsNotFoundDialog && (
        <ItemsNotFoundDialog
          open={openItemsNotFoundDialog}
          setOpen={setOpenItemsNotFoundDialog}
          itemsNoFound={itemsNotFound}
        />
      )}
      {showNotification && severity === "success" && (
        <SuccessNotification
          showNotification={showNotification}
          setShowNotification={setShowNotification}
          notificationMsg={notificationMsg}
          alertMessage={`The Sales Order Created Successfully with application no
      ${responseData?.applicationNo}`}
          openInNewTab={openInNewTab}
        />
      )}
    </>
  );
};

export default function SalesOrderScreen({ mode }) {
  return mode === "warrantyRepair" ? <WarrantyRepairIntake /> : <SalesOrder />;
}
