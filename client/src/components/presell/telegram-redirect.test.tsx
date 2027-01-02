// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import {
  createTemplateConfig, highlightTelegramHref, isTelegramUrl,
  normalizeTelegramUrl, presellConfigSchema, validateTelegramLink,
  type PresellConfig,
} from "@shared/presell";
import { PresellPageView } from "./PresellPageView";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("validação do Link do Telegram", () => {
  it("aceita convite t.me, telegram.me e sem https", () => {
    expect(isTelegramUrl("https://t.me/+JuTkmdU5kz83NTAx")).toBe(true);
    expect(isTelegramUrl("https://telegram.me/grupinho")).toBe(true);
    expect(normalizeTelegramUrl("t.me/+abc")).toBe("https://t.me/+abc");
    expect(validateTelegramLink("https://t.me/+abc")).toBeNull();
  });
  it("rejeita outro site, vazio e t.me sem caminho", () => {
    expect(isTelegramUrl("https://instagram.com/fulana")).toBe(false);
    expect(isTelegramUrl("https://t.me/")).toBe(false);
    expect(validateTelegramLink("")).toMatch(/Cole o link/);
    expect(validateTelegramLink("https://exemplo.com/grupo")).toMatch(/não parece um link do Telegram/);
  });
  it("desligado ou inválido não redireciona; config antigo com t.me redireciona", () => {
    expect(highlightTelegramHref({ destination: "https://t.me/+abc" })).toBe("https://t.me/+abc");
    expect(highlightTelegramHref({ destination: "https://t.me/+abc", telegramRedirectEnabled: false })).toBeNull();
    expect(highlightTelegramHref({ destination: "https://exemplo.com", telegramRedirectEnabled: true })).toBeNull();
  });
  it("config antigo sem os campos novos abre igual (grupinho free)", () => {
    const base = createTemplateConfig("infoproduct");
    const old = JSON.parse(JSON.stringify(base)) as PresellConfig;
    const highlight = { ...old.highlights[0], destination: "https://t.me/+JuTkmdU5kz83NTAx", blurred: true } as Record<string, unknown>;
    delete highlight.telegramRedirectEnabled;
    delete highlight.telegramOpenInNewTab;
    const parsed = presellConfigSchema.parse({ ...old, highlights: [highlight] });
    expect(parsed.highlights[0].destination).toBe("https://t.me/+JuTkmdU5kz83NTAx");
    expect(parsed.highlights[0].telegramRedirectEnabled).toBeUndefined();
    expect(parsed.highlights[0].telegramOpenInNewTab).toBe(true);
    expect(highlightTelegramHref(parsed.highlights[0])).toBe("https://t.me/+JuTkmdU5kz83NTAx");
  });
});

function configWithHighlight(patch: Record<string, unknown>): PresellConfig {
  const base = createTemplateConfig("infoproduct");
  const highlight = {
    ...base.highlights[0], id: "h1", title: "Destaques", description: "veja tudo aqui",
    imageUrl: "https://example.com/foto.jpg", enabled: true, visible: true,
    blurred: true, destination: "https://t.me/+grupo", ...patch,
  } as PresellConfig["highlights"][number];
  return { ...base, highlights: [highlight], blockOrder: ["highlight:h1"] };
}

describe("clique no destaque inteiro", () => {
  it("clicar no título/texto leva direto ao Telegram em nova aba", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { container } = render(<PresellPageView config={configWithHighlight({})} standalone />);
    fireEvent.click(container.querySelector(".pv-lock-caption")!);
    expect(open).toHaveBeenCalledWith("https://t.me/+grupo", "_blank", "noopener,noreferrer");
  });
  it("sem ofuscar também redireciona (área inteira clicável)", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { container } = render(<PresellPageView config={configWithHighlight({ blurred: false })} standalone />);
    fireEvent.click(container.querySelector(".pv-hero")!);
    expect(open).toHaveBeenCalledWith("https://t.me/+grupo", "_blank", "noopener,noreferrer");
  });
  it("desligado não redireciona e link inválido não quebra", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const off = render(<PresellPageView config={configWithHighlight({ telegramRedirectEnabled: false })} standalone />);
    fireEvent.click(off.container.querySelector(".pv-hero")!);
    expect(open).not.toHaveBeenCalled();
    cleanup();
    const bad = render(<PresellPageView config={configWithHighlight({ destination: "https://exemplo.com", telegramRedirectEnabled: true })} standalone />);
    fireEvent.click(bad.container.querySelector(".pv-hero")!);
    expect(open).not.toHaveBeenCalled();
  });
});
