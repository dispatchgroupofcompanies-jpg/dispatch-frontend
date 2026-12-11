import API from "../api";
import type { ApiResponse } from "../../types/invoice";

export const getAdminLoadboard = async (
  params: Record<string, any> = {},
  signal?: AbortSignal,
) => {
  const res = await API.get("/admin/loadboard", { params, signal });
  return res.data as ApiResponse<any[]> & { total?: number };
};

// The dispatch page calculates weekly totals and global serials from all records.
export const getAllAdminLoadboard = async (signal?: AbortSignal) => {
  const limit = 1000;
  const records: Awaited<ReturnType<typeof getAdminLoadboard>>["data"] = [];
  let page = 1;
  while (true) {
    const res = await getAdminLoadboard({ page, limit }, signal);
    if (!res.success) throw new Error(res.message || "Failed to load 3P dispatch records");
    const batch = res.data || [];
    records.push(...batch);
    if (res.total !== undefined ? records.length >= res.total : batch.length < limit) {
      return [...new Map(records.map(record => [record._id, record])).values()];
    }
    if (batch.length === 0) throw new Error("Incomplete 3P dispatch records response");
    page += 1;
  }
};

export const updateAdminLoadboardStatus = async (
  recordId: string,
  statusUpdate: { invoiceStatus?: string; paymentStatus?: string }
) => {
  const res = await API.patch(`/admin/loadboard/${recordId}/status`, statusUpdate);
  return res.data as ApiResponse<any>;
};

export default { getAdminLoadboard, updateAdminLoadboardStatus };