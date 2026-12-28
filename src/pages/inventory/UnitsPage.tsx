import { ConversionCheck } from "./ConversionCheck";
import PageFilter, { PageFilterField } from "../../components/common/PageFilter";
import ManagementBreadcrumb from "../../components/common/ManagementBreadcrumb";
import { useMemo, useState, type FormEvent } from "react";
import Badge from "../../components/common/Badge";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import RowActions from "../../components/common/RowActions";
import StatCard from "../../components/common/StatCard";
import KpiIcon from "../shared/KpiIcon";
import { getBackendStaff } from "../../utils/backend-auth";
import { useToast } from "../../components/common/useToast";
import { useStockSave } from "./useStockSave";
import type { IngredientDimension } from "../shared/business-demo";
import {
  createConversion,
  updateConversion,
  type Conversion,
  listConversions,
  stockError,
} from "./stock-api";
import { inventoryDimensions, listInventoryUnits } from "./inventory-api";
import { InventoryError, useInventoryQuery } from "./inventory-ui";

const DIMENSIONS: Record<IngredientDimension, { label: string; baseUnit: string; alternatives: string[] }> = {
  mass: { label: "Khối lượng", baseUnit: "g", alternatives: ["g", "mg"] },
  volume: { label: "Thể tích", baseUnit: "ml", alternatives: ["ml"] },
  count: { label: "Đếm", baseUnit: "cái", alternatives: ["cái", "miếng", "chai", "ly", "phần"] },
};

export default function UnitsPage() {
  const admin = getBackendStaff()?.role === "ADMIN";
  const [checking, setChecking] = useState<Conversion>();
  const toast = useToast();
  const save = useStockSave();
  const conversions = useInventoryQuery(listConversions, stockError);
  const units = useInventoryQuery(listInventoryUnits);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Conversion | null>(null);
  const blank = {
    isActive: true,
    unit: "",
    dimension: "mass" as IngredientDimension,
    baseUnit: "",
    factor: "1",
    example: "",
  };
  const [form, setForm] = useState(blank);
  const bases = units.data?.filter((u) => inventoryDimensions[u.dimension] === form.dimension) ?? [];
  const baseId = form.baseUnit || bases[0]?.id || "";
  const allUnits = useMemo(() => {
    if (!units.data?.length) return [];
    const bases = units.data.map((unit) => ({
      id: unit.id,
      unit: unit.code,
      baseUnit: unit.code,
      dimension: inventoryDimensions[unit.dimension],
      factor: 1,
      example: unit.name,
      active: true,
      conversion: null,
    }));
    return [
      ...bases,
      ...(conversions.data ?? []).map((c) => ({
        id: c.id,
        unit: c.name,
        dimension: inventoryDimensions[c.dimension],
        baseUnit: c.baseUnit,
        factor: Number(c.factor),
        example: c.example,
        active: c.isActive,
        conversion: c,
      })),
    ];
  }, [units.data, conversions.data]);
  const query = search.trim().toLocaleLowerCase("vi-VN");
  const rows = allUnits.filter((item) =>
    `${item.unit} ${item.baseUnit} ${item.example}`.toLocaleLowerCase("vi-VN").includes(query),
  );
  const activeCount = allUnits.filter((item) => item.active && item.factor > 0).length;
  const invalidCount = allUnits.length - activeCount;

  function close() {
    setEditing(null);
    setModalOpen(false);
    setForm(blank);
  }
  function saveUnit(event: FormEvent) {
    event.preventDefault();
    if (!admin || !baseId || !form.unit.trim()) return;
    if (!editing?.inventoryItemId && form.dimension === "count" && Number(form.factor) !== 1) {
      toast.error("Đơn vị đếm dùng chung phải có hệ số 1.");
      return;
    }
    const common = { factor: form.factor, example: form.example.trim() };
    void save.run(
      () => editing
        ? updateConversion(editing.id, { ...common, isActive: form.isActive, lockVersion: editing.lockVersion })
        : createConversion({ ...common, name: form.unit.trim(), baseUnitId: baseId, inventoryItemId: null }),
      () => {
        conversions.reload();
        close();
      },
    );
  }

  return (
    <div>
      <div className="page-header">
        <div>
          <ManagementBreadcrumb groupTo="/inventory/products" />
          <h1 className="page-title">Đơn vị tính &amp; quy đổi</h1>
          <p className="page-subtitle">
            Khai báo quy đổi theo đúng đại lượng; không quy đổi khối lượng sang thể tích hoặc đơn vị đếm.
          </p>
        </div>
        <span className="text-xs text-[var(--muted)]">Đơn vị cơ sở theo nguyên liệu</span>
      </div>
      <section className="mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard
            label="Đơn vị đã khai báo"
            value={units.data?.length ?? "—"}
            subLabel="Đơn vị gốc trên máy chủ"
            tone="info"
            icon={<KpiIcon kind="ruler" />}
          />
          <StatCard
            label="Quy đổi hợp lệ"
            value={units.data && conversions.data ? String(activeCount) : "—"}
            subLabel="Gồm đơn vị chuẩn"
            tone="primary"
            icon={<KpiIcon kind="balance" />}
          />
          <StatCard
            label="Quy đổi đã lưu"
            value={units.data && conversions.data ? conversions.data.length : "—"}
            subLabel="Trên hệ thống"
            tone="success"
            icon={<KpiIcon kind="document-check" />}
          />
          <StatCard
            label="Cần kiểm tra"
            value={units.data && conversions.data ? String(invalidCount) : "—"}
            subLabel="Quy đổi ngừng dùng"
            tone="warning"
            icon={<KpiIcon kind="warning" />}
          />
        </div>
      </section>

      <section className="card mb-6 border-l-4 border-[var(--info)]">
        <h2 className="text-sm font-bold mb-1">Quy tắc quy đổi</h2>
        <p className="text-sm text-[var(--muted)]">
          Đơn vị cơ sở lấy từ máy chủ. Hệ số quy đổi phải dương.
        </p>
      </section>
      <InventoryError
        message={units.error || conversions.error}
        retry={() => {
          units.reload();
          conversions.reload();
        }}
      />
      {units.loading && (
        <p role="status" className="text-sm">
          Đang tải đơn vị cơ sở…
        </p>
      )}
      <PageFilter label="Bộ lọc đơn vị">
          <PageFilterField label="Tìm đơn vị" htmlFor="unit-search">
              <input id="unit-search" className="form-input" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tên hoặc đơn vị cơ sở..." />
          </PageFilterField>
</PageFilter>
      <section className="card p-0 overflow-hidden">
        <div className="p-4 md:p-5 border-b border-[var(--border)] flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="font-bold">Bảng đơn vị và hệ số</h2>
            <p className="text-sm text-[var(--muted)] mt-1">Chọn loại đại lượng trước khi khai báo đơn vị.</p>
          </div>
          <button
            className="btn btn-primary"
            disabled={!admin || !units.data?.length || !conversions.data}
            onClick={() => setModalOpen(true)}
          >
            + Thêm đơn vị
          </button>
        </div>
        <DataTable>
          <table className="w-full text-sm text-left">
            <thead className="bg-[var(--background)] text-[var(--muted)]">
              <tr>
                {["Đơn vị & Đại lượng", "Đơn vị cơ sở", "Hệ số", "Ví dụ", "Trạng thái", "Thao tác"].map((label) => (
                  <th key={label} className={`px-4 py-3 font-semibold ${label === "Thao tác" ? "text-center w-20" : ""}`}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {units.data && !rows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[var(--muted)]">
                    Không có đơn vị phù hợp.
                  </td>
                </tr>
              )}
              {rows.map((item) => (
                <tr key={item.id} className="border-t border-[var(--border)]">
                  <td className="px-4 py-3">
                    <div className="font-semibold">{item.unit}</div>
                    <div className="text-xs text-[var(--muted)]">{DIMENSIONS[item.dimension].label}</div>
                  </td>
                  <td className="px-4 py-3">{item.baseUnit}</td>
                  <td className="px-4 py-3 tabular-nums">
                    {item.factor > 0
                      ? item.factor.toLocaleString("vi-VN", { maximumFractionDigits: 6 })
                      : "Chưa xác minh"}
                  </td>
                  <td className="px-4 py-3">{item.example}</td>
                  <td className="px-4 py-3">
                    <Badge variant={item.active && item.factor > 0 ? "success" : "warning"}>
                      {item.active && item.factor > 0 ? "Đang dùng" : "Ngừng dùng"}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-center">
                    {item.conversion ? (
                      <RowActions
                        label={`Thao tác ${item.unit}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent hover:border-[var(--border)] hover:bg-[var(--background)] text-[var(--muted)] font-bold"
                      >
                        {item.active && (
                          <button
                            type="button"
                            className="w-full rounded-lg px-2.5 py-2 text-left hover:bg-[var(--background)]"
                            onClick={() => setChecking(item.conversion ?? undefined)}
                          >
                            Quy đổi thử
                          </button>
                        )}
                        {admin && (
                          <button
                            type="button"
                            className="w-full rounded-lg px-2.5 py-2 text-left font-medium text-[var(--primary)] hover:bg-[var(--background)]"
                            onClick={() => {
                              const conversion = item.conversion;
                              if (!conversion) return;
                              setEditing(conversion);
                              setForm({ unit: conversion.name, dimension: item.dimension, baseUnit: conversion.baseUnitId,
                                factor: conversion.factor, example: conversion.example, isActive: conversion.isActive });
                              setModalOpen(true);
                            }}
                          >
                            Sửa quy đổi
                          </button>
                        )}
                      </RowActions>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </DataTable>
      </section>
      {checking && <ConversionCheck conversion={checking} close={() => setChecking(undefined)} />}

      <Modal isOpen={modalOpen} title={editing ? "Sửa đơn vị quy đổi" : "Thêm đơn vị quy đổi"} onClose={() => { if (!save.busy) close(); }}>
        <form className="space-y-4" onSubmit={saveUnit}>
          <fieldset disabled={!admin || save.busy} className="space-y-3">
            <label className="form-label">
              Tên đơn vị *
              <input
                id="unit-name" disabled={!!editing}
                className="form-input"
                required
                maxLength={80}
                value={form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value })}
              />
            </label>
            <label className="form-label">
              Loại đại lượng *
              <select
                id="unit-dimension" disabled={!!editing}
                className="form-input form-select"
                value={form.dimension}
                onChange={(e) =>
                  setForm({
                    ...form,
                    dimension: e.target.value as IngredientDimension,
                    baseUnit: "",
                  })
                }
              >
                {Object.entries(DIMENSIONS).map(([key, d]) => (
                  <option key={key} value={key}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-label">
              Quy đổi về đơn vị cơ sở
              <select
                id="unit-base" disabled={!!editing}
                className="form-input form-select"
                required
                value={baseId}
                onChange={(e) => setForm({ ...form, baseUnit: e.target.value })}
              >
                {bases.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.code}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-label">
              Hệ số *
              <input
                id="unit-factor"
                type="number"
                step="0.000001"
                min="0.000001"
                className="form-input"
                required
                value={form.factor}
                onChange={(e) => setForm({ ...form, factor: e.target.value })}
              />
            </label>
            <label className="form-label">
              Ví dụ
              <input
                id="unit-example"
                className="form-input"
                maxLength={2000}
                value={form.example}
                onChange={(e) => setForm({ ...form, example: e.target.value })}
              />
            </label>
            {editing && <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} />
              Đang dùng
            </label>}
          </fieldset>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn btn-secondary" disabled={save.busy} onClick={close}>
              Hủy
            </button>
            {admin && (
              <button type="submit" className="btn btn-primary" disabled={save.busy || !baseId}>
                Lưu quy đổi
              </button>
            )}
          </div>
        </form>
      </Modal>
    </div>
  );
}
