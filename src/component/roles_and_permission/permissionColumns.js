export const permissionColumns = (rows) => {
  const columns = ["View", "Create", "Update", "Import", "Export"];
  if (rows.some(row => row.permission_name === "Delete")) columns.push("Delete");
  return columns;
};
