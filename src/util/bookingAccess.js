const creators = new Set([
  "Regional Manager", "Regional Accountant", "Contact Center CCE",
  "CC Executive Region", "CC Executive Extension",
]);

export const bookingAccess = (privileges, role) => {
  const grants = Array.isArray(privileges)
    ? privileges.find((entry) => entry?.module === "Booking")?.pagesWithPermissions?.["Booking Details"]
    : null;
  const canView = Array.isArray(grants) && grants.includes("View");
  return { canView, canCreate: canView && grants.includes("Create") && creators.has(role) };
};
