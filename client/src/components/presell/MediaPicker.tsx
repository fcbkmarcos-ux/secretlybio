import { useEffect, useState } from "react";
import { Check, ImagePlus, LoaderCircle, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useConfirm } from "../ui/confirm-dialog";
import { FALLBACK_SAVED_MESSAGE, uploadImageWithFallback } from "./image-fallback";
import type { MediaTransform } from "./media-transform";
import { MediaFraming } from "./MediaFraming";
export { formatMediaNumber } from "./MediaFraming";

type ExistingImage = { id: string; imageUrl: string; fileName: string; fileSize: number };
type UploadMime = "image/jpeg" | "image/png" | "image/webp";
type TransformPatch = Partial<MediaTransform>;

function bytesToBase64(bytes: ArrayBuffer): string {
  const data = new Uint8Array(bytes); let binary = "";
  for (let offset = 0; offset < data.length; offset += 0x8000)
    binary += String.fromCharCode(...data.subarray(offset, Math.min(offset + 0x8000, data.length)));
  return window.btoa(binary);
}

export function MediaPicker({ pageId, label, currentUrl, images, targetWidth, targetHeight,
  imagePositionX = 50, imagePositionY = 50, imageZoom = 1, imageRotation = 0,
  imageFlipX = false, imageFlipY = false, imageFitMode = "fill",
  onSelect, onRemoveImage, onSelectExisting, onTransformChange }: {
  pageId: string; label: string; currentUrl: string; images: ExistingImage[];
  targetWidth: number; targetHeight: number;
  imagePositionX?: number; imagePositionY?: number; imageZoom?: number; imageRotation?: number;
  imageFlipX?: boolean; imageFlipY?: boolean; imageFitMode?: "fill" | "fit" | "free";
  onSelect: (url: string) => void; onRemoveImage?: (image: ExistingImage) => void;
  onSelectExisting?: (url: string) => void; onTransformChange?: (patch: TransformPatch) => void;
}) {
  const upload = trpc.presell.images.upload.useMutation();
  const removeImage = trpc.presell.images.delete.useMutation();
  const utils = trpc.useUtils();
  const confirm = useConfirm();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [error, setError] = useState("");

  const activeUrl = previewUrl || currentUrl;
  const transform: MediaTransform = {
    imagePositionX, imagePositionY, imageZoom, imageRotation, imageFlipX, imageFlipY, imageFitMode,
  };

  useEffect(() => {
    if (!file) { setPreviewUrl(""); return; }
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const onFileChange = (selected?: File) => {
    setError("");
    if (!selected) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type) || selected.size > 5 * 1024 * 1024) {
      setError(selected.size > 5 * 1024 * 1024 ? "O limite por imagem é 5 MB." : "Escolha um arquivo JPG, PNG ou WEBP.");
      return;
    }
    setFile(selected);
    onTransformChange?.({ imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false });
  };
  // Upload via Base64 no tRPC (limite 5 MB, validado em onFileChange antes
  // da conversão e revalidado no servidor antes de decodificar). Um arquivo
  // de 5 MB vira ~6,7 MB de JSON; o fluxo foi mantido porque a API de upload
  // é JSON — mudar para multipart exigiria trocar o contrato do tRPC.
  const send = async () => {
    if (!file) return;
    setError("");
    try {
      const mimeType = file.type as UploadMime;
      const baseName = file.name.replace(/\.[^.]+$/, "") || "imagem";
      const result = await uploadImageWithFallback(file, async () =>
        (await upload.mutateAsync({
          pageId,
          fileName: `${baseName}.${mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : "webp"}`,
          mimeType, dataBase64: bytesToBase64(await file.arrayBuffer()),
        })).imageUrl, Math.max(targetWidth, targetHeight));
      onSelect(result.url);
      await utils.presell.images.list.invalidate({ pageId });
      setFile(null);
      toast.success(result.fallback ? FALLBACK_SAVED_MESSAGE : "Imagem original enviada; enquadramento salvo separadamente.");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Não foi possível enviar a imagem.";
      setError(message); toast.error(message);
    }
  };
  const removeFromLibrary = async (image: ExistingImage) => {
    if (!await confirm(`Retirar “${image.fileName}” do acervo desta presell?`, { danger: true })) return;
    try {
      await removeImage.mutateAsync({ pageId, imageId: image.id });
      onRemoveImage?.(image);
      if (!onRemoveImage && currentUrl === image.imageUrl) onSelect("");
      await utils.presell.images.list.invalidate({ pageId });
      toast.success("Referência removida do acervo.");
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Não foi possível remover a referência.";
      setError(message); toast.error(message);
    }
  };


  return (
    <div className="media-picker">
      <div className="media-picker-heading">
        <div><strong>{label}</strong><small>Imagem original preservada · enquadramento editável · até 5 MB</small></div>
        <label className="small-add media-file-label"><Upload size={14} />Escolher
          <input aria-label={`Escolher ${label.toLowerCase()}`} type="file"
            accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
            onChange={event => { onFileChange(event.target.files?.[0]); event.currentTarget.value = ""; }} />
        </label>
      </div>

      {activeUrl && onTransformChange && (
        <MediaFraming url={activeUrl} label={label} targetWidth={targetWidth} targetHeight={targetHeight}
          transform={transform} onTransformChange={onTransformChange} />
      )}
      {activeUrl && !onTransformChange && (
        <div className="media-editor-stage" style={{ aspectRatio: `${targetWidth / targetHeight}` }}>
          <img src={activeUrl} alt={`Prévia: ${label}`} draggable={false} />
        </div>
      )}

      {file && (
        <div className="media-upload-actions">
          <span>{(file.size / 1024 / 1024).toFixed(2)} MB · original · {targetWidth} × {targetHeight}</span>
          <button className="save-btn" type="button" disabled={upload.isPending} onClick={() => void send()}>
            {upload.isPending ? <LoaderCircle size={14} className="spin" /> : <Upload size={14} />}Enviar imagem
          </button>
        </div>
      )}
      {error && <p role="alert" className="form-error">{error}</p>}
      {!file && currentUrl && (
        <button type="button" className="media-remove-link" onClick={() => onSelect("")}>
          Remover imagem desta página
        </button>
      )}
      {images.length > 0 && (
        <details className="media-library">
          <summary><ImagePlus size={14} /> Usar imagem já enviada ({images.length})</summary>
          <div className="media-library-grid">
            {images.map(image => (
              <div className="media-library-item" key={image.id}>
                <button type="button" aria-label={`Usar ${image.fileName}`}
                  className={`media-library-select ${image.imageUrl === currentUrl ? "selected" : ""}`}
                  onClick={() => { setFile(null); (onSelectExisting ?? onSelect)(image.imageUrl); }}>
                  {image.imageUrl === currentUrl && <Check size={14} />}
                  <img src={image.imageUrl} alt="" loading="lazy" width={96} height={96} />
                </button>
                <button type="button" className="media-library-delete"
                  aria-label={`Retirar ${image.fileName} do acervo`} disabled={removeImage.isPending}
                  onClick={() => void removeFromLibrary(image)}><Trash2 size={12} /></button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
