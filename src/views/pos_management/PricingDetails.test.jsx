import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { ThemeProvider, createTheme } from "@mui/material";
import PricingDetails from "./PricingDetails";
import Route from "../../routes/Route";

jest.mock("../../routes/Route", () => jest.fn());
jest.mock("../../contexts/CommonContext", () => ({ useCommon: () => ({ isMdUp: true }) }));
const mockGrid = jest.fn();
jest.mock("../../component/common/index", () => ({
  CustomDataTable: ({ rows, cols, serverOptions }) => {
    mockGrid(serverOptions);
    return rows.map(row => (
    <div key={row.id}>
      {row.status}
      {cols.find(col => col.field === "action")?.renderCell({ row })}
    </div>
    ));
  },
}));
jest.mock("../../ui/index", () => ({
  LoaderDialog: () => null,
  Notification: ({ message }) => <div>{message}</div>,
}));

const row = {
  pricing_id: 5, item_number: "001", sales_type: "TRADE", customer_type: "Distributor",
  uom: "Box", mrp: 12, variant_code: "A", status: null,
};

const page = { content: [row], number: 0, size: 20, totalElements: 42, totalPages: 3 };

function grant(...actions) {
  localStorage.setItem("privileges", JSON.stringify([{
    module: "Price Setting", pagesWithPermissions: { "Pricing Details": ["View", ...actions] },
  }]));
}

beforeEach(() => grant("Create", "Update", "Delete"));
afterEach(() => localStorage.clear());

test.each([
  [[], []],
  [["Create"], ["Add New", "Copy"]],
  [["Update"], ["Edit"]],
  [["Delete"], ["Delete"]],
])("pricing actions require their assigned grants %j", async (permissions, expected) => {
  grant(...permissions);
  await renderPricing();
  const buttons = screen.queryAllByRole("button").map(button => button.getAttribute("aria-label") || button.textContent);
  expect(buttons).toEqual(expected);
});

test("revoking Delete before confirmation prevents the request", async () => {
  await renderPricing();
  fireEvent.click(screen.getByLabelText("Delete"));
  grant();
  fireEvent.click(screen.getByText("Delete"));
  expect(await screen.findByText(/no longer have permission/)).toBeInTheDocument();
  expect(Route).not.toHaveBeenCalledWith("DELETE", "/Pricing/5", null, null, null);
});

async function renderPricing() {
  Route.mockResolvedValueOnce({ status: 200, data: page });
  render(<ThemeProvider theme={createTheme({ palette: { bg: { light: "#333" } } })}>
    <PricingDetails />
  </ThemeProvider>);
  await screen.findByText("Active");
}

test.each([[409, /already exists/], [404, /Item not found/]])("copy handles %i", async (status, message) => {
  await renderPricing();
  Route.mockResolvedValueOnce({ response: { status } });
  fireEvent.click(screen.getByLabelText("Copy"));
  expect(await screen.findByLabelText("Unit Price")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Variant Code"), { target: { value: "B" } });
  fireEvent.click(screen.getByText("Save"));
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(Route).not.toHaveBeenCalledWith("GET", "/Pricing/5/audit", null, null, null);
  expect(Route).toHaveBeenCalledWith("POST", "/Pricing", null, {
    itemNumber: "001", salesType: "TRADE", customerType: "Distributor", uom: "Box",
    type: "ITEM", minimumQuantity: 1, maximumQuantity: 1, unitPrice: 0,
    taxPercentage: 0, priceExclTax: 0, variantCode: "B", mrp: 12,
  }, null);
});

test("edit encodes the variant and username", async () => {
  await renderPricing();
  localStorage.setItem("username", "a+b");
  Route.mockResolvedValueOnce({ status: 200 }).mockResolvedValueOnce({ status: 200, data: page });
  fireEvent.click(screen.getByLabelText("Edit"));
  fireEvent.change(screen.getByLabelText("Variant Code"), { target: { value: "A&B" } });
  fireEvent.click(screen.getByText("Update"));
  await screen.findByText(/updated successfully/);
  expect(Route).toHaveBeenCalledWith("PUT",
    "/Pricing/Update_Pricing?pricing_id=5&mrp=12&userId=a%2Bb&variantCode=A%26B", null, null, null);
});

test("confirmed deletion keeps inactive pricing visible and shows activate icon", async () => {
  await renderPricing();
  Route.mockResolvedValueOnce({ status: 204 })
    .mockResolvedValueOnce({ status: 200, data: { ...page, content: [{ ...row, status: "In_Active" }] } });
  fireEvent.click(screen.getByLabelText("Delete"));
  fireEvent.click(screen.getByText("Delete"));
  await screen.findByText("In_Active");
  expect(Route).toHaveBeenCalledWith("DELETE", "/Pricing/5", null, null, null);
  expect(screen.queryByLabelText("Delete")).not.toBeInTheDocument();
  expect(screen.getByLabelText("Edit")).toBeDisabled();
  expect(screen.getByLabelText("Copy")).toBeDisabled();
  expect(screen.getByLabelText("Activate")).toBeEnabled();
});

test("confirmed activation calls activate endpoint", async () => {
  Route.mockResolvedValueOnce({ status: 200, data: { ...page, content: [{ ...row, status: "In_Active" }] } });
  render(<ThemeProvider theme={createTheme({ palette: { bg: { light: "#333" } } })}>
    <PricingDetails />
  </ThemeProvider>);
  await screen.findByText("In_Active");
  Route.mockResolvedValueOnce({ status: 200 })
    .mockResolvedValueOnce({ status: 200, data: page });
  fireEvent.click(screen.getByLabelText("Activate"));
  fireEvent.click(screen.getByText("Activate"));
  await screen.findByText(/activated successfully/);
  expect(Route).toHaveBeenCalledWith("PUT", "/Pricing/5/activate", null, null, null);
});

test("uses Spring page metadata and sends grid changes to the server", async () => {
  await renderPricing();
  const grid = () => mockGrid.mock.calls[mockGrid.mock.calls.length - 1][0];
  const url = () => Route.mock.calls[Route.mock.calls.length - 1][1];
  expect(url()).toBe("/Pricing?page=0&size=20&sortBy=pricing_id&sortDir=desc");
  expect(grid()).toMatchObject({
    paginationMode: "server", sortingMode: "server", filterMode: "server",
    rowCount: 42, paginationModel: { page: 0, pageSize: 20 },
  });
  Route.mockResolvedValueOnce({ status: 200, data: { ...page, number: 1 } });
  await act(async () => grid().onPaginationModelChange({ page: 1, pageSize: 20 }));
  expect(url()).toContain("page=1&size=20");
  expect(grid().paginationModel.page).toBe(1);
  Route.mockResolvedValueOnce({ status: 200, data: page });
  await act(async () => grid().onSortModelChange([{ field: "mrp", sort: "asc" }]));
  expect(url()).toBe("/Pricing?page=0&size=20&sortBy=mrp&sortDir=asc");
  Route.mockResolvedValueOnce({ status: 200, data: page });
  await act(async () => grid().onFilterModelChange({ quickFilterValues: ["A&B", "1"] }));
  expect(url()).toContain("search=A%26B+1");
  const selects = screen.getAllByRole("combobox");
  for (const [index, value] of ["In_Active", "TRADE"].entries()) {
    Route.mockResolvedValueOnce({ status: 200, data: page });
    fireEvent.mouseDown(selects[index]);
    fireEvent.click(await screen.findByRole("option", { name: value }));
  }
  expect(url()).toContain("status=In_Active&salesType=TRADE");
});
