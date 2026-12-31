import React from "react";
import { Routes, Route } from "react-router-dom";
import { Alert } from "@mui/material";
import SamsungWarrantyReport from "../../views/reports/SamsungWarrantyReport";
import RetailRepairReport from "../../views/warranty_management/RetailRepairReport";
import SalesOrder from "../../views/pos_management/SalesOrder";
import { canViewWarrantyReport, hasPagePermission } from "../../util/PermissionUtil";
import {
  WarrantyReplacementRequests,
  WarrantyReplacementApproval,
  WarrantyReplacementFulfillment,
  WarrantyReplacementHistory,
} from "../../views/warranty_management";
import WarrantyPageGuard from "../../views/warranty_management/WarrantyPageGuard";

const WarrantyManagement = () => (
  <Routes>
    <Route path="/warranty-report" element={canViewWarrantyReport()
      ? <SamsungWarrantyReport />
      : <Alert severity="error">You do not have permission to view the Warranty Report.</Alert>} />
    <Route path="/warranty-replacement-requests" element={<WarrantyPageGuard page="Warranty Replacement Requests"><WarrantyReplacementRequests /></WarrantyPageGuard>} />
    <Route path="/warranty-replacement-approval" element={<WarrantyPageGuard page="Warranty Replacement Approval"><WarrantyReplacementApproval /></WarrantyPageGuard>} />
    <Route path="/warranty-repair" element={hasPagePermission("Warranty Repair", "View") && hasPagePermission("Warranty Repair", "Create")
      ? <SalesOrder mode="warrantyRepair" />
      : <Alert severity="error">Warranty Repair View and Create permissions are required.</Alert>} />
    <Route path="/replacement-fulfillment" element={<WarrantyPageGuard page="Replacement Fulfillment"><WarrantyReplacementFulfillment /></WarrantyPageGuard>} />
    <Route path="/warranty-replacement-history" element={<WarrantyPageGuard page="Warranty Replacement History"><WarrantyReplacementHistory /></WarrantyPageGuard>} />
    <Route path="/retail-repair-report" element={<WarrantyPageGuard page="Retail Repair Report"><RetailRepairReport /></WarrantyPageGuard>} />
  </Routes>
);

export default WarrantyManagement;
