import { render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import App from "./App";

jest.mock("./routes/Route", () => jest.fn());
jest.mock("./pages/Home", () => () => null);

test("opens the SOMS sign-in form at the root route", () => {
  render(<App />);
  expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument();
  expect(screen.getByLabelText(/User Name/)).toBeInTheDocument();
});
