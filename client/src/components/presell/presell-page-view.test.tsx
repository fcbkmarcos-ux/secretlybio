// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createDefaultPresellConfig, type PresellConfig } from "@shared/presell";
import { PresellPageView } from "./PresellPageView";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function configWithLeads(): PresellConfig {
  const config = createDefaultPresellConfig();
  return { ...config, leadCapture: { ...config.leadCapture, enabled: true } };
}

function fillLeadForm() {
  fireEvent.change(screen.getByLabelText("Nome"), { target: { value: "Teste" } });
  fireEvent.change(screen.getByLabelText("WhatsApp"), { target: { value: "(11) 99999-9999" } });
  fireEvent.click(screen.getByRole("button", { name: "Quero receber" }));
}

const previewNotice = "Isto é só uma prévia — o envio só funciona na página publicada.";

describe("formulário de lead na prévia do editor", () => {
  it("mostra o formulário na prévia com a captura ligada e não envia nada ao servidor", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    render(<PresellPageView config={configWithLeads()} standalone preview />);
    expect(screen.getByLabelText("Nome")).toBeTruthy();
    expect(screen.getByLabelText("WhatsApp")).toBeTruthy();
    fillLeadForm();
    const status = await screen.findByRole("status");
    expect(status.textContent).toContain(previewNotice);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("não mostra o formulário sem slug e sem prévia", () => {
    render(<PresellPageView config={configWithLeads()} standalone />);
    expect(screen.queryByLabelText("Nome")).toBeNull();
    expect(screen.queryByRole("button", { name: "Quero receber" })).toBeNull();
  });

  it("envia o lead de verdade na página pública com slug", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ json: async () => ({ ok: true }) });
    vi.stubGlobal("fetch", fetchSpy);
    render(<PresellPageView config={configWithLeads()} standalone slug="flagras00" />);
    fillLeadForm();
    await screen.findByText("Obrigado! Seu contato foi registrado.");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/leads/submit");
    expect(JSON.parse(String(init.body))).toMatchObject({ slug: "flagras00", name: "Teste", whatsapp: "(11) 99999-9999" });
  });
});

describe("LinkMach: toques da página pública", () => {
  it("1º destaque vira card principal, resto vira cards, rodapé Criado com LinkMach aparece", async () => {
    const { migrateLegacyPresellConfig } = await import("@shared/presell");
    const config = migrateLegacyPresellConfig({
      name: "flagras00",
      highlights: [
        { id: "h1", title: "Principal", image: "https://example.com/a.jpg" },
        { id: "h2", title: "Segundo", image: "https://example.com/b.jpg" },
        { id: "h3", title: "Terceiro", image: "https://example.com/c.jpg" },
      ],
    });
    config.highlights = config.highlights.map(h => ({ ...h, enabled: true, visible: true }));
    const { container } = render(<PresellPageView config={config} standalone slug="teste" />);
    expect(container.querySelector(".pv-hero")).toBeTruthy();
    expect(screen.getByText("DESTAQUE")).toBeTruthy();
    expect(screen.getByText("Ver agora →")).toBeTruthy();
    expect(container.querySelectorAll(".pv-highlight").length).toBe(2);
    expect(screen.getByText(/Criado com LinkMach/)).toBeTruthy();
    expect(screen.getByText("Privacidade")).toBeTruthy();
  });

  it("WhatsApp configurado vira botão fixo; sem WhatsApp, sem barra", () => {
    const base = createDefaultPresellConfig();
    const withWa: PresellConfig = { ...base, socials: [{ id: "s1", network: "whatsapp", label: "WhatsApp", url: "https://wa.me/5511999999999", enabled: true, color: "#22c55e", size: 24 }] };
    const { container, unmount } = render(<PresellPageView config={withWa} standalone slug="teste" />);
    const fixed = container.querySelector(".pv-whatsapp-fixed");
    expect(fixed?.getAttribute("href")).toContain("wa.me/5511999999999");
    unmount();
    const without = render(<PresellPageView config={base} standalone slug="teste" />);
    expect(without.container.querySelector(".pv-whatsapp-fixed")).toBeNull();
  });

  it("botão desativado continua fora da pública", () => {
    const base = createDefaultPresellConfig();
    const config: PresellConfig = { ...base, buttons: [{ id: "b1", internalName: "Teste", title: "Teste", description: "", url: "https://example.com", destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", audience: "all", showFrom: "", showUntil: "", icon: "none", iconMode: "none", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", iconPosition: "left", cardBlur: 0, enabled: false, visible: true, openInNewTab: true, inheritGlobalBackground: false, featured: false, autoClick: false, autoClickSeconds: 5, style: { backgroundType: "solid", backgroundColor: "#ffffff", gradientStart: "#ffffff", gradientEnd: "#ffffff", textColor: "#111111", width: "full", height: 56, fontSize: 15, fontWeight: 700, borderRadius: 14, borderColor: "#ffffff", borderWidth: 0, shadow: 0, glow: 0, animation: "none", marginTop: 0, marginBottom: 0 } }] };
    render(<PresellPageView config={config} standalone slug="teste" />);
    expect(screen.queryByRole("link", { name: /Teste/ })).toBeNull();
  });
});
