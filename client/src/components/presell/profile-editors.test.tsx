import { describe, expect, it } from "vitest";
import { storageProviderLabel } from "./ProfileEditors";

describe("storageProviderLabel", () => {
  it("mostra Cloudinary quando o provedor está configurado", () => {
    expect(storageProviderLabel("Cloudinary")).toBe("Armazenamento Cloudinary");
  });

  it("mostra local quando não há provedor ou ele é local", () => {
    expect(storageProviderLabel(undefined)).toBe("Armazenamento local");
    expect(storageProviderLabel(null)).toBe("Armazenamento local");
    expect(storageProviderLabel("Local")).toBe("Armazenamento local");
  });
});
