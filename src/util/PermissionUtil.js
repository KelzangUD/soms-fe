const getPrivileges = () => {
  try {
    return JSON.parse(localStorage.getItem("privileges")) || [];
  } catch {
    return [];
  }
};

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
