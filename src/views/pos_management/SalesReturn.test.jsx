import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import SalesReturn from "./SalesReturn";
import Route from "../../routes/Route";

jest.mock("../../routes/Route", () => jest.fn());
jest.mock("../../ui/index", () => ({
  Title: () => null,
  LoaderDialog: () => null,
  Notification: ({ message }) => <div>{message}</div>,
}));

test("posts a sales return only after validation and confirmation", async () => {
  Route.mockResolvedValueOnce({
    status: 200,
    data: { eligibleForReturn: true, returnMode: "FULL_INVOICE_ONLY" },
  }).mockResolvedValueOnce({ status: 201, data: {} });
  render(<SalesReturn />);
  fireEvent.change(screen.getByLabelText(/Invoice No/), { target: { value: "INV-42" } });
  fireEvent.click(screen.getByText("Fetch Details"));
  const create = await screen.findByText("Create & Post Full Return");
  fireEvent.click(create);
  expect(screen.getByText("Return reason is required.")).toBeTruthy();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.change(screen.getByLabelText(/Return Reason/), { target: { value: "Damaged" } });
  fireEvent.click(create);
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getByRole("alert").textContent).toContain("INV-42");
  fireEvent.click(dialog.getByText("Cancel"));
  expect(Route).toHaveBeenCalledTimes(1);
  fireEvent.click(create);
  fireEvent.click(screen.getByText("Post Full Return"));
  await screen.findByText("Sales return posted successfully.");
  expect(Route).toHaveBeenCalledTimes(2);
  expect(Route.mock.calls[1].slice(0, 2)).toEqual(["POST", "/SalesOrder/UpdateSalesReturn"]);
});
