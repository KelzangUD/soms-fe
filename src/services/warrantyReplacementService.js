import Route from "../routes/Route";

export const warrantyAttachmentAccept = ".pdf,.jpg,.jpeg,.png,.doc,.docx";
export const isWarrantyAttachmentAllowed = (file) => /\.(pdf|jpe?g|png|docx?)$/i.test(file.name);
export const warrantyAttachmentTypeError = "Only PDF, JPG, JPEG, PNG, DOC, and DOCX files are allowed.";

const route = (method, path, data = null, contentType, responseType) =>
  Route(method, "/warranty-replacement" + path, localStorage.getItem("access_token"),
    data, null, contentType, responseType, { redirectOnForbidden: false });

const requestQuery = (requestNo) => "?requestNo=" + encodeURIComponent(requestNo);

export const warrantyReplacementService = {
  source: (serialNumber) => route("GET", "/source?serialNumber=" + encodeURIComponent(serialNumber)),
  create: (payload, files = []) => {
    if (!files.length) return route("POST", "/requests", payload);
    const data = new FormData();
    data.append("request", new Blob([JSON.stringify(payload)], { type: "application/json" }));
    files.forEach((file) => data.append("files", file));
    return route("POST", "/requests", data, "multipart/form-data");
  },
  getMyRequests: () => route("GET", "/requests/my"),
  getApprovalQueue: (role) => route("GET", role === "Regional Manager" ? "/tasks/rm" : "/tasks/gm"),
  getHistory: (filters) => route("GET", "/approvals/requests?" + new URLSearchParams(filters)),
  getHistoryFilters: () => route("GET", "/history/filters"),
  getHistoryReport: ({ storeId, fromDate, toDate, page, size }) => {
    const params = new URLSearchParams({ fromDate, toDate, page, size });
    if (storeId !== "" && storeId != null) params.set("storeId", storeId);
    return route("GET", "/history?" + params);
  },
  getHistoryDetails: (requestNo) => route("GET", "/history/details" + requestQuery(requestNo)),
  exportHistory: ({ storeId, fromDate, toDate }) => {
    const params = new URLSearchParams({ fromDate, toDate });
    if (storeId !== "" && storeId != null) params.set("storeId", storeId);
    return route("GET", "/history/export?" + params, null, undefined, "blob");
  },
  getById: (requestNo) => route("GET", "/requests" + requestQuery(requestNo)),
  update: (requestNo, payload) => route("PUT", "/requests" + requestQuery(requestNo), payload),
  submit: (requestNo, version) => route("POST", "/requests/submit" + requestQuery(requestNo) + "&version=" + version),
  decide: (requestNo, payload) => route("POST", "/requests/decision" + requestQuery(requestNo), payload),
  download: (path) => {
    if (!/^\/warranty-replacement\/(requests|history)\/documents\?/.test(path || "")) return null;
    return route("GET", path.slice("/warranty-replacement".length), null, "application/json", "blob");
  },
  upload: (requestNo, category, file) => {
    const data = new FormData();
    data.append("file", file);
    return route("POST", "/requests/documents" + requestQuery(requestNo) + "&category=" + encodeURIComponent(category), data, "multipart/form-data");
  },
};

export const warrantyError = (res, fallback) => {
  const data = res?.response?.data || res?.data;
  const message = res?.response?.status === 403
    ? "Access denied. Your signed-in account does not have access to this warranty operation."
    : data?.message || data?.responseText || fallback;
  return data?.errorReference ? message + " (Reference: " + data.errorReference + ")" : message;
};
