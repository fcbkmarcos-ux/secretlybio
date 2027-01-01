import { describe, expect, it } from "vitest";
import { validateVideoFile, VIDEO_MAX_BYTES } from "./VideoUploader";

describe("validateVideoFile (enviar vídeo do destaque/fundo)", () => {
  it("aceita MP4 e WebM até 50 MB", () => {
    expect(validateVideoFile({ type: "video/mp4", size: 5 * 1024 * 1024 })).toBe("");
    expect(validateVideoFile({ type: "video/webm", size: VIDEO_MAX_BYTES })).toBe("");
  });
  it("recusa formato que não é vídeo MP4/WebM", () => {
    expect(validateVideoFile({ type: "image/png", size: 1000 })).toContain("MP4");
    expect(validateVideoFile({ type: "video/quicktime", size: 1000 })).toContain("MP4");
  });
  it("recusa acima de 50 MB dizendo o tamanho e o limite", () => {
    const erro = validateVideoFile({ type: "video/mp4", size: 62 * 1024 * 1024 });
    expect(erro).toContain("62.0 MB");
    expect(erro).toContain("50 MB");
  });
});
