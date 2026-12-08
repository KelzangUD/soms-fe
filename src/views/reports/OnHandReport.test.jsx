import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import OnHandReport from "./OnHandReport";
import Route from "../../routes/Route";

jest.mock("../../routes/Route", () => jest.fn());
jest.mock("../../contexts/CommonContext", () => ({ useCommon: () => ({ regionsOrExtensions: [], itemsList: [], locatorsList: [], fetchLocatorsBasedOnExtension: jest.fn(), isMdUp: true }) }));
jest.mock("../../component/common/index", () => ({ CustomDataTable: () => null, PrintSection: () => null }));
jest.mock("../../ui/index", () => ({ LoaderDialog: () => null, Notification: () => null }));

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
