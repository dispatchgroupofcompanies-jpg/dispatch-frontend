"use client";

import { useId, useMemo, useRef, useState } from "react";
import { Button, Checkbox, Input, Popover } from "antd";
import type { InputRef } from "antd";
import { BankOutlined, DownOutlined, SearchOutlined } from "@ant-design/icons";
import styles from "./InvoiceFilters.module.css";

interface Props {
  options: { value: string; label: string }[];
  value: string[];
  onChange: (companies: string[]) => void;
}

export default function CompanyFilter({ options, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const popupId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<InputRef>(null);
  const selected = useMemo(() => new Set(value), [value]);
  const companies = useMemo(() => {
    // Retain selected entries even if they are absent from refreshed options.
    const names = new Set([...options.map((option) => option.value), ...value]);
    const search = query.trim().toLocaleLowerCase();
    return [...names]
      .filter((name) => name.toLocaleLowerCase().includes(search))
      .sort((a, b) => Number(selected.has(b)) - Number(selected.has(a)) || a.localeCompare(b));
  }, [options, value, query, selected]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => { setOpen(next); if (next) setQuery(""); }}
      afterOpenChange={(next) => { if (next) searchRef.current?.focus(); }}
      trigger="click"
      placement="bottomRight"
      zIndex={1550}
      arrow={false}
      styles={{ container: { padding: 0, borderRadius: 16 } }}
      content={
        <div
          id={popupId}
          role="dialog"
          aria-label="Filter by companies"
          className={styles.popup}
          onKeyDown={(event) => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}
        >
          <div className={styles.popupHeader}>
            <div>
              <h3>Companies</h3>
              <p>Select one or more. Selected names appear first.</p>
            </div>
          </div>
          <div className={styles.popupSearch}>
            <Input
              ref={searchRef}
              aria-label="Search companies"
              placeholder="Find a company…"
              prefix={<SearchOutlined />}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              allowClear
            />
          </div>
          <div className={styles.companyList}>
            {companies.map((name) => (
              <Checkbox
                key={name}
                checked={selected.has(name)}
                className={`${styles.companyOption} ${selected.has(name) ? styles.companySelected : ""}`}
                onChange={(event) => onChange(event.target.checked ? [...value, name] : value.filter((item) => item !== name))}
              >
                {name}
              </Checkbox>
            ))}
            {companies.length === 0 && (
              <p className={styles.empty}>{query.trim() ? "No companies match your search." : "No companies available."}</p>
            )}
          </div>
          <div className={styles.popupFooter}>
            <span aria-live="polite">{value.length ? `${value.length} selected` : "All companies"}</span>
            <Button type="text" disabled={!value.length} onClick={() => onChange([])}>Clear selection</Button>
            <Button type="primary" onClick={close}>Done</Button>
          </div>
        </div>
      }
    >
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.companyTrigger} ${value.length ? styles.companyTriggerActive : ""}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popupId : undefined}
        aria-label={value.length ? `Companies: ${value.length} selected. View or change selection` : "Filter by companies"}
      >
        <BankOutlined className={styles.companyIcon} />
        <span className={styles.triggerText}>
          {value.length === 0 ? "All companies" : value.length === 1 ? value[0] : `${value.length} companies selected`}
        </span>
        <DownOutlined className={styles.chevron} />
      </button>
    </Popover>
  );
}
