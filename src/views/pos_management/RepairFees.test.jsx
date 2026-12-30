import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { canOpenModule } from "../../util/PermissionUtil";
import { permissionColumns } from "../../component/roles_and_permission/permissionColumns";
import Route from "../../routes/Route";
import RepairFees from "./RepairFees";

jest.mock("../../routes/Route", () => jest.fn());
const fee = "Manage Repair Fees";
function login(roleName, actions, module = "Price Setting") {
  localStorage.setItem("userDetails", JSON.stringify({ roleName }));
  localStorage.setItem("privileges", JSON.stringify([{ module, pagesWithPermissions: { "Pricing Details": actions } }]));
}
afterEach(() => { localStorage.clear(); jest.resetAllMocks(); });

test.each([
  ["Administrator", ["View"]], ["Administrator", [fee]],
  ["Administrator", ["View", fee], "POS Management"],
  ["Marketing Officer", ["View", fee]], ["General Manager", ["View", fee]], ["Audit Officer", ["View", fee]],
])("hides fee controls for %s with %j", (role, actions, module = "Price Setting") => {
  login(role, actions, module);
  render(<RepairFees />);
  expect(screen.queryByText(fee)).toBeNull();
  expect(Route).not.toHaveBeenCalled();
});

test("administrator can list, edit, create and deactivate bands", async () => {
  login("Administrator", ["View", fee]);
  const terms = { minimumPrice: 1, maximumPrice: null, serviceCharge: 3, effectiveFrom: "2099-01-01", effectiveTo: null };
  const rows = [{ id: 7, terms, status: "Active" }];
  Route.mockImplementation(async method => method === "GET" ? { status: 200, data: rows } : { status: 204 });
  render(<RepairFees />);
  fireEvent.click(screen.getByText(fee));
  fireEvent.click(await screen.findByText("Edit"));
  fireEvent.change(screen.getByLabelText(/Service charge/), { target: { value: "5" } });
  fireEvent.submit(screen.getByLabelText(/Service charge/).form);
  await screen.findByText("Edit");
  expect(Route.mock.calls[1].slice(0, 4)).toEqual(["PUT", "/warranty-repair/fee-bands/7", null, { ...terms, serviceCharge: "5" }]);
  fireEvent.click(screen.getByText("New fee band"));
  for (const [label, value] of [[/Minimum price/, "0"], [/Service charge/, "4"], [/Effective from/, "2099-01-02"]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.submit(screen.getByLabelText(/Service charge/).form);
  await screen.findByText("Edit");
  expect(Route.mock.calls[3].slice(0, 2)).toEqual(["POST", "/warranty-repair/fee-bands"]);
  const confirm = jest.spyOn(window, "confirm").mockReturnValue(true);
  fireEvent.click(screen.getByText("Deactivate"));
  await waitFor(() => expect(Route).toHaveBeenCalledTimes(7));
  expect(Route.mock.calls[5].slice(0, 2)).toEqual(["POST", "/warranty-repair/fee-bands/7/deactivate"]);
  confirm.mockRestore();
});

test.each(["Marketing Officer", "Audit Officer", "General Manager", "Regional Accountant"])(
  "module visibility for %s respects revocation and View", role => {
    login(role, []);
    for (const module of ["Purchase", "Collections"]) {
      expect(canOpenModule(module, [])).toBe(false);
      expect(canOpenModule(module, [{ module, pagesWithPermissions: { page: ["View"] } }]))
        .toBe(role === "Regional Accountant");
    }
  });
test("permission editors show fee grants only when returned", () => {
  expect(permissionColumns([])).not.toContain(fee);
  expect(permissionColumns([{ permission_name: fee }])).toContain(fee);
});
