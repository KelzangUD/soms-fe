const getPrivileges = () => {
  try {
    return JSON.parse(localStorage.getItem("privileges")) || [];
  } catch {
    return [];
  }
};

export const getPricingPermissions = (privileges = getPrivileges()) => {
  if (!Array.isArray(privileges)) return [];
  const pricing = privileges.find(entry => entry?.module === "Price Setting");
  const permissions = pricing?.pagesWithPermissions?.["Pricing Details"];
  return Array.isArray(permissions) && permissions.includes("View") ? permissions : [];
};

export const canAccessPricing = (privileges) => getPricingPermissions(privileges).includes("View");

export const canViewWarrantyReport = (privileges = getPrivileges()) =>
  Array.isArray(privileges) && privileges.some(({ module, pagesWithPermissions }) =>
    (module === "Reports" && pagesWithPermissions?.["Samsung Warranty Report"]?.includes("View")) ||
    (module === "Warranty Management" && pagesWithPermissions?.["Warranty Report"]?.includes("View"))
  );

export const hasPagePermission = (pageName, permission = "View") => {
  const warrantyModule = getPrivileges().find(
    (privilege) => privilege?.module === "Warranty Management"
  );

  return warrantyModule?.pagesWithPermissions?.[pageName]?.includes(permission) || false;
};

export const getPagePermissions = (pageName) => {
  const warrantyModule = getPrivileges().find(
    (privilege) => privilege?.module === "Warranty Management"
  );

  return warrantyModule?.pagesWithPermissions?.[pageName] || [];
};

const currentRole = () => {
  try {
    return JSON.parse(localStorage.getItem("userDetails"))?.roleName;
  } catch {
    return undefined;
  }
};

export const canManageRepairFees = () =>
  currentRole() === "Administrator" && getPricingPermissions().includes("Manage Repair Fees");

export const canOpenModule = (name, privileges = getPrivileges()) => {
  if (!["Collections", "Purchase"].includes(name)) return true;
  const role = currentRole();
  if (!role || ["Marketing Officer", "Audit Officer", "General Manager"].includes(role)) return false;
  return Array.isArray(privileges) && privileges.some(entry => entry?.module === name &&
    Object.values(entry.pagesWithPermissions || {}).some(grants =>
      Array.isArray(grants) && grants.includes("View")));
};
