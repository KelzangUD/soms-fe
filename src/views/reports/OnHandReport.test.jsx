import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";
import OnHandReport from "./OnHandReport";
import Route from "../../routes/Route";
import { exportToExcel } from "react-json-to-excel";
import autoTable from "jspdf-autotable";
import CustomDataTable from "../../component/common/CustomDataTable";

jest.mock("../../routes/Route", () => jest.fn());
jest.mock("../../contexts/CommonContext", () => ({ useCommon: () => ({ regionsOrExtensions: [], itemsList: [], locatorsList: [], fetchLocatorsBasedOnExtension: jest.fn(), isMdUp: true }) }));
jest.mock("react-json-to-excel", () => ({ exportToExcel: jest.fn() }));
jest.mock("jspdf", () => class PDF { save() {} });
jest.mock("jspdf-autotable", () => jest.fn());
const mockGrid = jest.fn();
jest.mock("../../component/common/index", () => ({
  CustomDataTable: (props) => mockGrid(props),
  PrintSection: ({ exportExcel, exportPdf }) => <>
    <button onClick={exportExcel}>Excel</button>
    <button onClick={exportPdf}>PDF</button>
  </>,
}));
beforeEach(() => {
  mockGrid.mockImplementation(({ rows, serverOptions }) => <>
    <div>{rows?.length} rows</div>
    <button onClick={() => serverOptions.onPaginationModelChange({ page: 1, pageSize: 20 })}>Next</button>
    <button disabled={serverOptions.filterMode !== "server"} onClick={() =>
      serverOptions.onFilterModelChange({ items: [], quickFilterValues: ["USB", "Cable"] })}>Quick search</button>
  </>);
});
afterEach(() => {
  jest.useRealTimers();
  localStorage.clear();
  jest.clearAllMocks();
});
jest.mock("../../ui/index", () => ({ LoaderDialog: () => null, Notification: () => null }));

test("Excel keeps the requested column order and each store's region", async () => {
  localStorage.setItem("userDetails", JSON.stringify({ regionName: "ALL", roleId: 37 }));
  Route.mockResolvedValue({ status: 200, data: ["Paro", "Thimphu"].map((region, i) => ({
    store_name: "Office " + i, region_name: region, transaction_quantity: "3",
    serial_number: "001", imei_number: "123", serial_controlled: "Y", booking_status: "AVAILABLE",
  })) });
  render(<OnHandReport />);
  await screen.findByText("2 rows", {}, { timeout: 5000 });
  fireEvent.click(screen.getByRole("button", { name: "Excel" }));
  await waitFor(() => expect(exportToExcel).toHaveBeenCalled());
  const [rows] = exportToExcel.mock.calls[0];
  expect(Object.keys(rows[0])).toEqual([
    "sl", "Item", "Item Description", "UOM", "Transaction Quantity", "Serial Number",
    "Sub-inventory ID", "Locator ID", "Store Name", "Region", "Booking Status",
  ]);
  expect(rows.map(row => row.Region)).toEqual(["Paro", "Thimphu"]);
  expect(rows[0]["Serial Number"]).toBe("001");
  localStorage.removeItem("userDetails");
});

test("reset restores the default office filters and searches again", async () => {
  localStorage.setItem("userDetails", JSON.stringify({ regionName: "Paro", roleId: 37, locator: "Stock" }));
  Route.mockResolvedValue({ status: 200, data: [] });
  render(<OnHandReport />);
  await waitFor(() => expect(Route.mock.calls.some(([, path]) => path.startsWith("/OnHand/"))).toBe(true));
  await waitFor(() => expect(screen.getByRole("button", { name: "Reset" })).toBeEnabled());
  fireEvent.change(screen.getByLabelText(/Serial No\./), { target: { value: "123" } });
  fireEvent.click(screen.getByRole("button", { name: "Reset" }));
  await waitFor(() => expect(Route.mock.calls.filter(([, path]) => path.startsWith("/OnHand/")).length).toBe(2));
  const path = Route.mock.calls.filter(([, endpoint]) => endpoint.startsWith("/OnHand/")).pop()[1];
  const query = new URLSearchParams(path.split("?")[1]);
  expect(query.get("storeName")).toBe("Paro");
  expect(query.get("serialNo")).toBe("ALL");
  expect(query.get("locator_id")).toBe("ALL");
  expect(query.has("regionId")).toBe(false);
  expect(screen.getByLabelText(/Serial No\./)).toHaveValue("ALL");
  localStorage.clear();
});

const queries = () => Route.mock.calls.filter(([, path]) => path.startsWith("/OnHand/"))
  .map(([, path]) => Object.fromEntries(new URLSearchParams(path.split("?")[1])));
const grid = () => mockGrid.mock.calls.at(-1)[0];
const page = (item, totalElements = 45, number = 0, size = 20) => ({
  status: 200, data: { content: [{ id: item, item }], number, size, totalElements,
    totalPages: Math.ceil(totalElements / size) },
});

test("the actual grid debounces database search and reset drops pending typing", async () => {
  jest.useFakeTimers();
  localStorage.setItem("userDetails", JSON.stringify({ regionName: "Paro", roleId: 37 }));
  mockGrid.mockImplementation(props => <CustomDataTable {...props} />);
  Route.mockImplementation(async (_, path) => {
    if (!path.startsWith("/OnHand/")) return { status: 200, data: [] };
    const query = new URLSearchParams(path.split("?")[1]);
    if (query.get("search") === "USB Cable") return page("USB Cable", 1);
    return query.get("page") === "1" ? page("USB Cable", 45, 1) : page("Initial");
  });
  render(<React.StrictMode><OnHandReport /></React.StrictMode>);
  await waitFor(() => expect(grid().rows[0]?.item).toBe("Initial"));
  const input = screen.getByPlaceholderText("Search...");
  expect(grid().rows[0].item).toBe("Initial");
  expect(queries()).toHaveLength(1);
  fireEvent.click(screen.getByLabelText("Go to next page"));
  await waitFor(() => expect(grid().rows[0].item).toBe("USB Cable"));
  expect(queries().at(-1).page).toBe("1");
  fireEvent.click(screen.getByLabelText("Go to previous page"));
  await waitFor(() => expect(grid().rows[0].item).toBe("Initial"));
  expect(queries()).toHaveLength(3);
  fireEvent.change(input, { target: { value: "USB" } });
  fireEvent.change(input, { target: { value: "USB Cable" } });
  await act(async () => { jest.advanceTimersByTime(499); });
  expect(queries()).toHaveLength(3);
  await act(async () => { jest.advanceTimersByTime(1); });
  expect(queries()).toHaveLength(4);
  expect(queries().at(-1)).toMatchObject({ page: "0", size: "20", search: "USB Cable" });
  expect(grid().rows[0].item).toBe("USB Cable");
  expect(grid().serverOptions.rowCount).toBe(1);
  fireEvent.change(input, { target: { value: "discard" } });
  fireEvent.click(within(screen.getByRole("grid")).getByLabelText("Clear"));
  await act(async () => { jest.advanceTimersByTime(600); });
  expect(input).toHaveValue("");
  expect(queries()).toHaveLength(5);
  expect(queries().at(-1)).not.toHaveProperty("search");
  fireEvent.change(input, { target: { value: "pending" } });
  fireEvent.click(screen.getByText("Reset"));
  await act(async () => { jest.advanceTimersByTime(600); });
  expect(screen.getByPlaceholderText("Search...")).toHaveValue("");
  expect(queries()).toHaveLength(6);
  expect(queries().at(-1)).not.toHaveProperty("search");
}, 30000);

test("quick search resets the page and stays applied to paging and export", async () => {
  localStorage.setItem("userDetails", JSON.stringify({ regionName: "Paro", roleId: 37 }));
  Route.mockClear().mockResolvedValue({ status: 200, data: [] });
  render(<OnHandReport />);
  const requests = () => Route.mock.calls.filter(([, path]) => path.startsWith("/OnHand/"))
    .map(([, path]) => new URLSearchParams(path.split("?")[1]));
  await waitFor(() => expect(requests()).toHaveLength(1));
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText("Quick search"));
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText("Excel"));
  await waitFor(() => expect(requests()).toHaveLength(5));
  expect(requests().map(q => q.get("page"))).toEqual(["0", "1", "0", "1", null]);
  for (const q of requests().slice(2)) {
    expect(q.get("search")).toBe("USB Cable");
    expect(q.get("storeName")).toBe("Paro");
    expect(q.get("serialNo")).toBe("ALL");
  }
  localStorage.clear();
});

test("applied filters survive paging, resizing, full exports and clearing search", async () => {
  localStorage.setItem("userDetails", JSON.stringify({ regionName: "Paro", roleId: 37 }));
  const records = Array.from({ length: 53 }, (_, id) => ({ id, item: "Cable " + id }));
  Route.mockImplementation(async (_, path) => {
    if (!path.startsWith("/OnHand/")) return { status: 200, data: [] };
    const q = new URLSearchParams(path.split("?")[1]);
    if (!q.has("page")) return { status: 200, data: records };
    const number = Number(q.get("page")), size = Number(q.get("size"));
    const totalElements = q.has("search") ? 53 : 120;
    return { status: 200, data: { content: records.slice(number * size, (number + 1) * size),
      page: { number, size, totalElements, totalPages: Math.ceil(totalElements / size) } } };
  });
  render(<OnHandReport />);
  await screen.findByText("20 rows");
  fireEvent.change(screen.getByLabelText(/Serial No\./), { target: { value: "S+1" } });
  fireEvent.change(screen.getByLabelText(/IMEI No\./), { target: { value: "012" } });
  const click = async name => {
    fireEvent.click(screen.getByText(name));
    await waitFor(() => expect(screen.getByText("Search")).toBeEnabled());
  };
  await click("Search");
  await click("Next");
  await click("Quick search");
  expect(grid().serverOptions.paginationMode).toBe("server");
  expect(grid().serverOptions.paginationModel.page).toBe(0);
  expect(grid().serverOptions.rowCount).toBe(53);
  await click("Next");
  expect(grid().rows[0].sl).toBe(21);
  await act(async () => { grid().serverOptions.onPaginationModelChange({ page: 1, pageSize: 50 }); });
  expect(queries().at(-1)).toMatchObject({ page: "0", size: "50" });
  await click("Excel");
  await click("PDF");
  expect(exportToExcel.mock.calls[0][0]).toHaveLength(53);
  expect(autoTable.mock.calls[0][1].body).toHaveLength(53);
  for (const q of queries().slice(3)) expect(q.search).toBe("USB Cable");
  for (const q of queries().slice(-2)) {
    expect(q).not.toHaveProperty("page");
    expect(q).not.toHaveProperty("size");
  }
  await act(async () => { grid().serverOptions.onFilterModelChange({ items: [], quickFilterValues: [] }); });
  expect(grid().serverOptions.rowCount).toBe(120);
  expect(queries().at(-1)).not.toHaveProperty("search");
  for (const q of queries().slice(1)) expect(q).toMatchObject({
    storeName: "Paro", serialNo: "S+1", imei_no: "012", locator_id: "ALL", item: "ALL", revenueHead: "ALL",
  });
}, 30000);

test("duplicate page events and late responses cannot replace newer results", async () => {
  localStorage.setItem("userDetails", JSON.stringify({ regionName: "Paro", roleId: 37 }));
  let resolveOld;
  Route.mockImplementation(async (_, path) => {
    if (!path.startsWith("/OnHand/")) return { status: 200, data: [] };
    if (path.includes("page=1")) return new Promise(resolve => { resolveOld = resolve; });
    return path.includes("search=") ? page("Match", 1) : page("Initial");
  });
  render(<OnHandReport />);
  await screen.findByText("1 rows");
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText("Next"));
  fireEvent.click(screen.getByText("Quick search"));
  await waitFor(() => expect(grid().rows[0].item).toBe("Match"));
  await act(async () => { resolveOld(page("Old", 45, 1)); });
  expect(queries()).toHaveLength(3);
  expect(grid().rows[0].item).toBe("Match");
  expect(grid().serverOptions.rowCount).toBe(1);
});

test("regional quick search and export use the applied region and locator", async () => {
  localStorage.setItem("userDetails", JSON.stringify({ regionName: "Paro", roleId: 37 }));
  Route.mockImplementation(async (_, path) => {
    if (path === "/Common/getRegion") return { status: 200, data: [{ region_id: 4, region_name: "West" }] };
    if (path.includes("page=")) return page("Item");
    return { status: 200, data: [] };
  });
  render(<OnHandReport />);
  await screen.findByText("1 rows");
  const select = async (label, name) => {
    fireEvent.mouseDown(screen.getByRole("combobox", { name: label }));
    fireEvent.click(await screen.findByRole("option", { name }));
  };
  await select(/Report scope/, "Region");
  await select("Region", "West");
  fireEvent.change(screen.getByLabelText("Locator"), { target: { value: "FRESHS" } });
  fireEvent.click(screen.getByText("Search"));
  await screen.findByText("1 rows");
  fireEvent.click(screen.getByText("Quick search"));
  await waitFor(() => expect(screen.getByText("Search")).toBeEnabled());
  fireEvent.click(screen.getByText("Excel"));
  await waitFor(() => expect(exportToExcel).toHaveBeenCalled());
  expect(queries()).toHaveLength(4);
  for (const q of queries().slice(-2)) {
    expect(q).toMatchObject({ regionId: "4", locator_id: "FRESHS", search: "USB Cable" });
    expect(q).not.toHaveProperty("storeName");
  }
}, 30000);
