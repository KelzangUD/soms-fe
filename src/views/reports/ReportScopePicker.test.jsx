import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import ReportScopePicker, { useReportScope } from "./ReportScopePicker";
import Route from "../../routes/Route";

jest.mock("../../routes/Route", () => jest.fn());

function Fixture() {
  const scope = useReportScope();
  return <><ReportScopePicker scope={scope} token="token" onChange={() => {}}><div>Office selector</div></ReportScopePicker><div data-testid="region">{scope.regionId}</div></>;
}

test("defaults to office and selects a region by ID", async () => {
  Route.mockResolvedValue({ status: 200, data: [{ region_id: "4", region_name: "Paro" }] });
  render(<Fixture />);
  expect(screen.getByText("Office selector")).toBeInTheDocument();
  fireEvent.mouseDown(screen.getByLabelText("Report scope"));
  fireEvent.click(screen.getByRole("option", { name: "Region" }));
  await waitFor(() => expect(Route).toHaveBeenCalledWith("GET", "/Common/getRegion", "token", null, null));
  fireEvent.mouseDown(screen.getAllByRole("combobox")[1]);
  fireEvent.click(await screen.findByRole("option", { name: "Paro" }));
  expect(screen.getByTestId("region")).toHaveTextContent("4");
  fireEvent.mouseDown(screen.getAllByRole("combobox")[1]);
  fireEvent.click(screen.getByRole("option", { name: "ALL" }));
  expect(screen.getByTestId("region")).toHaveTextContent(/^ALL$/);
  fireEvent.mouseDown(screen.getByLabelText("Report scope"));
  fireEvent.click(screen.getByRole("option", { name: "Office" }));
  expect(screen.getByTestId("region")).toBeEmptyDOMElement();
});
