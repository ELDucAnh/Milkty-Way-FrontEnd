import { useEffect, useState, type ReactNode } from "react";
import { useToast } from "../common/useToast";
import { inventoryError } from "../../pages/inventory/inventory-api";
import { documentTypes, imageTypes, privateFileExtension, readPrivateFile } from "../../pages/shared/private-files-api";

export function AttachmentInput({ label, file, onChange, disabled, images = false }: {
  label: string; file: File | null; onChange: (file: File | null) => void; disabled?: boolean; images?: boolean;
}) {
  return <div className="space-y-1">
    <label className="form-label">{label}
      <input type="file" className="form-input" disabled={disabled} accept={(images ? imageTypes : documentTypes).join(",")}
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          if (file) onChange(file);
          event.currentTarget.value = "";
        }} />
    </label>
    {file && <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="break-all">{file.name}</span>
      <button type="button" className="btn btn-ghost btn-sm" disabled={disabled} onClick={() => onChange(null)}>Bỏ tệp đã chọn</button>
    </div>}
  </div>;
}

export function AttachmentDownload({ id, label, name = "tep-dinh-kem" }: { id: string; label: string; name?: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function download() {
    if (busy) return;
    setBusy(true);
    try {
      const data = await readPrivateFile(id);
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = name + "." + privateFileExtension(data.type);
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      toast.error(inventoryError(error));
    } finally {
      setBusy(false);
    }
  }
  return <button type="button" className="btn btn-secondary btn-sm" disabled={busy}
    onClick={() => void download()}>{busy ? "Đang tải…" : label}</button>;
}

export function PrivateImage({ id, file, alt, fallback }: { id?: string | null; file?: File | null; alt: string; fallback: ReactNode }) {
  const source = file ?? id;
  const [preview, setPreview] = useState<{ source: string | File; url: string }>();
  useEffect(() => {
    if (!source) return;
    let url: string | undefined;
    let active = true;
    const load = typeof source === "string" ? readPrivateFile(source) : Promise.resolve(source);
    void load.then(blob => {
      if (!active || !imageTypes.some(type => type === blob.type)) return;
      url = URL.createObjectURL(blob);
      setPreview({ source, url });
    }).catch(() => {});
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [source]);
  return preview && preview.source === source
    ? <img src={preview.url} alt={alt} className="w-full h-full object-cover" onError={() => setPreview(undefined)} />
    : fallback;
}
