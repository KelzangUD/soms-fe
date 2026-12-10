import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Route from "../../routes/Route";
import RetailRepairReport from "./RetailRepairReport";

jest.mock("../../routes/Route", () => jest.fn());

const today = "2026-12-05";
const office = { storeId: 10, storeName: "Thimphu" };
const repairRow = {
  posNo: "RP/TH1/2026/00001", storeName: "Thimphu", postingDate: today,
  originalPosNo: "SO/TH1/2026/00123", originalItemCode: "MH-IPN-0000120",
  originalItemName: "iPhone", originalMop: 50000, originalDeviceGst: 2500,
  invoiceGross: 3500, invoiceGst: 175, invoiceNet: 3675,
  invoiceLines: [{ itemCode: "SP-ASP-0000006", itemName: "Case", quantity: 1,
    itemMop: 1000, serviceCharge: 2500, itemGst: 50, serviceChargeGst: 125,
    lineGst: 175, lineNetAmount: 3675 }],
};

afterEach(() => {
  jest.restoreAllMocks();
  Route.mockReset();
  localStorage.clear();
});

test.each([
  [true, "ALL", false],
  [false, "10", true],
])("uses backend scope flag for ALL and locked office selection (%s)", async (canSelectAllInScope, selectedStore, locked) => {
  const queries = [];
  localStorage.setItem("access_token", "repair-report-token");
  Route.mockImplementation(async (method, path, token) => {
    expect(method).toBe("GET");
    expect(token).toBe("repair-report-token");
    const url = new URL(path, "http://localhost");
    if (url.pathname.endsWith("/filters")) {
      return { status: 200, data: { today, canSelectAllInScope, regionName: "Western", offices: [office] } };
    }
    queries.push(Object.fromEntries(url.searchParams));
    return { status: 200, data: { page: 0, size: 20, totalPages: 1, content: [repairRow] } };
  });

  render(<RetailRepairReport />);
  await screen.findByRole("cell", { name: "Nu 3,675.00" });
  expect(queries[0].storeId).toBe(selectedStore);
  expect(screen.getByRole("combobox", { name: "Store" }).getAttribute("aria-disabled") === "true").toBe(locked);
  expect(screen.getByText("Western")).toBeTruthy();
  expect(queries[0]).toEqual({ storeId: selectedStore, fromDate: today, toDate: today, page: "0", size: "20" });

  fireEvent.click(screen.getByRole("button", { name: "View invoice lines for RP/TH1/2026/00001" }));
  expect(await screen.findByRole("table", { name: "Repair invoice lines" })).toBeTruthy();
  expect(screen.getByRole("cell", { name: "Nu 125.00" })).toBeTruthy();
  expect(screen.getAllByRole("cell", { name: "Nu 3,675.00" })).toHaveLength(2);
});

test("does not infer ALL access from legacy flags and shows the missing scope contract", async () => {
  Route.mockImplementation(async (_method, path) => path.endsWith("/filters")
    ? { status: 200, data: { today, allOfficesAllowed: true, offices: [office] } }
    : { status: 200, data: { page: 0, size: 20, totalPages: 0, content: [] } });
  render(<RetailRepairReport />);
  await screen.findByText(/must include the backend canSelectAllInScope flag/);
  expect(Route.mock.calls.some((call) => call[1].includes("storeId=ALL"))).toBe(false);
  expect(screen.queryByRole("option", { name: "ALL" })).toBeNull();
});

test("validates date range and requests the next backend page", async () => {
  localStorage.setItem("access_token", "repair-report-token");
  const queries = [];
  Route.mockImplementation(async (_method, path) => {
    const url = new URL(path, "http://localhost");
    if (url.pathname.endsWith("/filters")) return { status: 200,
      data: { today, canSelectAllInScope: true, offices: [office, { storeId: 11, storeName: "Paro" }] } };
    queries.push(Object.fromEntries(url.searchParams));
    return { status: 200, data: { page: Number(url.searchParams.get("page")), size: 20,
      totalPages: 2, content: [repairRow] } };
  });
  render(<RetailRepairReport />);
  await screen.findByRole("cell", { name: "Nu 3,675.00" });
  queries.length = 0;
  const dateInputs = Array.from(document.querySelectorAll('input[type="date"]'));
  fireEvent.change(dateInputs[0], { target: { value: "2026-12-06" } });
  fireEvent.change(dateInputs[1], { target: { value: "2026-12-05" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply / Search" }));
  expect(await screen.findByText("To date must be on or after From date.")).toBeTruthy();
  expect(queries).toHaveLength(0);
  fireEvent.change(dateInputs[1], { target: { value: "2026-12-06" } });
  fireEvent.click(screen.getByRole("button", { name: "Apply / Search" }));
  await screen.findByRole("button", { name: "Go to page 2" });
  expect(queries[0]).toEqual({ storeId: "ALL", fromDate: "2026-12-06", toDate: "2026-12-06", page: "0", size: "20" });
  fireEvent.click(screen.getByRole("button", { name: "Go to page 2" }));
  await waitFor(() => expect(queries[1]).toEqual({ ...queries[0], page: "1" }));
});

test("exports all matching rows with applied filters, no paging, and server filename", async () => {
  localStorage.setItem("access_token", "repair-report-token");
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => "blob:repair-report");
  URL.revokeObjectURL = jest.fn();
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    expect(this.download).toBe("all-repairs.xlsx");
  });
  try {
    Route.mockImplementation(async (_method, path) => {
      const url = new URL(path, "http://localhost");
      if (url.pathname.endsWith("/filters")) return { status: 200,
        data: { today, canSelectAllInScope: true, offices: [office] } };
      if (url.pathname.endsWith("/export")) return { status: 200, data: new Blob(["xlsx"]),
        headers: { "content-disposition": "attachment; filename=all-repairs.xlsx" } };
      return { status: 200, data: { page: 0, size: 20, totalPages: 2, content: [repairRow] } };
    });
    render(<RetailRepairReport />);
    await screen.findByRole("cell", { name: "RP/TH1/2026/00001" });
    fireEvent.click(screen.getByRole("button", { name: "Download Excel" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(Route.mock.calls.at(-1)[1]).toBe(
      "/warranty-repair/report/export?storeId=ALL&fromDate=2026-12-05&toDate=2026-12-05",
    );
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});

test("shows an API permission error without redirecting", async () => {
  localStorage.setItem("access_token", "repair-report-token");
  Route.mockResolvedValue({ response: { status: 403 } });
  render(<RetailRepairReport />);
  await screen.findByText(/Access denied/);
  expect(Route).toHaveBeenCalledTimes(1);
  expect(Route).toHaveBeenCalledWith("GET", "/warranty-repair/report/filters", "repair-report-token",
    null, null, "application/json", undefined, { redirectOnForbidden: false });
});
