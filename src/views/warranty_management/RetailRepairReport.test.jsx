import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import Route from "../../routes/Route";
import RetailRepairReport from "./RetailRepairReport";

jest.mock("../../routes/Route", () => jest.fn());

const today = "2026-12-05";

afterEach(() => {
  jest.restoreAllMocks();
  Route.mockReset();
  localStorage.clear();
});

test.each([
  [false, "Thimphu", { officeId: "10" }],
  [true, "All offices", {}],
])("uses server office scope (all offices allowed: %s)", async (allOfficesAllowed, selected, officeParams) => {
  const queries = [];
  localStorage.setItem("access_token", "report-test-token");
  Route.mockImplementation(async (method, path, token) => {
    expect(method).toBe("GET");
    expect(token).toBe("report-test-token");
    const url = new URL(path, "http://localhost");
    if (url.pathname.endsWith("/filters")) {
      return { status: 200, data: { today, allOfficesAllowed, regionName: "Western",
        offices: [{ id: 10, name: "Thimphu" }] } };
    }
    queries.push(Object.fromEntries(url.searchParams));
    return { status: 200, data: { content: [{ repairReference: "REPAIR-001", finalPayable: 0 }], totalPages: 2 } };
  });

  render(<RetailRepairReport />);
  await screen.findByRole("cell", { name: "0.00" });
  expect(screen.getByRole("combobox", { name: "Office" }).value).toBe(selected);
  expect(screen.getByText("Western")).toBeTruthy();
  expect(queries[0]).toEqual({ ...officeParams, fromDate: today, toDate: today, page: "0", size: "20" });

  fireEvent.change(screen.getByLabelText(/^From date/), { target: { value: "2026-12-06" } });
  fireEvent.click(screen.getByRole("button", { name: "Go to page 2" }));
  await waitFor(() => expect(queries[1]).toEqual({ ...queries[0], page: "1" }));
  await screen.findByRole("cell", { name: "0.00" });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await screen.findByText("To date must be on or after From date.");
  expect(queries).toHaveLength(2);
  fireEvent.change(screen.getByLabelText(/^To date/), { target: { value: "2026-12-06" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(queries[2]).toEqual({
    ...officeParams, fromDate: "2026-12-06", toDate: "2026-12-06", page: "0", size: "20",
  }));
});

test("exports the applied filters without paging", async () => {
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => "blob:repair-report");
  URL.revokeObjectURL = jest.fn();
  const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function () {
    expect(this.download).toBe("retail-repair-report.xlsx");
  });
  try {
    Route.mockResolvedValueOnce({ status: 200, data: { today, allOfficesAllowed: false,
      offices: [{ id: 10, name: "Thimphu" }] } })
      .mockResolvedValueOnce({ status: 200, data: { content: [], totalPages: 0 } })
      .mockResolvedValueOnce({ status: 200, data: new Blob(["workbook"]) });
    render(<RetailRepairReport />);
    await screen.findByText("No posted Retail repairs match these filters.");
    fireEvent.change(screen.getByLabelText(/^To date/), { target: { value: "2026-12-06" } });
    fireEvent.click(screen.getByRole("button", { name: "Download Excel" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(Route).toHaveBeenLastCalledWith("GET",
      "/warranty-repair/report/export?fromDate=2026-12-05&toDate=2026-12-05&officeId=10",
      null, null, null, "application/json", "blob", { redirectOnForbidden: false });
  } finally {
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});

test("shows access denied in place when report filters are forbidden", async () => {
  Route.mockResolvedValue({ response: { status: 403 } });
  render(<RetailRepairReport />);
  await screen.findByText(/Access denied/);
  expect(Route).toHaveBeenCalledTimes(1);
});
