import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Booking from "./Booking";
import Route from "../../routes/Route";

jest.mock("../../routes/Route", () => jest.fn());
jest.mock("../../ui", () => ({
  Title: ({ title }) => <h1>{title}</h1>,
  LoaderDialog: () => null,
  Notification: ({ message }) => <div role="alert">{message}</div>,
}));

const stock = {
  item: "PHONE", item_description: "Test phone", store_name: "Test Office",
  sub_inventory_id: "FA", locator_id: "Stock", serial_number: "000123",
  imei_number: "000456", transaction_quantity: "1", booking_status: "AVAILABLE",
};
const saved = {
  bookingNo: "BK/TH1/2026/00001", status: "ACTIVE", customerName: "Booking Test",
  customerMobileNo: "17123456", preferredStoreId: 12, expiresAt: "2026-12-10T10:00:00", lines: [],
};
const ok = (data) => ({ status: 200, data });

function signIn(roleName, grants = ["View", "Create"]) {
  localStorage.setItem("userDetails", JSON.stringify({
    roleName, storeId: 12, regionName: "Test Office", subInventory: "FA", locator: "Stock",
  }));
  localStorage.setItem("privileges", JSON.stringify([{
    module: "Booking", pagesWithPermissions: { "Booking Details": grants },
  }]));
}

beforeEach(() => {
  Route.mockImplementation(async (method, path) => {
    if (path === "/Common/FetchStore") return ok([{ id: 12, name: "Test Office" }]);
    if (path.startsWith("/Common/FetchSubinventry_By_Location?")) return ok([{ id: "FA" }]);
    if (path.startsWith("/Common/Fetch_Locator?")) return ok([{ id: "Stock" }]);
    if (method === "GET" && path.startsWith("/OnHand/")) return ok([stock]);
    if ((method === "POST" && path === "/Booking") || path === "/Booking?bookingNo=BK%2FTH1%2F2026%2F00001") return ok(saved);
    return ok([]);
  });
});

afterEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
});

test.each([
  "Regional Manager", "Regional Accountant", "Contact Center CCE",
  "CC Executive Region", "CC Executive Extension",
])("%s can submit a serial booking with the API fields", async (role) => {
  signIn(role);
  render(<Booking />);
  fireEvent.click(screen.getByRole("button", { name: "New Booking" }));
  fireEvent.change(screen.getByLabelText(/customer name/i), { target: { value: "Booking Test" } });
  fireEvent.change(screen.getByLabelText(/mobile number/i), { target: { value: "17123456" } });
  fireEvent.change(screen.getByLabelText("Serial number"), { target: { value: "000123" } });
  fireEvent.click(screen.getByRole("button", { name: "Search Serial" }));
  const add = await screen.findByRole("button", { name: "Add device" });
  expect(add).toBeEnabled();
  const lookup = Route.mock.calls.find(([, path]) => path.startsWith("/OnHand/"));
  expect(Object.fromEntries(new URLSearchParams(lookup[1].split("?")[1]))).toEqual({
    storeName: "Test Office", item: "ALL", locator_id: "Stock", serialNo: "000123", imei_no: "ALL",
  });
  fireEvent.click(add);
  fireEvent.click(screen.getByRole("button", { name: "Create Booking" }));
  expect(await screen.findByText("Booking BK/TH1/2026/00001 created.")).toBeInTheDocument();
  const [, , , body] = Route.mock.calls.find(([method]) => method === "POST");
  expect(body).toEqual({
    customerName: "Booking Test", customerMobileNo: "17123456", customerCid: "",
    remarks: "", preferredStoreId: 12,
    lines: [{ storeId: 12, subInventoryId: "FA", locatorId: "Stock", itemNumber: "PHONE",
      quantity: 1, serialNumber: "000123", imeiNumber: "000456" }],
  });
});

test.each([
  "Administrator", "Audit Officer", "General Manager", "Head Office Accountant", "HRMS User",
  "Inventory Officer", "Marketing Officer", "Revenue Officer", "Samsung Technician", "SAP User",
])("%s can view an existing booking and cannot create one", async (role) => {
  signIn(role, ["View"]);
  render(<Booking />);
  expect(screen.queryByRole("button", { name: "New Booking" })).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Serial number")).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Find booking number"), { target: { value: "BK/TH1/2026/00001" } });
  fireEvent.click(screen.getByRole("button", { name: "Search Booking" }));
  expect(await screen.findByText("ACTIVE")).toBeInTheDocument();
  expect(Route.mock.calls.some(([method]) => method === "POST")).toBe(false);
});

test("an eligible role still needs the Create grant", async () => {
  signIn("Regional Manager", ["View"]);
  render(<Booking />);
  await waitFor(() => expect(Route).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: "New Booking" })).not.toBeInTheDocument();
});

test("a booked serial is shown and cannot be added", async () => {
  signIn("Regional Manager");
  Route.mockImplementation(async (_, path) => path.startsWith("/OnHand/")
    ? ok([{ ...stock, booking_status: "BOOKED" }]) : ok([]));
  render(<Booking />);
  fireEvent.click(screen.getByRole("button", { name: "New Booking" }));
  fireEvent.change(screen.getByLabelText("Serial number"), { target: { value: "000123" } });
  fireEvent.click(screen.getByRole("button", { name: "Search Serial" }));
  expect(await screen.findByText("Booked")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Add device" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Create Booking" })).toBeDisabled();
});

test("accepts the assigned locator when the API returns different capitalization", async () => {
  signIn("Regional Manager");
  localStorage.setItem("userDetails", JSON.stringify({
    roleName: "Regional Manager", storeId: 12, regionName: "Test Office", subInventory: "FA", locator: "PHURBA LHAMO",
  }));
  Route.mockImplementation(async (_, path) => path.startsWith("/OnHand/")
    ? ok([{ ...stock, serial_number: "F6N1HF44TM", locator_id: "Phurba Lhamo" }]) : ok([]));
  render(<Booking />);
  fireEvent.click(screen.getByRole("button", { name: "New Booking" }));
  fireEvent.change(screen.getByLabelText("Serial number"), { target: { value: "F6N1HF44TM" } });
  fireEvent.click(screen.getByRole("button", { name: "Search Serial" }));
  expect(await screen.findByRole("button", { name: "Add device" })).toBeEnabled();
});

test("cancels an active booked item by serial number with optional reason and refreshes", async () => {
  signIn("Regional Manager");
  let cancelled = false;
  Route.mockImplementation(async (method, path) => {
    if (path === "/Common/FetchStore") return ok([{ id: 12, name: "Test Office" }]);
    if (method === "GET" && path.startsWith("/Report/booking?")) {
      return ok([{
        bookingNo: "BK/TH1/2026/00001", bookingDate: "2026-12-23", customerName: "Booking Test",
        customerMobileNo: "17123456", itemNumber: "PHONE", itemDescription: "Test phone",
        serialNumber: "000123", storeName: "Test Office", subInventoryId: "FA",
        locatorId: "Stock", status: cancelled ? "CANCELLED" : "ACTIVE",
      }]);
    }
    if (method === "POST" && path === "/Booking/cancel") {
      cancelled = true;
      return ok({ status: "CANCELLED" });
    }
    return ok([]);
  });
  render(<Booking />);
  fireEvent.click(await screen.findByRole("button", { name: "Cancel Booking" }));
  expect(screen.getByText(/Cancel Booking - 000123/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Cancellation Reason/i), { target: { value: "Customer requested" } });
  fireEvent.click(screen.getByRole("button", { name: "Confirm Cancel" }));
  expect(await screen.findByText("Booking cancelled for serial 000123.")).toBeInTheDocument();
  expect(Route).toHaveBeenCalledWith(
    "POST",
    "/Booking/cancel",
    null,
    { serialNumber: "000123", cancellationReason: "Customer requested" },
    null,
    "application/json",
    undefined,
    { redirectOnForbidden: false }
  );
  expect(await screen.findByText("CANCELLED")).toBeInTheDocument();
});
