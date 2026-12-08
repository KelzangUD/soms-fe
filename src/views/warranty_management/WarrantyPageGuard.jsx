import React from "react";
import { Alert, Box } from "@mui/material";
import { hasPagePermission } from "../../util/PermissionUtil";

const WarrantyPageGuard = ({ page, children }) => {
  if (!hasPagePermission(page, "View")) {
    return (
      <Box sx={{ p: 2 }}>
        <Alert severity="error">You do not have permission to view this page.</Alert>
      </Box>
    );
  }
  return children;
};

export default WarrantyPageGuard;
