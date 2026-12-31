// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { createTemplateConfig } from "@shared/presell";
import { destinationSwitchPatch } from "./CollectionEditors";
import { formatMediaNumber } from "./MediaPicker";

describe("QA 2026-12-31: destino do botão e números", () => {
  const button = createTemplateConfig("profile").buttons[0];

  it("Link t.me vira Telegram sem apagar, e volta para Link", () => {
    const item = { ...button, url: "https://t.me/seu_canal", telegramUsername: "" };
    expect(destinationSwitchPatch(item, "telegram").telegramUsername).toBe("@seu_canal");
    const back = { ...button, url: "", telegramUsername: "@seu_canal" };
    expect(destinationSwitchPatch(back, "link").url).toBe("https://t.me/seu_canal");
  });

  it("trocar destino não limpa campo já preenchido", () => {
    const item = { ...button, url: "https://exemplo.com", telegramUsername: "@canal" };
    const patch = destinationSwitchPatch(item, "telegram");
    expect(patch.url).toBeUndefined();
    expect(patch.telegramUsername).toBeUndefined();
  });

  it("zoom sem cauda de float", () => {
    expect(formatMediaNumber(0.6999999999999997, 0.01)).toBe("0,70");
    expect(formatMediaNumber(12.3456, 0.1)).toBe("12,3");
    expect(formatMediaNumber(90, 1)).toBe("90");
  });
});
