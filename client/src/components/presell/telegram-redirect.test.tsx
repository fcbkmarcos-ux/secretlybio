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
  // Regressão grupinho free (2027-01-01): a pública é HTML do servidor
  // sem hidratação — destaque como <button onClick> não navega. Com
  // redirecionamento, tem que sair <a href> de verdade.
  it("destaque borrado da grupinho free sai como link de verdade pro Telegram", () => {
    const { container } = render(<PresellPageView config={configWithHighlight({ destination: "https://t.me/+JuTkmdU5kz83NTAx", telegramRedirectEnabled: true, telegramOpenInNewTab: true })} standalone />);
    const anchor = container.querySelector("a.pv-hero") as HTMLAnchorElement;
    expect(anchor).not.toBeNull();
    expect(anchor.getAttribute("href")).toBe("https://t.me/+JuTkmdU5kz83NTAx");
    expect(anchor.target).toBe("_blank");
    expect(anchor.rel).toContain("noopener");
    // título, cadeado e legenda dentro do link (área inteira clicável)
    expect(anchor.querySelector(".pv-lock-title")?.textContent).toContain("Destaques");
    expect(anchor.querySelector(".pv-lock-center")).not.toBeNull();
    expect(anchor.querySelector(".pv-lock-caption")?.textContent).toContain("veja tudo aqui");
    expect(container.querySelector("button.pv-hero")).toBeNull();
  });
  it("sem ofuscar também é link; nova aba desligada navega na mesma", () => {
    const { container } = render(<PresellPageView config={configWithHighlight({ blurred: false, telegramOpenInNewTab: false })} standalone />);
    const anchor = container.querySelector("a.pv-hero") as HTMLAnchorElement;
    expect(anchor.getAttribute("href")).toBe("https://t.me/+grupo");
    expect(anchor.target).toBe("");
  });
  it("destaque da grade com Telegram também sai como link", () => {
    const base = configWithHighlight({});
    const second = { ...base.highlights[0], id: "h2", title: "Outro" };
    const { container } = render(<PresellPageView config={{ ...base, highlights: [base.highlights[0], second], blockOrder: [] }} standalone />);
    const gridAnchor = container.querySelector("a.pv-highlight") as HTMLAnchorElement;
    expect(gridAnchor).not.toBeNull();
    expect(gridAnchor.getAttribute("href")).toBe("https://t.me/+grupo");
  });
  it("desligado ou link inválido não vira link e não quebra", () => {
    const off = render(<PresellPageView config={configWithHighlight({ telegramRedirectEnabled: false })} standalone />);
    expect(off.container.querySelector("a.pv-hero")).toBeNull();
    expect(off.container.querySelector("button.pv-hero")).not.toBeNull();
    cleanup();
    const bad = render(<PresellPageView config={configWithHighlight({ destination: "https://exemplo.com", telegramRedirectEnabled: true })} standalone />);
    expect(bad.container.querySelector("a.pv-hero")).toBeNull();
    expect(bad.container.querySelector("button.pv-hero")).not.toBeNull();
  });
});
