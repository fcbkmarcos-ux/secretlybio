import { useState } from "react";
import { LoaderCircle, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Field } from "./EditorControls";
import { trpc } from "@/lib/trpc";
import { MediaFraming } from "./MediaFraming";
import type { MediaTransform } from "./media-transform";

export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

/** Validação antes de subir: só MP4/WebM, até 50 MB. Retorna a mensagem de
 * erro ou "" quando o arquivo pode subir. */
export function validateVideoFile(file: { type: string; size: number }): string {
  if (!["video/mp4", "video/webm"].includes(file.type)) return "Escolha um vídeo MP4 (ou WebM).";
  if (file.size > VIDEO_MAX_BYTES) return `O vídeo tem ${(file.size / 1024 / 1024).toFixed(1)} MB. O limite é 50 MB — use um MP4 curto e leve.`;
  return "";
}

/** Enviar vídeo: upload MP4/WebM até 50 MB direto ao Cloudinary do dex
 * (assinado pelo servidor), miniatura, trocar/excluir e link como alternativa
 * discreta. Mesmo componente no fundo da página e no destaque. */
export function VideoUploader({ pageId, title, currentUrl, onChange, help, successToast, linkLabel, linkPlaceholder, linkHelp, transform, onTransformChange, targetWidth = 900, targetHeight = 1200 }: {
  pageId: string;
  title: string;
  currentUrl: string;
  onChange: (url: string) => void;
  help: string;
  successToast: string;
  linkLabel: string;
  linkPlaceholder: string;
  linkHelp: string;
  /** Enquadramento preciso do vídeo (mesmo sistema da foto). */
  transform?: MediaTransform;
  onTransformChange?: (patch: Partial<MediaTransform>) => void;
  targetWidth?: number;
  targetHeight?: number;
}) {
  const signUpload = trpc.presell.videos.signUpload.useMutation();
  const [error, setError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const send = async (file?: File) => {
    setError("");
    if (!file) return;
    const invalid = validateVideoFile(file);
    if (invalid) { setError(invalid); return; }
    try {
      setProgress(0);
      const signed = await signUpload.mutateAsync({ pageId, fileName: file.name, mimeType: file.type as "video/mp4" | "video/webm", fileSize: file.size });
      const form = new FormData();
      form.append("file", file);
      form.append("api_key", signed.apiKey);
      form.append("timestamp", signed.timestamp);
      form.append("folder", signed.folder);
      form.append("public_id", signed.publicId);
      form.append("signature", signed.signature);
      const url = await new Promise<string>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `https://api.cloudinary.com/v1_1/${signed.cloudName}/video/upload`);
        xhr.upload.onprogress = event => { if (event.lengthComputable) setProgress(Math.round(event.loaded / event.total * 100)); };
        xhr.onload = () => {
          try {
            const result = JSON.parse(xhr.responseText) as { secure_url?: string; error?: { message?: string } };
            if (xhr.status >= 200 && xhr.status < 300 && result.secure_url) resolve(result.secure_url);
            else reject(new Error(result.error?.message ? `O armazenamento recusou o vídeo: ${result.error.message}` : `Não foi possível enviar o vídeo (resposta ${xhr.status}). Tente novamente.`));
          } catch { reject(new Error(`Não foi possível enviar o vídeo (resposta ${xhr.status}). Tente novamente.`)); }
        };
        // onerror sem resposta: conexão caiu no meio, ou bloqueador de
        // anúncios/antivírus barrou o envio direto ao armazenamento.
        xhr.onerror = () => reject(new Error("O envio foi interrompido antes de terminar. Confira a conexão, pause bloqueador de anúncios/antivírus se tiver, e tente de novo — vídeo menor sobe mais fácil."));
        xhr.send(form);
      });
      onChange(url);
      toast.success(successToast);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Não foi possível enviar o vídeo.";
      setError(message); toast.error(message);
    } finally { setProgress(null); }
  };
  return <div className="fundo-video">
    <strong>{title}</strong>
    {currentUrl && (transform && onTransformChange
      ? <MediaFraming url={currentUrl} kind="video" label={title} targetWidth={targetWidth} targetHeight={targetHeight}
          transform={transform} onTransformChange={onTransformChange} />
      : <video className="fundo-video-preview" src={currentUrl} autoPlay muted loop playsInline preload="metadata" aria-label={`Prévia do ${title.toLowerCase()}`} />)}
    <div className="fundo-video-acoes">
      <label className="small-add media-file-label">
        {progress !== null ? <LoaderCircle size={14} className="spin" /> : <Upload size={14} />}
        {progress !== null ? `Enviando... ${progress}%` : currentUrl ? "Trocar o vídeo" : "Enviar vídeo"}
        <input aria-label={`Enviar ${title.toLowerCase()}`} type="file" accept="video/mp4,video/webm,.mp4,.webm" disabled={progress !== null}
          onChange={event => { void send(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      </label>
      {currentUrl && <button type="button" className="fundo-video-excluir" aria-label={`Excluir ${title.toLowerCase()}`} disabled={progress !== null} onClick={() => onChange("")}><Trash2 size={14} /></button>}
    </div>
    <p className="field-help">{help}</p>
    {error && <p role="alert" className="form-error">{error}</p>}
    <details className="paridade-avancado molde-avancado"><summary>Usar link em vez de enviar</summary>
      <Field label={linkLabel} value={currentUrl} maxLength={2048} placeholder={linkPlaceholder}
        onChange={onChange} help={linkHelp} />
    </details>
  </div>;
}
