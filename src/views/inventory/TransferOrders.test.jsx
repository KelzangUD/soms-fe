import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import Route from "../../routes/Route";
import TransferOrders from "./TransferOrders";

jest.mock("../../routes/Route", () => jest.fn());
jest.mock("../../contexts/CommonContext", () => ({ useCommon: () => ({ isMdUp: true }) }));
jest.mock("./CreateTransferOrder", () => () => null);
jest.mock("./UpdateTransferOrder", () => () => null);
jest.mock("./ViewTransferOrder", () => () => null);
jest.mock("../../ui/index", () => ({
  LoaderDialog: () => null,
  Notification: ({ message }) => <div>{message}</div>,
}));
jest.mock("../../component/common/index", () => ({
  CustomDataTable: ({ rows, cols }) => rows.map((row) => (
    <div key={row.id}>{cols.find((col) => col.field === "action").renderCell({ row })}</div>
  )),
}));

beforeEach(async () => {
  Route.mockReset().mockResolvedValueOnce({
    status: 200,
    data: [
      { transfer_Order_Number: "TR/123", status: "Not Shipped" },
      { transfer_Order_Number: "TR/456", status: "Shipped" },
    ],
  });
  render(<TransferOrders />);
  await screen.findByLabelText("Delete transfer order TR/123");
});

const openDialog = () => fireEvent.click(screen.getByLabelText("Delete transfer order TR/123"));

test("blocks shipped orders and cancels without deleting", () => {
  expect(screen.getByLabelText("Delete transfer order TR/456").disabled).toBe(true);
  openDialog();
  expect(screen.getByText("TR/123")).toBeTruthy();
  fireEvent.click(screen.getByText("Cancel"));
  expect(Route).toHaveBeenCalledTimes(1);
});

test("deletes the encoded order once and refreshes the list", async () => {
  Route.mockResolvedValueOnce({ status: 200, data: { responseText: "Deleted" } })
    .mockResolvedValueOnce({ status: 200, data: [] });
  openDialog();
  fireEvent.click(screen.getByText("Delete"));
  expect(screen.getByText(/Deleting/).disabled).toBe(true);
  await screen.findByText("Deleted");
  expect(Route.mock.calls[1].slice(0, 2)).toEqual([
    "DELETE", "/transferOrder/deleteTransferOrder?transferOrderNo=TR%2F123",
  ]);
  expect(Route.mock.calls[2][0]).toBe("GET");
  expect(screen.queryByLabelText("Delete transfer order TR/123")).toBeNull();
});

test("keeps the row and shows the backend error", async () => {
  Route.mockResolvedValueOnce({ response: { data: { responseText: "Already shipped" } } });
  openDialog();
  fireEvent.click(screen.getByText("Delete"));
  await screen.findByText("Already shipped");
  expect(screen.getByLabelText("Delete transfer order TR/123")).toBeTruthy();
});
