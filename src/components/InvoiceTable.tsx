"use client";
import React from "react";
import styles from "./InvoiceTable.module.css";
import { isInvoicePaymentOverdue } from "../utils/invoicePayment";
import {
  Table,
  Pagination,
  Tag,
  Button,
  Typography,
  Spin,
  Space,
  Tooltip,
  Grid,
  message,
  Modal,
  Select,
} from "antd";
import {
  EyeOutlined,
  DownloadOutlined,
  UploadOutlined,
  FilePdfOutlined,
} from "@ant-design/icons";
import {
  downloadInvoicePDF,
  downloadPaidInvoicePDF,
} from "../services/admin/invoice";
import type { ColumnsType } from "antd/es/table";
import type { Invoice, PaymentStatus } from "../types/invoice";

const { Text } = Typography;
const { useBreakpoint } = Grid;

interface Props {
  invoices: Invoice[];
  loading: boolean;
  onView: (inv: Invoice) => void;
  isAdmin?: boolean;
  pagination?: {
    current: number;
    pageSize: number;
    total: number;
    onChange: (page: number, pageSize: number) => void;
  };
  onUpdatePaymentStatus?: (
    invoice: Invoice,
    status: PaymentStatus,
    proofFile?: File,
  ) => Promise<boolean>;
}

const safeFileNamePart = (value?: string) => {
  if (!value) return "";
  return String(value)
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[\\/:*?"<>|]+/g, "")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
};

const buildDownloadFilename = (
  invoiceNumber: string,
  payeeName?: string,
  payToName?: string,
  paidDownload: boolean = false,
) => {
  const safePayee = safeFileNamePart(payeeName);
  const safePayTo = safeFileNamePart(payToName);
  const baseName = [safePayee, safePayTo].filter(Boolean).join("_to_");
  const paidSuffix = paidDownload ? "-Paid" : "";
  if (!baseName) {
    return `Invoice-${invoiceNumber}${paidSuffix}.pdf`;
  }
  return `${baseName}-Invoice-${invoiceNumber}${paidSuffix}.pdf`;
};

const handleDownload = async (
  invoiceId: string,
  invoiceNumber: string,
  payeeName?: string,
  payToName?: string,
  paidDownload: boolean = false,
) => {
  try {
    const pdf = paidDownload
      ? await downloadPaidInvoicePDF(invoiceId)
      : await downloadInvoicePDF(invoiceId);
    const url = window.URL.createObjectURL(pdf);
    const link = document.createElement("a");
    link.href = url;
    link.download = buildDownloadFilename(
      invoiceNumber,
      payeeName,
      payToName,
      paidDownload,
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(url);
  } catch (error) {
    console.error("Error downloading invoice:", error);
    alert("Failed to download invoice. Please try again.");
  }
};

export default function InvoiceTable({
  invoices = [],
  loading,
  onView,
  isAdmin = false,
  onUpdatePaymentStatus,
  pagination,
}: Props) {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const isCompact = !screens.xl;
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!isAdmin) return;
    // Refresh locally while the page stays open; no extra API requests.
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, [isAdmin]);

  const isOverdue = (invoice: Invoice) =>
    isAdmin && isInvoicePaymentOverdue(invoice, now);
  const [downloads, setDownloads] = React.useState<Set<string>>(() => new Set());
  const activeDownloads = React.useRef(new Set<string>());

  // Dynamic calculation for Total Invoices
  const totalInvoices = pagination?.total ?? invoices.length;

  const [localPage, setCurrentPage] = React.useState(1);
  const [localPageSize, setPageSize] = React.useState(20);

  const currentPage = pagination?.current ?? localPage;
  const pageSize = pagination?.pageSize ?? localPageSize;

  // Payment proof modal state
  const [paymentModalInvoice, setPaymentModalInvoice] =
    React.useState<Invoice | null>(null);
  const [proofFile, setProofFile] = React.useState<File | null>(null);
  const [proofPreview, setProofPreview] = React.useState<string | null>(null);
  const [paymentSubmitting, setPaymentSubmitting] = React.useState(false);
  const proofInputRef = React.useRef<HTMLInputElement | null>(null);

  const clearProofSelection = () => {
    if (proofPreview) {
      window.URL.revokeObjectURL(proofPreview);
    }
    setProofFile(null);
    setProofPreview(null);
    if (proofInputRef.current) {
      proofInputRef.current.value = "";
    }
  };

  const closePaymentModal = () => {
    setPaymentModalInvoice(null);
    clearProofSelection();
  };

  const handleProofFileChosen = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      message.error(
        "Only JPG, PNG, and WebP images are allowed as payment proof.",
      );
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      message.error("Payment proof image must be smaller than 5 MB.");
      event.target.value = "";
      return;
    }

    if (proofPreview) {
      window.URL.revokeObjectURL(proofPreview);
    }
    setProofFile(file);
    setProofPreview(window.URL.createObjectURL(file));
  };

  const submitPaymentProof = async () => {
    if (!paymentModalInvoice || !proofFile || !onUpdatePaymentStatus) return;
    setPaymentSubmitting(true);
    try {
      const succeeded = await onUpdatePaymentStatus(
        paymentModalInvoice,
        "paid",
        proofFile,
      );
      if (succeeded) {
        closePaymentModal();
      }
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handlePaymentSelect = (record: Invoice, value: PaymentStatus) => {
    const current = (record.paymentStatus || "pending") as PaymentStatus;
    if (value === current || !onUpdatePaymentStatus) return;

    if (value === "paid") {
      clearProofSelection();
      setPaymentModalInvoice(record);
      return;
    }

    Modal.confirm({
      title: `Mark payment as ${value.charAt(0).toUpperCase() + value.slice(1)}?`,
      content: "Only the payment status will change. Existing payment proof and payment date will be kept.",
      okText: `Yes, mark ${value.charAt(0).toUpperCase() + value.slice(1)}`,
      cancelText: "Cancel",
      onOk: () => onUpdatePaymentStatus(record, value),
    });
  };

  const renderPaymentControl = (record: Invoice) => {
    const current = (record.paymentStatus || "pending") as PaymentStatus;

    if (!isAdmin || !onUpdatePaymentStatus) {
      return (
        <Tag
          color={current === "paid" ? "success" : "warning"}
          style={{ margin: 0 }}
        >
          {current.toUpperCase()}
        </Tag>
      );
    }

    return (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 4,
          alignItems: "flex-start",
        }}
      >
        <Select
          size="small"
          value={current}
          style={{ width: 115 }}
          onChange={(value) =>
            handlePaymentSelect(record, value as PaymentStatus)
          }
          options={[
            { value: "hold", label: "⏸️ Hold" },
            { value: "adjust", label: "🔄 Adjust" },
            { value: "pending", label: "🕐 Pending" },
            { value: "paid", label: "✅ Paid" },
          ]}
        />
        {record.paymentProofUrl && (
          <a
            href={record.paymentProofUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: 11, color: "#2563eb" }}
          >
            View proof
          </a>
        )}
      </div>
    );
  };

  const getDisplayName = (record: Invoice) => {
    const payeeName =
      (typeof record.payee === "object" && record.payee?.companyName) ||
      record.payeeName ||
      (typeof record.payee === "string" ? record.payee : undefined);
    const payToName =
      (typeof record.customer === "object" && (record.customer?.companyName || record.customer?.customerName)) ||
      (typeof record.customer === "string" ? record.customer : undefined) ||
      (typeof record.companyName === "string" ? record.companyName : undefined);

    return { payeeName, payToName };
  };

  const download = async (record: Invoice, paid: boolean) => {
    if (paid && (!record.paymentProofUrl || record.paymentStatus?.toLowerCase() !== "paid")) {
      return;
    }
    const key = `${record._id}:${paid ? "paid" : "invoice"}`;
    if (activeDownloads.current.has(key)) return;
    activeDownloads.current.add(key);
    setDownloads(new Set(activeDownloads.current));
    try {
      const { payeeName, payToName } = getDisplayName(record);
      await handleDownload(
        record._id,
        record.invoiceNumber,
        payeeName,
        payToName,
        paid,
      );
    } finally {
      activeDownloads.current.delete(key);
      setDownloads(new Set(activeDownloads.current));
    }
  };

  const downloadInvoice = (record: Invoice) => download(record, false);
  const downloadPaidInvoice = (record: Invoice) => download(record, true);

  const columns: ColumnsType<Invoice> = [
    {
      title: "S No",
      key: "sNo",
      width: 60,
      render: (_, record, index) => {
        // REVERSE SERIAL NUMBER FORMULA:
        // Page 1, Row 1 = Total Count (e.g., 100)
        // Page 1, Row 2 = Total Count - 1 (e.g., 99)
        const serialNumber =
          isAdmin
            ? record.allInvoicesSerialNumber ?? "—"
            : totalInvoices - ((currentPage - 1) * pageSize + index);

        return (
          <Text
            style={{
              color: "#0f172a",
              fontSize: isMobile ? 11 : 13,
              fontWeight: 500,
            }}
          >
            {serialNumber}
          </Text>
        );
      },
    },
    {
      title: "Created",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 76,
      render: (value: string) => {
        const date = new Date(value);
        return Number.isFinite(date.getTime())
          ? <Tooltip title={date.toLocaleString()}>{date.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</Tooltip>
          : "—";
      },
    },
    {
      title: "Payee",
      key: "payee",
      render: (_, record) => {
        const companyName =
          (typeof record.payee === "object" && record.payee?.companyName) ||
          record.payeeName ||
          (typeof record.payee === "string" ? record.payee : "-");

        return (
          <Tooltip title={companyName !== "-" ? companyName : undefined}>
            <Text
              style={{
                color: "#0f172a",
                fontSize: isMobile ? 11 : 13,
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                display: "inline-block",
                maxWidth: "100%",
              }}
            >
              {companyName}
            </Text>
          </Tooltip>
        );
      },
    },
    {
      title: "Pay To",
      key: "payTo",
      render: (_, record) => {
        const payToName =
          (typeof record.customer === "object" &&
            (record.customer?.companyName || record.customer?.name)) ||
          (typeof record.customer === "string" ? record.customer : null) ||
          (typeof record.companyName === "string" ? record.companyName : "-");

        return (
          <Tooltip title={payToName !== "-" ? payToName : undefined}>
            <Text
              style={{
                color: "#0f172a",
                fontSize: isMobile ? 11 : 13,
                whiteSpace: "normal",
                overflowWrap: "anywhere",
                display: "inline-block",
                maxWidth: "100%",
              }}
            >
              {payToName}
            </Text>
          </Tooltip>
        );
      },
    },
    {
      title: "Amount",
      dataIndex: "grandTotal",
      key: "grandTotal",
      width: 120,
      render: (amount) => (
        <Text
          strong
          style={{
            color: "#0f172a",
            fontSize: isMobile ? 11 : 13,
            whiteSpace: "nowrap",
          }}
        >
          $
          {amount?.toLocaleString(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })}
        </Text>
      ),
    },
    {
      title: "Status",
      dataIndex: "invoiceStatus",
      key: "invoiceStatus",
      width: 110,
      responsive: ["md"],
      render: (status) => {
        const colorMap: Record<string, string> = {
          draft: "default",
          pending: "warning",
          approved: "success",
          paid: "processing",
          rejected: "error",
        };
        return (
          <Tag
            color={colorMap[status] || "default"}
            style={{ fontSize: isMobile ? 10 : 12 }}
          >
            {status?.toUpperCase()}
          </Tag>
        );
      },
    },
    ...(isAdmin
      ? [
          {
            title: "Payment",
            key: "paymentStatus",
            width: 130,
            responsive: ["md" as const],
            render: (_: unknown, record: Invoice) =>
              renderPaymentControl(record),
          },
        ]
      : []),
    {
      title: "Actions",
      key: "action",
      width: 120,
      align: "center" as const,
      render: (_, record) => (
        <Space size="small">
          <Tooltip title="Download PDF" placement="top">
            <Button
              type="primary"
              size={isMobile ? "small" : "middle"}
              icon={<DownloadOutlined />}
              loading={downloads.has(`${record._id}:invoice`)}
              onClick={() => downloadInvoice(record)}
              style={{
                borderRadius: "6px",
                backgroundColor: "#102a63",
                borderColor: "#102a63",
              }}
            />
          </Tooltip>
          {record.paymentStatus?.toLowerCase() === "paid" && record.paymentProofUrl && (
            <Tooltip title="Download Paid Invoice" placement="top">
              <Button
                type="default"
                size={isMobile ? "small" : "middle"}
                icon={<FilePdfOutlined />}
                loading={downloads.has(`${record._id}:paid`)}
                onClick={() => downloadPaidInvoice(record)}
                style={{
                  borderRadius: "6px",
                  backgroundColor: "#047857",
                  borderColor: "#047857",
                  color: "#ffffff",
                }}
              />
            </Tooltip>
          )}
          <Tooltip title="View Invoice" placement="top">
            <Button
              type="primary"
              size={isMobile ? "small" : "middle"}
              icon={<EyeOutlined />}
              onClick={() => onView(record)}
              style={{
                borderRadius: "6px",
              }}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <Spin spinning={loading}>
      <div
        style={{
          background: "#fff",
          borderRadius: isMobile ? 8 : 12,
          padding: isAdmin ? 0 : isMobile ? "4px" : "16px",
        }}
      >
        {isCompact ? (
          <div className={styles.cards}>
            {invoices.map((record, index) => {
              const vrids =
                record.trips?.map((trip) => trip.vrid).filter(Boolean) || [];
              const status = record.invoiceStatus || "draft";
              const statusColors: Record<string, string> = {
                draft: "default",
                pending: "warning",
                approved: "success",
                paid: "processing",
                rejected: "error",
              };
              return (
                <div
                  key={record._id}
                  className={`${styles.card} ${isOverdue(record) ? styles.overdueCard : ""}`}
                  title={isOverdue(record) ? "Payment pending for 15 days or more" : undefined}
                  style={{
                    display: "grid",
                    gap: 12,
                    padding: 14,
                    border: "1px solid #e2e8f0",
                    borderRadius: 12,
                    background: "#fff",
                    boxShadow: "0 2px 6px rgba(15,23,42,.05)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingBottom: 10,
                      borderBottom: "1px solid #e2e8f0",
                    }}
                  >
                    <span
                      style={{
                        color: "#1e40af",
                        fontWeight: 700,
                        overflowWrap: "anywhere",
                        whiteSpace: "normal",
                      }}
                    >
                      {vrids.join(", ") || "No VRID"}
                    </span>
                  </div>
                  <dl className={styles.parties}>
                    <div><dt>{isAdmin ? "S No" : "S No / Invoice"}</dt><dd>{isAdmin ? record.allInvoicesSerialNumber ?? "—" : `${totalInvoices - (pagination ? (currentPage - 1) * pageSize : 0) - index} / ${record.invoiceNumber || "?"}`}</dd></div>
                    <div><dt>Created</dt><dd>{Number.isFinite(Date.parse(record.createdAt)) ? new Date(record.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "—"}</dd></div>
                    <div><dt>Payee</dt><dd>{record.payee?.companyName || record.payeeName || (typeof record.payee === "string" ? record.payee : "?")}</dd></div>
                    <div><dt>Pay To</dt><dd>{record.customer?.companyName || record.customer?.name || (typeof record.customer === "string" ? record.customer : null) || (typeof record.companyName === "string" ? record.companyName : "?")}</dd></div>
                  </dl>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
                      gap: 12,
                    }}
                  >
                    <div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#64748b",
                          marginBottom: 3,
                        }}
                      >
                        Amount
                      </div>
                      <div style={{ fontWeight: 700, color: "#0f172a" }}>
                        $
                        {Number(record.grandTotal || 0).toLocaleString(
                          undefined,
                          {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          },
                        )}
                      </div>
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#64748b",
                          marginBottom: 3,
                        }}
                      >
                        Status
                      </div>
                      <Tag
                        color={statusColors[status] || "default"}
                        style={{ margin: 0 }}
                      >
                        {status.toUpperCase()}
                      </Tag>
                    </div>
                  </div>
                  {isAdmin && (
                    <div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "#64748b",
                          marginBottom: 3,
                        }}
                      >
                        Payment
                      </div>
                      {renderPaymentControl(record)}
                    </div>
                  )}
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      justifyContent: "flex-end",
                    }}
                  >
                    <Button
                      size="small"
                      icon={<DownloadOutlined />}
                      aria-label="Download invoice"
                      loading={downloads.has(`${record._id}:invoice`)}
                      onClick={() => downloadInvoice(record)}
                    />
                    {record.paymentStatus?.toLowerCase() === "paid" && record.paymentProofUrl && (
                      <Button
                        size="small"
                        icon={<FilePdfOutlined />}
                        loading={downloads.has(`${record._id}:paid`)}
                        onClick={() => downloadPaidInvoice(record)}
                      />
                    )}
                    <Button
                      size="small"
                      type="primary"
                      icon={<EyeOutlined />}
                      aria-label="View invoice details"
                      onClick={() => onView(record)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Table
            columns={columns}
            className={isAdmin ? styles.adminTable : undefined}
            tableLayout={isAdmin ? "fixed" : undefined}
            scroll={isAdmin ? undefined : { x: "max-content" }}
            dataSource={invoices}
            rowKey={(r) => r._id}
            rowClassName={(record) => isOverdue(record) ? styles.overdueRow : ""}
            onRow={(record) => ({
              title: isOverdue(record) ? "Payment pending for 15 days or more" : undefined,
            })}
            pagination={{
              total: pagination?.total,
              current: currentPage,
              pageSize: pageSize,
              pageSizeOptions: ["10", "20", "50", "100"], // 2. Dropdown options
              size: "small",
              showSizeChanger: !isMobile,
              showTotal: (total) =>
                isMobile ? `${total} items` : `Total ${total} items`,
              onChange: (page, size) => {
                if (pagination) pagination.onChange(page, size);
                else {
                  setCurrentPage(page);
                  setPageSize(size);
                }
              },
            }}
            size="small"
            style={{
              fontSize: isMobile ? 12 : 13,
            }}
          />
        )}
        {isCompact && pagination && (
          <Pagination
            current={currentPage}
            pageSize={pageSize}
            total={totalInvoices}
            onChange={pagination.onChange}
            showSizeChanger={false}
            simple
            style={{ marginTop: 12 }}
          />
        )}
      </div>

      <Modal
        title="Upload Payment Proof"
        open={!!paymentModalInvoice}
        onCancel={closePaymentModal}
        onOk={submitPaymentProof}
        okText="Mark as Paid"
        cancelText="Cancel"
        confirmLoading={paymentSubmitting}
        okButtonProps={{ disabled: !proofFile }}
        destroyOnHidden
      >
        <div style={{ display: "grid", gap: 12, paddingTop: 8 }}>
          <Text style={{ fontSize: 13 }}>
            Upload a payment proof image to mark invoice{" "}
            <Tag color="success" style={{ margin: 0 }}>
              PAID
            </Tag>
          </Text>

          <input
            ref={proofInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            style={{ display: "none" }}
            onChange={handleProofFileChosen}
          />

          <Button
            icon={<UploadOutlined />}
            onClick={() => proofInputRef.current?.click()}
            style={{ width: "fit-content" }}
          >
            {proofFile ? "Change Image" : "Choose Image"}
          </Button>

          {proofFile && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              {proofFile.name} ({(proofFile.size / 1024).toFixed(0)} KB)
            </Text>
          )}

          {proofPreview && (
            <img
              src={proofPreview}
              alt="Payment proof preview"
              style={{
                maxWidth: "100%",
                maxHeight: 240,
                objectFit: "contain",
                borderRadius: 8,
                border: "1px solid #e2e8f0",
                background: "#f8fafc",
              }}
            />
          )}

          {!proofFile && (
            <Text type="secondary" style={{ fontSize: 12 }}>
              Accepted formats: JPG, PNG, WebP. Max size: 5 MB.
            </Text>
          )}
        </div>
      </Modal>
    </Spin>
  );
}
