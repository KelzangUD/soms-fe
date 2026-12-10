import { Chip } from "@mui/material";

export const stockBookingLabel = (status) => {
  if (status === "BOOKED") return "Booked";
  if (status === "AVAILABLE") return "Available";
  return "—";
};

export default function BookingStockStatus({ status }) {
  if (status !== "BOOKED" && status !== "AVAILABLE") return stockBookingLabel(status);
  return <Chip size="small" label={stockBookingLabel(status)}
    color={status === "BOOKED" ? "warning" : "success"} variant="outlined" />;
}
