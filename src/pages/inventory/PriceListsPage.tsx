import PageFilter, { PageFilterField, PageFilterSelect } from "../../components/common/PageFilter";
import { useCallback, useState } from "react";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import { useToast } from "../../components/common/useToast";
import { ApiError } from "../../utils/backend-auth";
import { canOperate, readOperation, writeOperation } from "../shared/operations-api";
import { fieldText, operationDate, OperationsPager, submitForm } from "../shared/operations-ui";
import { formatCurrency } from "../shared/formatters";
import { listOptionGroups } from "./inventory-api";
import { InventoryError, InventoryHeader, SaveButtons, useInventoryQuery, useInventorySave } from "./inventory-ui";
import CatalogWorkflow, { WorkflowBadge } from "./CatalogWorkflow";
import { getPriceList, listCatalogProducts, listPriceLists, pricingPath, workflowStatuses, type EffectivePrices, type PriceInput, type PriceList } from "./catalog-workflow-api";

const money = (amount: number | null) => amount === null ? "—" : formatCurrency(amount);
const asLocalTime = (value: string) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

export default function PriceListsPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [id, setId] = useState("");
  const [panel, setPanel] = useState<"new" | "edit" | "copy" | "effective">();
  const load = useCallback(() => listPriceLists(page, status), [page, status]);
  const read = useCallback(() => id ? getPriceList(id) : Promise.resolve(null), [id]);
  const query = useInventoryQuery(load);
  const detail = useInventoryQuery(read);
  const toast = useToast();
  const list = detail.data;
  const manage = canOperate("catalog.manage");
  function updated(deleted: boolean) {
    query.reload();
    if (deleted) setId("");
    else detail.reload();
  }
  return <div className="space-y-5">
    <InventoryHeader title="Bảng giá" subtitle="Soạn bảng giá, theo dõi duyệt và xem giá đang áp dụng.">
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-secondary" onClick={() => setPanel("effective")}>Tra giá hiệu lực</button>
        {manage && <button className="btn btn-primary" onClick={() => setPanel("new")}>Tạo bảng giá</button>}
      </div>
    </InventoryHeader>
    <InventoryError message={query.error} retry={query.reload} />
    <PageFilter label="Bộ lọc bảng giá">
      <PageFilterField label="Trạng thái" htmlFor="price-list-status">
        <PageFilterSelect id="price-list-status" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="">Tất cả</option>
          {Object.entries(workflowStatuses).filter(([key]) => key !== "SUPERSEDED").map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </PageFilterSelect>
      </PageFilterField>
    </PageFilter>
    <section className="card overflow-hidden">
      {!query.error && <DataTable<PriceList> caption="Danh sách bảng giá" data={query.data?.data} rowKey={(row) => row.id} pagination={false} loading={query.loading} columns={[
        { id: "code", header: "Mã", render: (row) => row.code },
        { id: "name", header: "Bảng giá", render: (row) => <button className="font-semibold text-[var(--primary)] hover:underline" onClick={() => setId(row.id)}>{row.name}</button> },
        { id: "date", header: "Hiệu lực từ", render: (row) => operationDate(row.effectiveFrom) },
        { id: "status", header: "Trạng thái", render: (row) => <WorkflowBadge status={row.status} /> },
      ]} />}
      {query.data?.meta && <OperationsPager page={page} total={query.data.meta.total} onChange={setPage} />}
    </section>
    {id && <InventoryError message={detail.error} retry={detail.reload} />}
    {id && detail.loading && <p role="status">Đang tải chi tiết bảng giá…</p>}
    {list && <section className="card space-y-3 p-4" aria-label="Chi tiết bảng giá">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{list.name} · {list.code}</h2><WorkflowBadge status={list.status} />
      </div>
      <p className="text-sm">Hiệu lực từ {operationDate(list.effectiveFrom)}</p>
      {list.note && <p className="text-sm break-words">{list.note}</p>}
      {list.reviewNote && <p className="text-sm break-words">{list.reviewNote}</p>}
      <div className="flex flex-wrap gap-2">
        {manage && list.status === "DRAFT" && <button className="btn btn-secondary btn-sm" onClick={() => setPanel("edit")}>Sửa bảng giá</button>}
        {manage && <button className="btn btn-secondary btn-sm" onClick={() => setPanel("copy")}>Sao chép bảng giá</button>}
        <CatalogWorkflow key={`${list.id}:${list.lockVersion}`} base={pricingPath} record={list} onChanged={updated} />
      </div>
      <DataTable<NonNullable<PriceList["items"]>[number]> caption="Các dòng giá" data={list.items} rowKey={(row) => row.id} columns={[
        { id: "target", header: "Đối tượng", render: (row) => row.sku || [row.optionCode, row.productCode].filter(Boolean).join(" · ") },
        { id: "current", header: "Giá hiện tại", render: (row) => money(row.currentPriceVnd) },
        { id: "price", header: "Giá trong bảng", render: (row) => money(row.priceVnd) },
      ]} />
    </section>}
    {(panel === "new" || (list && (panel === "edit" || panel === "copy"))) &&
      <PriceEditor mode={panel} list={list ?? undefined} onClose={() => setPanel(undefined)} onReload={() => { setPanel(undefined); updated(false); }} onSaved={(record) => {
        setPanel(undefined); setId(record.id); updated(false); toast.success("Đã lưu bảng giá.");
      }} />}
    {panel === "effective" && <EffectivePricesDialog onClose={() => setPanel(undefined)} />}
  </div>;
}

type PriceRow = { key: string; type: "variant" | "option"; targetId: string; productId: string; price: string };
const blankPrice = (): PriceRow => ({ key: crypto.randomUUID(), type: "variant", targetId: "", productId: "", price: "" });

function PriceEditor({ mode, list, onClose, onReload, onSaved }: {
  mode: "new" | "edit" | "copy"; list?: PriceList; onClose: () => void; onReload: () => void; onSaved: (list: PriceList) => void;
}) {
  const edit = mode === "edit";
  const products = useInventoryQuery(listCatalogProducts);
  const options = useInventoryQuery(listOptionGroups);
  const [rows, setRows] = useState<PriceRow[]>(() => edit ? (list?.items ?? []).map((item) => ({
    key: item.id, type: item.variantId ? "variant" : "option", targetId: item.variantId ?? item.optionValueId ?? "",
    productId: item.productId ?? "", price: String(item.priceVnd),
  })) : []);
  const [changed, setChanged] = useState(false);
  const [stale, setStale] = useState(false);
  const { saving, error, run } = useInventorySave();
  const dateDefault = asLocalTime(edit && list ? list.effectiveFrom : new Date().toISOString());
  const title = edit ? "Sửa bảng giá" : mode === "copy" ? "Sao chép bảng giá" : "Tạo bảng giá";
  const variants = products.data?.flatMap((product) => product.variants.map((variant) => ({ id: variant.id, label: `${product.name} · ${variant.sku}` }))) ?? [];
  const values = options.data?.filter((group) => group.kind === "TOPPING" || group.kind === "OTHER").flatMap((group) =>
    group.values.map((value) => ({ id: value.id, label: `${group.name} · ${value.name}` }))) ?? [];
  function changeRow(key: string, patch: Partial<PriceRow>) {
    setChanged(true);
    setRows((current) => current.map((row) => row.key === key ? { ...row, ...patch } : row));
  }
  return <Modal isOpen size="xl" title={title} onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-4" onSubmit={submitForm((form) => {
      if (stale) return;
      void run(async () => {
        const date = fieldText(form, "effectiveFrom");
        const common = {
          name: fieldText(form, "name"), note: fieldText(form, "note"),
          effectiveFrom: edit && list && date === dateDefault ? list.effectiveFrom : new Date(date).toISOString(),
        };
        const items: PriceInput[] = rows.map((row) => ({
          ...(row.type === "variant" ? { variantId: row.targetId } : { optionValueId: row.targetId, ...(row.productId ? { productId: row.productId } : {}) }),
          priceVnd: Number(row.price),
        }));
        const result = edit && list
          ? await writeOperation<PriceList>(`${pricingPath}/${list.id}`, "PATCH", { ...common, lockVersion: list.lockVersion, ...(changed ? { items } : {}) })
          : await writeOperation<PriceList>(pricingPath, "POST", {
              ...common, items, ...(mode === "copy" && list ? { copyFromPriceListId: list.id } : { copyFromCurrent: form.has("copyFromCurrent") }),
            });
        onSaved(result);
      }, (failure) => {
        if (failure instanceof ApiError && (failure.code === "CA_VERSION_CONFLICT" || failure.code === "CA_INVALID_STATE")) setStale(true);
      });
    })}>
      <fieldset className="grid gap-3 sm:grid-cols-2" disabled={saving || stale}>
        <label className="form-label">Tên bảng giá<input className="form-input" name="name" required maxLength={120} defaultValue={edit ? list?.name : ""} /></label>
        <label className="form-label">Hiệu lực từ<input className="form-input" name="effectiveFrom" type="datetime-local" required defaultValue={dateDefault} /></label>
        <label className="form-label sm:col-span-2">Ghi chú<input className="form-input" name="note" maxLength={1000} defaultValue={edit ? list?.note : ""} /></label>
        {mode === "new" && <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="copyFromCurrent" /> Sao chép giá đang hiệu lực</label>}
        {mode === "copy" && <p className="text-sm sm:col-span-2">Sao chép các dòng từ {list?.code}.</p>}
      </fieldset>
      <InventoryError message={products.error} retry={products.reload} />
      <InventoryError message={options.error} retry={options.reload} />
      <fieldset disabled={saving || stale || products.loading || options.loading} className="space-y-2">
        <legend className="font-semibold">Các dòng giá</legend>
        {rows.map((row) => <div key={row.key} className="grid gap-2 rounded border border-[var(--border)] p-3 sm:grid-cols-2">
          <label className="form-label">Loại đối tượng<select className="form-input form-select" aria-label="Loại đối tượng" value={row.type} onChange={(event) =>
            changeRow(row.key, { type: event.target.value as PriceRow["type"], targetId: "", productId: "" })}><option value="variant">Size món</option><option value="option">Tùy chọn / topping</option></select></label>
          <label className="form-label">Đối tượng giá<select className="form-input form-select" aria-label="Đối tượng giá" required value={row.targetId} onChange={(event) => changeRow(row.key, { targetId: event.target.value })}>
            <option value="">Chọn đối tượng</option>
            {row.targetId && !(row.type === "variant" ? variants : values).some(({ id }) => id === row.targetId) && <option value={row.targetId}>{row.targetId}</option>}
            {(row.type === "variant" ? variants : values).map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select></label>
          {row.type === "option" && <label className="form-label">Món áp dụng<select className="form-input form-select" aria-label="Món áp dụng" value={row.productId} onChange={(event) => changeRow(row.key, { productId: event.target.value })}>
            <option value="">Giá mặc định</option>{products.data?.filter((item) => item.type === "DRINK").map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>}
          <label className="form-label">Giá (đ)<input className="form-input" type="number" required min={0} max={10000000} value={row.price} onChange={(event) => changeRow(row.key, { price: event.target.value })} /></label>
          <button type="button" className="btn btn-secondary btn-sm self-end" onClick={() => { setChanged(true); setRows((items) => items.filter((item) => item.key !== row.key)); }}>Bỏ dòng</button>
        </div>)}
        <button type="button" className="btn btn-secondary btn-sm" disabled={rows.length >= 2000} onClick={() => { setChanged(true); setRows((items) => [...items, blankPrice()]); }}>Thêm dòng giá</button>
      </fieldset>
      <InventoryError message={error} />
      {stale ? <button type="button" className="btn btn-secondary" onClick={onReload}>Tải bản mới nhất</button>
        : <SaveButtons busy={saving} disabled={rows.length > 0 && (products.loading || options.loading)} label="Lưu bảng giá" onCancel={onClose} />}
    </form>
  </Modal>;
}

function EffectivePricesDialog({ onClose }: { onClose: () => void }) {
  const products = useInventoryQuery(listCatalogProducts);
  const [result, setResult] = useState<EffectivePrices>();
  const { saving, error, run } = useInventorySave();
  return <Modal isOpen size="lg" title="Tra giá hiệu lực" onClose={() => { if (!saving) onClose(); }}>
    <form className="space-y-3" onSubmit={submitForm((form) => {
      setResult(undefined);
      void run(async () => {
        const query = new URLSearchParams({ productId: fieldText(form, "productId") });
        const at = fieldText(form, "at");
        if (at) query.set("at", new Date(at).toISOString());
        setResult(await readOperation<EffectivePrices>(`/catalog/prices?${query}`));
      });
    })}>
      <InventoryError message={products.error} retry={products.reload} />
      <label className="form-label">Sản phẩm<select className="form-input form-select" aria-label="Sản phẩm" name="productId" required disabled={saving || products.loading}>
        <option value="">Chọn sản phẩm</option>{products.data?.map((item) => <option value={item.id} key={item.id}>{item.name} · {item.code}</option>)}
      </select></label>
      <label className="form-label">Thời điểm tra cứu<input className="form-input" type="datetime-local" name="at" disabled={saving} /></label>
      <button className="btn btn-primary" disabled={saving || !products.data?.length}>Xem giá</button>
      <InventoryError message={error} />
    </form>
    {result && <ul className="mt-3 space-y-1" aria-label="Kết quả giá hiệu lực">
      {result.variants.map((row) => <li key={row.variantId}>{row.sku} · {money(row.priceVnd)}</li>)}
      {result.options.map((row) => <li key={row.optionValueId}>{row.code} · {money(row.priceVnd)} · {row.source === "OVERRIDE" ? "Giá riêng" : row.source === "DEFAULT" ? "Giá mặc định" : "Chưa có giá"}</li>)}
    </ul>}
  </Modal>;
}
