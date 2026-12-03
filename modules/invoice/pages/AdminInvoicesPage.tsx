"use client";

import AdminPageHeader from "@/src/components/admin/AdminPageHeader";
import design from "@/src/components/admin/AdminPages.module.css";
import CompanyFilter from "../CompanyFilter";
import filterStyles from "../InvoiceFilters.module.css";

import React, { useEffect, useState, useRef, useCallback, useMemo } from "react";
import { Alert, Button, Card, Grid, message, Select, Input } from "antd";
import dayjs from "dayjs";
import { generateRelayWeeklyRanges } from "@/utils/dateRanges";
import { SearchOutlined } from "@ant-design/icons";
import InvoiceTable from "@/src/components/InvoiceTable";
import InvoiceModal from "@/src/components/InvoiceModal";
import {
  searchInvoices,
  updateInvoiceStatus,
  updatePaymentStatus,
} from "@/src/services/admin/invoice";

import type { Invoice, PaymentStatus } from "@/src/types/invoice";

const { useBreakpoint } = Grid;

export default function AdminInvoicesPage() {
  const screens = useBreakpoint();
  const isMobile = !screens.md;

  const [loading, setLoading] = useState(true);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [selected, setSelected] = useState<Invoice | null>(null);
  const [approveLoading, setApproveLoading] = useState(false);
  const [rejectLoading, setRejectLoading] = useState(false);
  const [selectedPayees, setSelectedPayees] = useState<string[]>([]);

  // Payment status filter
  const [selectedPaymentStatus, setSelectedPaymentStatus] = useState("all");
  const [selectedWeek, setSelectedWeek] = useState("all");
  const weekOptions = useMemo(() => [
    { label: "All weeks", value: "all" },
    ...generateRelayWeeklyRanges().filter(week => week.value !== "all").reverse().map(week => ({
      value: week.value,
      label: `${week.startDate!.format("DD MMM YYYY")} – ${week.endDate!.format("DD MMM YYYY")}`,
    })),
  ], []);
  const weekStart = selectedWeek === "all" ? null : dayjs(selectedWeek.split("_")[0]).startOf("day");

  // Search Query State
  const [searchQuery, setSearchQuery] = useState("");

  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalInvoices, setTotalInvoices] = useState(0);
  const [payeeOptions, setPayeeOptions] = useState<{ value: string; label: string }[]>([]);
  const [paymentCounts, setPaymentCounts] = useState({ paid: 0, pending: 0, hold: 0, adjust: 0 });
  const requestRef = useRef<AbortController | null>(null);

  const fetch = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setLoadError(null);
    try {
      const start = selectedWeek === "all" ? null : dayjs(selectedWeek.split("_")[0]).startOf("day");
      const res = await searchInvoices({
        q: searchQuery,
        companies: JSON.stringify(selectedPayees),
        paymentStatus: selectedPaymentStatus,
        page,
        limit: pageSize,
        createdFrom: start?.toISOString(),
        createdBefore: start?.add(7, "day").toISOString(),
      }, controller.signal);
      if (controller.signal.aborted) return;
      if (!res.success) throw new Error("Invoice search failed");
      const lastPage = Math.max(1, Math.ceil(res.totalInvoices / pageSize));
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setInvoices(res.data);
      setTotalInvoices(res.totalInvoices);
      setPayeeOptions(res.companies);
      setPaymentCounts({
        paid: res.paymentCounts.paid ?? 0,
        pending: res.paymentCounts.pending ?? 0,
        hold: res.paymentCounts.hold ?? 0,
        adjust: res.paymentCounts.adjust ?? 0,
      });
    } catch (error) {
      if (!controller.signal.aborted) {
        setInvoices([]);
        setTotalInvoices(0);
        setPaymentCounts({ paid: 0, pending: 0, hold: 0, adjust: 0 });
        const failure = error as { response?: { status?: number; data?: { message?: string } } };
        const status = failure.response?.status;
        const detail = failure.response?.data?.message;
        if (status === 404 || (status === 400 && detail === "Invalid id.")) {
          setLoadError("Invoice search is unavailable on the connected backend. Deploy the updated backend and retry.");
        } else if (status === 401) {
          setLoadError("Your session has expired. Please sign in again.");
        } else if (status === 403) {
          setLoadError("Your account does not have access to these invoices.");
        } else {
          setLoadError(detail || "Unable to connect to invoice search. Please retry.");
        }
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [searchQuery, selectedPayees, selectedPaymentStatus, page, pageSize, selectedWeek, setPage]);

  useEffect(() => {
    const timer = setTimeout(() => { void fetch(); }, 300);
    return () => {
      clearTimeout(timer);
      requestRef.current?.abort();
    };
  }, [fetch]);

  const handleUpdate = async (id: string, status: "approved" | "rejected") => {
    if (status === "approved") setApproveLoading(true);
    else setRejectLoading(true);
    try {
      const response = await updateInvoiceStatus(id, status);

      const apiResponse = response as { message?: string };
      if (apiResponse.message) {
        if (apiResponse.message.includes("email notification failed")) {
          message.warning(apiResponse.message);
        } else {
          message.success(apiResponse.message);
        }
      } else {
        message.success(`Invoice ${status} successfully!`);
      }

      setSelected(null);
      await fetch();
    } catch (error) {
      console.error("🔔 PAGE - Error:", error);
      const err = error as { response?: { data?: { message?: string } } };
      message.error(
        err?.response?.data?.message || `Failed to ${status} invoice`,
      );
    } finally {
      setApproveLoading(false);
      setRejectLoading(false);
    }
  };

  const handlePaymentStatusUpdate = async (
    invoice: Invoice,
    status: PaymentStatus,
    proofFile?: File,
  ): Promise<boolean> => {
    try {
      const res = await updatePaymentStatus(invoice._id, status, proofFile);
      message.success(res.message || `Payment status updated to ${status}`);
      await fetch();
      return true;
    } catch (error) {
      const err = error as { response?: { data?: { message?: string } } };
      message.error(
        err?.response?.data?.message || "Failed to update payment status",
      );
      return false;
    }
  };




  return (
    <div className={design.page}>
      <AdminPageHeader title="Invoice approval" description="Review invoices, manage approvals and track payment status." section="APPROVALS" />

      {/* Content Container */}
      <div className={design.content}>
        {/* Controls Card (Search Bar + Dropdowns) */}
        <Card
          className={design.filters}
          size="small"
          style={{
            marginBottom: 12,
            borderRadius: isMobile ? 10 : 12,
            border: "1px solid #dbeafe",
            background: "#f8fbff",
          }}
        >
          <div className={filterStyles.toolbar}>
            <div className={`${filterStyles.field} ${filterStyles.searchField}`}>
              <label htmlFor="invoice-search" className={filterStyles.label}>Search invoices</label>
              <Input
                id="invoice-search"
                placeholder="Load ID, VRID, driver or company"
                prefix={<SearchOutlined style={{ color: "#94a3b8" }} />}
                value={searchQuery}
                onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
                maxLength={200}
                allowClear
              />
            </div>
            <div className={filterStyles.field}>
              <label htmlFor="invoice-payment-status" className={filterStyles.label}>Payment status</label>
              <Select
                id="invoice-payment-status"
                value={selectedPaymentStatus}
                onChange={(value) => { setSelectedPaymentStatus(value); setPage(1); }}
                options={[
                  { value: "all", label: `All payments (${paymentCounts.paid + paymentCounts.pending + paymentCounts.hold + paymentCounts.adjust})` },
                  { value: "pending", label: `🕐 Pending (${paymentCounts.pending})` },
                  { value: "paid", label: `✅ Paid (${paymentCounts.paid})` },
                  { value: "hold", label: `⏸️ Hold (${paymentCounts.hold})` },
                  { value: "adjust", label: `🔄 Adjust (${paymentCounts.adjust})` },
                ]}
              />
            </div>
            <div className={filterStyles.field}>
              <label htmlFor="invoice-created-week" className={filterStyles.label}>Weekly invoices (Sun–Sat)</label>
              <Select
                id="invoice-created-week"
                value={selectedWeek}
                options={weekOptions}
                showSearch
                optionFilterProp="label"
                onChange={(value) => { setSelectedWeek(value); setPage(1); }}
              />
            </div>
            <div className={filterStyles.field}>
              <span className={filterStyles.label}>Companies</span>
              <CompanyFilter
                value={selectedPayees}
                onChange={(values) => { setSelectedPayees(values); setPage(1); }}
                options={payeeOptions}
              />
            </div>
          </div>
          {weekStart && (
            <div className={filterStyles.weekSummary}>
              Created {weekStart.format("DD MMM YYYY")} – {weekStart.add(6, "day").format("DD MMM YYYY")} · Local time · {totalInvoices} matching invoices
              <Button type="link" size="small" onClick={() => { setSelectedWeek("all"); setPage(1); }}>Clear week</Button>
            </div>
          )}
        </Card>

        {loadError && (
          <Alert
            type="error"
            title={loadError}
            action={<Button onClick={() => { void fetch(); }}>Retry</Button>}
            style={{ marginBottom: 12 }}
          />
        )}

        {/* Invoice Table Container */}
        <Card
          style={{
            borderRadius: isMobile ? 10 : 12,
            border: "1px solid #e2e8f0",
            boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
            overflow: "visible",
          }}
          bodyStyle={{ padding: isMobile ? "8px" : "12px" }}
        >
          <InvoiceTable
            invoices={invoices}
            pagination={{
              current: page,
              pageSize,
              total: totalInvoices,
              onChange: (nextPage, nextSize) => {
                setPage(nextSize === pageSize ? nextPage : 1);
                setPageSize(nextSize);
              },
            }}
            loading={loading}
            onView={(inv) => setSelected(inv)}
            isAdmin={true}
            onUpdatePaymentStatus={handlePaymentStatusUpdate}
          />
        </Card>

        <InvoiceModal
          invoice={selected}
          open={!!selected}
          onClose={() => setSelected(null)}
          onUpdateStatus={handleUpdate}
          approveLoading={approveLoading}
          rejectLoading={rejectLoading}
          allInvoices={invoices}
          serialNumberOverride={selected?.payeeSerialNumber}
          isAdmin={true}
        />
      </div>
    </div>
  );
}
