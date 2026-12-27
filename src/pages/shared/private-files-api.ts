import { ApiError, staffResponse } from "../../utils/backend-auth";

export type FilePurpose = "PROFILE" | "CHAIN_SETTINGS" | "RECEIPT" | "LOT_CERTIFICATE" | "EXPENSE";
export const imageTypes = ["image/jpeg", "image/png", "image/webp"] as const;
export const documentTypes = [...imageTypes, "application/pdf"];
const extensions: Record<string, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf",
};

export function validatePrivateFile(file: File, imageOnly = false) {
  if (!file.size || file.size > 5 * 1024 * 1024)
    throw new ApiError(413, "FILE_SIZE_INVALID");
  if (!documentTypes.some(type => type === file.type) || (imageOnly && file.type === "application/pdf"))
    throw new ApiError(415, "FILE_TYPE_INVALID");
  if (!file.name.trim() || file.name.trim().length > 200 || /[\p{Cc}\p{Cf}/\\]/u.test(file.name))
    throw new ApiError(422, "FILE_NAME_INVALID");
}

export function privateFileError(error: unknown): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  switch (error.code) {
    case "FILES_UNAVAILABLE": return "Máy chủ chưa cấu hình kho tệp riêng tư. Bạn vẫn có thể lưu biểu mẫu sau khi bỏ tệp đã chọn.";
    case "FILE_TYPE_INVALID": return "Định dạng tệp không phù hợp. Ảnh dùng JPG, PNG hoặc WebP. Chứng từ cũng có thể dùng PDF.";
    case "FILE_SIZE_INVALID": return "Tệp phải có nội dung và dung lượng tối đa 5 MB.";
    case "FILE_TOO_LARGE": return "Tệp vượt giới hạn dung lượng của máy chủ. Vui lòng chọn tệp nhỏ hơn.";
    case "FILE_NAME_INVALID": return "Tên tệp không hợp lệ hoặc dài hơn 200 ký tự.";
    case "FILE_ATTACHMENT_INVALID": return "Tệp chưa sẵn sàng, sai mục đích hoặc không thuộc tài khoản của bạn.";
    case "FILE_IN_USE": return "Tệp đang được sử dụng nên chưa thể xóa.";
    case "FILE_DELETE_FAILED": return "Chưa xóa được tệp. Vui lòng thử lại.";
    case "FILE_UPLOAD_FAILED": return "Chưa tải lên được tệp. Vui lòng thử lại.";
    case "FILE_READ_FAILED": return "Chưa tải xuống được tệp. Vui lòng thử lại.";
    default: return undefined;
  }
}

const filePath = (id: string) => "/files/" + encodeURIComponent(id);
const fileTimeout = 40_000;
export async function uploadPrivateFile(file: File, purpose: FilePurpose) {
  validatePrivateFile(file, purpose === "PROFILE" || purpose === "CHAIN_SETTINGS");
  const query = new URLSearchParams({ name: file.name.trim(), purpose });
  const response = await staffResponse("/files?" + query, {
    method: "POST", headers: { "Content-Type": file.type }, body: file,
  }, fileTimeout).catch(error => {
    if (error instanceof ApiError && error.status === 413) throw new ApiError(413, "FILE_TOO_LARGE");
    throw error;
  });
  const body: { data: { id: string } } = await response.json();
  return body.data;
}
export async function deletePrivateFile(id: string) {
  await staffResponse(filePath(id), { method: "DELETE" }, fileTimeout);
}
export async function readPrivateFile(id: string) {
  const response = await staffResponse(filePath(id), {}, fileTimeout);
  return response.blob();
}
export function privateFileExtension(type: string) {
  return extensions[type] ?? "bin";
}

export async function withPrivateUpload<T>(
  file: File | null | undefined, purpose: FilePurpose, save: (id?: string) => Promise<T>,
) {
  if (!file) return save();
  const { id } = await uploadPrivateFile(file, purpose);
  try {
    return await save(id);
  } catch (error) {
    // On an uncertain response the record may still be linking the file.
    if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408) {
      await deletePrivateFile(id).catch(() => {});
    }
    throw error;
  }
}
