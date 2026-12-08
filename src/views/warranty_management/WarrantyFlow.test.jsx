import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route as RouterRoute, Routes } from "react-router-dom";
import Report from "../reports/SamsungWarrantyReport";
import Approval from "./WarrantyReplacementApproval";
import Fulfillment from "./WarrantyReplacementFulfillment";
import History from "./WarrantyReplacementHistory";
import Requests from "./WarrantyReplacementRequests";
import Route from "../../routes/Route";

jest.mock("../../routes/Route", () => jest.fn());
jest.mock("../../contexts/CommonContext", () => ({
  useCommon: () => ({ regionsOrExtensions: [] }),
}));
jest.mock("react-to-print", () => ({ useReactToPrint: jest.fn() }));
jest.mock("jspdf", () => jest.fn());
jest.mock("jspdf-autotable", () => jest.fn());
jest.mock("../../component/common", () => ({
  CustomDataTable: ({ rows, cols }) => rows.map((row) => (
    <div key={row.id}>
      {row.status}
      {cols.filter((col) => col.renderCell).map((col) => (
        <span key={col.field}>{col.renderCell({ row })}</span>
      ))}
    </div>
  )),
  PrintSection: () => null,
}));

const requestNo = "WR/THI/2026/00001";
const serial = "S-123";
const ok = (data, status = 200) => ({ status, data });
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
const documents = ["evidence.PNG", "receipt.pdf"].map((documentName, index) => ({
  documentName,
  downloadUrl: "/warranty-replacement/requests/documents?requestNo=" + encodeURIComponent(requestNo) + "&token=file-" + index,
}));

function signInAs(roleName) {
  localStorage.setItem("access_token", "test-token:" + roleName);
  localStorage.setItem("userDetails", JSON.stringify({ roleName }));
  localStorage.setItem("privileges", JSON.stringify([{
    module: "Warranty Management",
    pagesWithPermissions: {
      "Warranty Replacement Approval": ["View", "Update"],
      "Warranty Replacement History": ["View"],
      ...(roleName === "Regional Accountant" ? { "Warranty Repair": ["View", "Create"] } : {}),
    },
  }]));
}

afterEach(() => {
  localStorage.clear();
  jest.resetAllMocks();
  jest.restoreAllMocks();
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

test("submits two attachments and lets both approvers download them before deciding", async () => {
  let status = "PENDING_RM";
  let version = 0;
  let completeSubmission;
  let requestPart;
  URL.createObjectURL = jest.fn(() => "blob:test-attachment");
  URL.revokeObjectURL = jest.fn();
  const previewTargets = [];
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    previewTargets.push(this.target);
  });
  Route.mockImplementation((method, path, token, payload, id, contentType, responseType) => {
    const url = new URL(path, "http://localhost");
    if (url.pathname === "/SalesOrder/FetchBySerialNo") {
      expect(url.searchParams.get("warrantyReplacement")).toBe("true");
      return Promise.resolve(ok(url.searchParams.get("serialNo") === "NEW-123"
        ? { available: "Y", itemNo: "ITEM-42", description: "Replacement device" }
        : { available: "N" }));
    }
    if (url.pathname === "/Report/samsungWarranty") {
      return Promise.resolve(ok([{ pos_No: "SO/TH1/2026/00166", serial_NUMBER: serial, warranty: "YES", battery_Warranty: "NO" }]));
    }
    if (url.pathname.endsWith("/source")) {
      expect(url.searchParams.get("serialNumber")).toBe(serial);
      return Promise.resolve(ok({
        serialNumber: serial, originalPosNo: "POS", itemDescription: "Device",
        originalPayments: [{ method: "Cash", amount: 100 }],
      }));
    }
    if (method === "POST" && url.pathname.endsWith("/requests")) {
      expect(contentType).toBe("multipart/form-data");
      requestPart = payload.get("request");
      expect(requestPart.type).toBe("application/json");
      expect(payload.getAll("files").map((file) => file.name)).toEqual(["evidence.PNG", "receipt.pdf"]);
      return new Promise((resolve) => {
        completeSubmission = () => resolve(ok({ success: true, requestNo, status, originalPosNo: "POS" }, 201));
      });
    }
    if (url.pathname.endsWith("/decision")) {
      expect(url.searchParams.get("requestNo")).toBe(requestNo);
      expect(payload).toEqual({ action: "APPROVE", remarks: version === 0 ? "Stock checked" : "Evidence reviewed", version });
      status = version++ === 0 ? "PENDING_GM" : "EXCHANGE_QUEUED";
      return Promise.resolve(ok({ success: true, responseText: "Decision saved" }));
    }
    if (url.pathname.endsWith("/requests/documents")) {
      expect(url.searchParams.get("requestNo")).toBe(requestNo);
      expect(token).toBe(status === "PENDING_RM" ? "test-token:Regional Manager" : "test-token:General Manager");
      expect(responseType).toBe("blob");
      return Promise.resolve(ok(new Blob([url.searchParams.get("token")])));
    }
    const row = { requestNo, serialNumber: serial, status, version };
    if (url.pathname.endsWith("/tasks/rm")) return Promise.resolve(ok(status === "PENDING_RM" ? [row] : []));
    if (url.pathname.endsWith("/tasks/gm")) return Promise.resolve(ok(status === "PENDING_GM" ? [row] : []));
    if (url.pathname.endsWith("/approvals/requests")) return Promise.resolve(ok({ content: [row], totalPages: 1 }));
    expect(url.searchParams.get("requestNo")).toBe(requestNo);
    return Promise.resolve(ok({ ...row, documents }));
  });

  signInAs("Regional Accountant");
  const requesterClaims = btoa(JSON.stringify({ roles: ["Regional Accountant", "17"] }));
  localStorage.setItem("access_token", "eyJhbGciOiJIUzI1NiJ9." + requesterClaims + ".test");
  const report = render(
    <MemoryRouter>
      <Routes>
        <RouterRoute path="/" element={<Report />} />
        <RouterRoute path="/home/warranty-management/warranty-repair" element={<h1>Warranty repair route</h1>} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.click(await screen.findByRole("button", { name: "Start warranty replacement" }));
  expect((await screen.findByRole("textbox", { name: "POS No" })).readOnly).toBe(true);
  const payments = screen.getByRole("table", { name: "Original payment details" });
  expect(within(payments).getByRole("cell", { name: "Cash" })).toBeTruthy();
  expect(within(payments).getByRole("cell", { name: "100" })).toBeTruthy();
  fireEvent.change(await screen.findByLabelText(/^Reason/), { target: { value: "Battery failed" } });
  fireEvent.change(screen.getByLabelText("Warranty attachments"), {
    target: { files: [new File(["other"], "unsupported.txt")] },
  });
  expect(screen.getByText(/Only PDF, JPG, JPEG/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Submit" }).disabled).toBe(true);
  fireEvent.change(screen.getByLabelText("Warranty attachments"), {
    target: { files: [new File(["evidence"], "evidence.PNG"), new File(["receipt"], "receipt.pdf")] },
  });
  const submit = screen.getByRole("button", { name: "Submit" });
  const replacementSerial = screen.getByRole("textbox", { name: "Replacement Serial Number" });
  fireEvent.change(replacementSerial, { target: { value: "NOT-IN-STOCK" } });
  await screen.findByText("This serial number is not on hand at your assigned stock location.", undefined, { timeout: 5000 });
  expect(submit.disabled).toBe(true);
  fireEvent.change(replacementSerial, { target: { value: "NEW-123" } });
  expect((await screen.findByLabelText("Replacement Item Code", undefined, { timeout: 5000 })).value).toBe("ITEM-42");
  expect(screen.getByLabelText("Replacement Item Name").value).toBe("Replacement device");
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(Route.mock.calls.filter(([method, path]) => method === "POST" && path.endsWith("/requests"))).toHaveLength(1);
  const json = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(JSON.parse(reader.result));
    reader.onerror = reject;
    reader.readAsText(requestPart);
  });
  expect(json).toMatchObject({ serialNumber: serial, reason: "Battery failed", warrantyType: "DEVICE", replacementSerialNumber: "NEW-123" });
  await act(async () => completeSubmission());
  await screen.findByText("Request number: " + requestNo);
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  fireEvent.click(await screen.findByRole("button", { name: "Open Sales Order for repair" }));
  await screen.findByRole("heading", { name: "Warranty repair route" });
  report.unmount();

  for (const role of ["Regional Manager", "General Manager"]) {
    if (role === "General Manager") {
      // Deliberately retain the Update grant to check the role guard independently.
      signInAs("Marketing Officer");
      const readOnlyQueue = render(<MemoryRouter><Approval /></MemoryRouter>);
      fireEvent.click(await screen.findByRole("button", { name: "View details" }));
      await screen.findByRole("heading", { name: "Warranty Request " + requestNo });
      expect(screen.queryByRole("button", { name: "Approved" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
      readOnlyQueue.unmount();
    }
    signInAs(role);
    const queue = render(<MemoryRouter><Approval /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "View details" }));
    for (const document of documents) {
      const button = await screen.findByRole("button", { name: "View " + document.documentName });
      await waitFor(() => expect(button.disabled).toBe(false));
      fireEvent.click(button);
      await waitFor(() => expect(button.disabled).toBe(false));
    }
    const regional = role === "Regional Manager";
    const decision = await screen.findByRole("button", { name: regional ? "Verify" : "Approved" });
    expect(decision.disabled).toBe(false);
    fireEvent.change(screen.getByLabelText(regional ? "Verification Remarks (optional)" : "Approval Remarks (optional)"), {
      target: { value: regional ? "  Stock checked  " : "  Evidence reviewed  " },
    });
    fireEvent.click(decision);
    await screen.findByText("Decision saved");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    queue.unmount();
  }

  render(<MemoryRouter><Fulfillment /></MemoryRouter>);
  await screen.findByText("EXCHANGE_QUEUED");
  status = "EXCHANGE_COMPLETED";
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Status" }));
  fireEvent.click(await screen.findByRole("option", { name: "EXCHANGE COMPLETED" }));
  await screen.findByText("EXCHANGE_COMPLETED");
  expect(previewTargets).toEqual(["_blank", "_blank", "_blank", "_blank"]);
  expect(URL.createObjectURL.mock.calls.map(([blob]) => blob.type))
    .toEqual(["image/png", "application/pdf", "image/png", "application/pdf"]);
}, 45000);

test.each([
  ["Regional Manager", "PENDING_RM", "rm-test"],
  ["General Manager", "PENDING_GM", "gm-test"],
])("%s rejection shows the status, rejector, and reason to the CCE", async (role, status, userCode) => {
  signInAs(role);
  const reason = "Warranty evidence is missing.";
  let row = { requestNo, status, version: 3, actions: [] };
  Route.mockImplementation(async (method, path, token, payload) => {
    if (method === "POST") {
      row = {
        ...row,
        status: "REJECTED",
        version: 4,
        actions: [{ action: "REJECTED", userCode, role, remarks: payload.remarks }],
      };
      return ok({ success: true, responseText: "Request rejected", status: row.status, requestNo });
    }
    if (path.includes("/tasks/")) return ok(row.status === status ? [row] : []);
    if (path.endsWith("/requests/my")) return ok([row]);
    return ok(row);
  });

  const queue = render(<MemoryRouter><Approval /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "View details" }));
  fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
  const confirm = screen.getByRole("button", { name: "Confirm Rejection" });
  expect(confirm.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: /Rejection Reason/ }), {
    target: { value: "  " + reason + "  " },
  });
  fireEvent.click(confirm);
  await screen.findByText("Request rejected " + requestNo + ": REJECTED.");
  await waitFor(() => expect(screen.queryByRole("button", { name: "View details" })).toBeNull());
  expect(Route).toHaveBeenCalledWith(
    "POST", "/warranty-replacement/requests/decision?requestNo=" + encodeURIComponent(requestNo),
    "test-token:" + role, { action: "REJECT", remarks: reason, version: 3 }, null, undefined,
    undefined, { redirectOnForbidden: false },
  );
  queue.unmount();

  signInAs("Contact Center CCE");
  render(<MemoryRouter><Requests /></MemoryRouter>);
  await screen.findByText("REJECTED");
  fireEvent.click(screen.getByRole("button", { name: "View details" }));
  const history = await screen.findByRole("group", { name: "Approval action 1" });
  expect(within(history).getByRole("textbox", { name: "Action" })).toHaveValue("REJECTED");
  expect(within(history).getByRole("textbox", { name: "User code" })).toHaveValue(userCode);
  expect(within(history).getByRole("textbox", { name: "Role" })).toHaveValue(role);
  const savedReason = within(history).getByRole("textbox", { name: /Rejection reason/i });
  expect(savedReason).toHaveValue(reason);
  expect(savedReason.readOnly).toBe(true);
  expect(Route.mock.calls.some(([, path]) => path.endsWith("/requests/my"))).toBe(true);
}, 30000);

test("shows access denied on the requester page when the tracking API returns 403", async () => {
  signInAs("Regional Accountant");
  Route.mockResolvedValue({ response: { status: 403 } });
  render(<MemoryRouter><Requests /></MemoryRouter>);
  await screen.findByText(/Access denied. Your signed-in account/);
  expect(Route).toHaveBeenCalledWith(
    "GET", "/warranty-replacement/requests/my", "test-token:Regional Accountant",
    null, null, undefined, undefined, { redirectOnForbidden: false },
  );
});

test("history searches scoped stores, resets paging, and shows a pending return with zero amounts", async () => {
  signInAs("Regional Accountant");
  const today = "2026-12-05";
  const row = { requestNo, storeName: "Thimphu", originalPosNo: "0001", salesReturnNo: "0002",
    returnDate: today, replacementPosNo: null, sapSyncStatus: "PENDING" };
  const calls = [];
  const exports = [];
  const sale = { posNo: "0001", postingDate: today, lines: [{
    itemNumber: "A1", itemDescription: "Device", serialNumber: "000123", imeiNumber: "000456",
    quantity: 0, mop: 0, discount: 0, gst: 0, netAmount: 0,
  }], payments: [{ method: "Cash", amount: 0 }] };
  Route.mockImplementation(async (_, path) => {
    const url = new URL(path, "http://localhost");
    if (url.pathname.endsWith("/filters")) return ok({ today, stores: [{ storeId: 3, storeName: "Thimphu" }] });
    if (url.pathname.endsWith("/details")) {
      expect(url.searchParams.get("requestNo")).toBe(requestNo);
      return ok({ request: { requestNo, status: "EXCHANGE_QUEUED" }, originalSale: sale,
        salesReturn: { ...sale, posNo: "0002" }, replacementSale: null, sapSyncStatus: "PENDING" });
    }
    const params = Object.fromEntries(url.searchParams);
    if (url.pathname.endsWith("/export")) {
      exports.push(params);
      return { ...ok(new Blob(["workbook"])), headers: {
        "content-disposition": 'attachment; filename="history-test.xlsx"',
      } };
    }
    calls.push(params);
    return ok(params.toDate === today ? { content: [row], totalPages: 2 } : { content: [], totalPages: 0 });
  });
  render(<History />);
  await screen.findByRole("cell", { name: "PENDING" });
  expect(screen.getByRole("combobox", { name: "Office" })).toHaveValue("All offices");
  expect(calls[0]).toEqual({ fromDate: today, toDate: today, page: "0", size: "20" });
  fireEvent.click(screen.getByRole("button", { name: "Go to page 2" }));
  await waitFor(() => expect(calls.at(-1).page).toBe("1"));
  await screen.findByRole("cell", { name: "PENDING" });
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Office" }), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: "Thimphu" }));
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(calls.at(-1)).toEqual({ storeId: "3", fromDate: today, toDate: today, page: "0", size: "20" }));
  await screen.findByRole("cell", { name: "PENDING" });
  URL.createObjectURL = jest.fn(() => "blob:history");
  URL.revokeObjectURL = jest.fn();
  const download = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    expect(this.download).toBe("history-test.xlsx");
  });
  fireEvent.click(await screen.findByRole("button", { name: "Download Excel" }));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(exports[0]).toEqual({ storeId: "3", fromDate: today, toDate: today });
  fireEvent.click(await screen.findByRole("button", { name: "View Details" }));
  const dialog = await screen.findByRole("dialog", { name: requestNo });
  await within(dialog).findByText("No document recorded yet.");
  expect(within(dialog).getAllByLabelText("Quantity")[0].value).toBe("0");
  expect(within(dialog).getAllByLabelText("Net amount", { exact: true })[0].value).toBe("0.00");
  expect(within(dialog).queryByRole("button", { name: /approve|reject|edit/i })).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(screen.getByRole("button", { name: "Go to page 2" }));
  await waitFor(() => expect(calls.at(-1)).toEqual({ storeId: "3", fromDate: today, toDate: today, page: "1", size: "20" }));
  await screen.findByRole("cell", { name: "PENDING" });
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Office" }), { key: "ArrowDown" });
  fireEvent.click(await screen.findByRole("option", { name: "All offices" }));
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(calls.at(-1)).toEqual({ fromDate: today, toDate: today, page: "0", size: "20" }));
  await screen.findByRole("cell", { name: "PENDING" });
  fireEvent.change(screen.getByLabelText(/^To date/), { target: { value: "2026-12-04" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  expect(await screen.findByText("To date must be on or after From date.")).toBeTruthy();
  expect(calls).toHaveLength(5);
  fireEvent.change(screen.getByLabelText(/^From date/), { target: { value: "2026-12-04" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await screen.findByText("No posted warranty returns match these filters.");
  fireEvent.click(screen.getByRole("button", { name: "Download Excel" }));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(2));
  expect(exports[1]).toEqual({ fromDate: "2026-12-04", toDate: "2026-12-04" });
}, 30000);
