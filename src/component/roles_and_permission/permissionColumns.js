export const permissionColumns = (rows) => {
  const columns = ["View", "Create", "Update", "Import", "Export"];
  if (rows.some(row => row.permission_name === "Delete")) columns.push("Delete");
  if (rows.some(row => row.permission_name === "Manage Repair Fees")) columns.push("Manage Repair Fees");
  return columns;
};
