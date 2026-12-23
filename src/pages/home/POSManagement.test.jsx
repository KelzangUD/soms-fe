import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { MenuItems } from "../../layout/dashboard/SideBar";
import { menuListFilter } from "../../util/CommonUtil";
import POSManagement from "./POSManagement";

jest.mock("../../views/pos_management/index", () => ({
  PricingDetails: () => <div>Pricing page</div>,
  SalesOrder: () => null, SalesReturn: () => null, ApplyEmi: () => null,
  EMIHistory: () => null, EMIApproval: () => null, CreateEmiCustomer: () => null,
  EMIOrganization: () => null, Booking: () => null,
}));

afterEach(() => localStorage.clear());

test.each([
  ["Administrator", undefined, false],
  ["Marketing Officer", ["Create", "Update"], false],
  ["General Manager", [], false],
  ["Another role", ["View"], true],
  ["Administrator", ["View", "Delete"], true],
])("pricing navigation and direct access for %s with %j", (roleName, permissions, allowed) => {
  localStorage.setItem("userDetails", JSON.stringify({ roleName }));
  const privileges = [
    { module: "POS Management", order: 3, pagesWithPermissions: {
      "Sales Order": ["View"], "Pricing Details": ["View"],
    } },
    ...(permissions ? [{ module: "Price Setting", order: 4, pagesWithPermissions: { "Pricing Details": permissions } }] : []),
  ];
  localStorage.setItem("privileges", JSON.stringify(privileges));
  const menu = menuListFilter(MenuItems, privileges);
  expect(menu[0].nestedItems.map(item => item.page)).toEqual(["Sales Order"]);
  expect(menu.filter(item => item.module === "Price Setting")).toHaveLength(allowed ? 1 : 0);
  const expected = allowed ? [{ page: "Pricing Details", route: "pos-management/pricing-details" }] : [];
  expect(menu[1]?.nestedItems ?? []).toEqual(expected);
  expect(menuListFilter(MenuItems, [])).toEqual([]);
  render(
    <MemoryRouter initialEntries={["/home/pos-management/pricing-details"]}>
      <Routes>
        <Route path="/home/pos-management/*" element={<POSManagement />} />
        <Route path="/home/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>
  );
  expect(screen.getByText(allowed ? "Pricing page" : "Dashboard")).toBeTruthy();
});
