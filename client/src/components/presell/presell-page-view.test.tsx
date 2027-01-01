// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createDefaultPresellConfig, createTemplateConfig, type PresellConfig, transformDefaults } from "@shared/presell";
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
    const config: PresellConfig = { ...base, buttons: [{ id: "b1", internalName: "Teste", title: "Teste", description: "", url: "https://example.com", destinationType: "link", telegramUsername: "", emailAddress: "", phoneNumber: "", copyText: "", robotUsername: "", whatsappNumber: "", whatsappMessage: "", checkoutUrl: "", visibleFrom: "any", audience: "all", showFrom: "", showUntil: "", icon: "none", iconMode: "none", iconNetwork: "telegram", iconUrl: "", layout: "line", imageUrl: "", ...transformDefaults("image"), ...transformDefaults("iconImage"), iconPosition: "left", cardBlur: 0, enabled: false, visible: true, openInNewTab: true, inheritGlobalBackground: false, featured: false, autoClick: false, autoClickSeconds: 5, style: { backgroundType: "solid", backgroundColor: "#ffffff", gradientStart: "#ffffff", gradientEnd: "#ffffff", textColor: "#111111", width: "full", height: 56, fontSize: 15, fontWeight: 700, borderRadius: 14, borderColor: "#ffffff", borderWidth: 0, shadow: 0, glow: 0, animation: "none", marginTop: 0, marginBottom: 0 } }] };
    render(<PresellPageView config={config} standalone slug="teste" />);
    expect(screen.queryByRole("link", { name: /Teste/ })).toBeNull();
  });
});

describe("QA 2026-12-31: destaque, selos e prévia", () => {
  function configWithHighlight(patch: Record<string, unknown> = {}): PresellConfig {
    const base = createTemplateConfig("infoproduct");
    const highlight = { ...base.highlights[0], id: "h1", title: "previas", description: "veja tudo aqui", imageUrl: "https://example.com/foto.jpg", enabled: true, visible: true, blurred: false, imageZoom: 0.7, imagePositionX: 90, ...patch } as PresellConfig["highlights"][number];
    return { ...base, highlights: [highlight], blockOrder: ["highlight:h1"] };
  }

  it("sem ofuscar: foto preenche o card (zoom < 1 não encolhe), título dentro do card", () => {
    const { container } = render(<PresellPageView config={configWithHighlight()} standalone preview />);
    const media = container.querySelector(".pv-hero-media-open");
    expect(media).toBeTruthy();
    const img = media!.querySelector("img") as HTMLImageElement;
    expect(img.style.transform).toContain("scale(1)");
    expect(img.style.transform).not.toContain("translate");
    expect(media!.querySelector(".pv-hero-open-copy strong")?.textContent).toBe("previas");
    expect(container.querySelector(".pv-hero-copy")).toBeNull();
  });

  it("formato Largo vale: proporção 16/9 em vez da altura salva", () => {
    const { container } = render(<PresellPageView config={configWithHighlight({ shape: "wide", cardHeight: 480 })} standalone preview />);
    const media = container.querySelector(".pv-hero-media-open") as HTMLElement;
    expect(media.style.aspectRatio).toBe("16 / 9");
  });

  it("selo de verificado com cor clara tem check escuro legível", async () => {
    const { readableOn } = await import("./PresellPageView");
    expect(readableOn("#ffffff")).toBe("#111111");
    expect(readableOn("#111111")).toBe("#ffffff");
    const base = configWithHighlight();
    const config: PresellConfig = { ...base, profile: { ...base.profile, name: "dex", showVerified: true }, appearance: { ...base.appearance, verifiedColor: "#ffffff" } };
    const { container } = render(<PresellPageView config={config} standalone preview />);
    const badge = container.querySelector(".pv-verified") as HTMLElement;
    expect(badge.textContent).toBe("✓");
    expect(["#111111", "rgb(17, 17, 17)"]).toContain(badge.style.color);
  });

  it("destaque oculto na prévia vira aviso clicável, não contorno vazio", () => {
    const { container } = render(<PresellPageView config={configWithHighlight({ enabled: false })} standalone preview selectedToken="highlight:h1" />);
    expect(container.querySelector(".pv-hidden-placeholder")?.textContent).toContain("oculto");
    expect(container.querySelector(".pv-hero")).toBeNull();
  });

  it("botão Card sem foto mostra área do card na prévia pedindo a foto", () => {
    const base = createTemplateConfig("profile");
    const button = { ...base.buttons[0], id: "b1", title: "seu acesso aqui", url: "https://t.me/exemplo", layout: "card" as const, imageUrl: "", enabled: true, visible: true };
    const config: PresellConfig = { ...base, buttons: [button], blockOrder: ["button:b1"] };
    const { container } = render(<PresellPageView config={config} standalone preview />);
    expect(container.querySelector(".pv-button-card-empty")?.textContent).toContain("Envie uma foto");
  });
});

describe("layout compacto: botão principal + destaque (2027-01-01)", () => {
  function simpleConfig(patch: Record<string, unknown> = {}): PresellConfig {
    const base = createTemplateConfig("infoproduct");
    const button = { ...base.buttons[0], id: "b1", title: "ENTRAR NO GRUPINHO FREE", url: "https://t.me/exemplo", enabled: true, visible: true };
    const highlight = { ...base.highlights[0], id: "h1", title: "Destaques", description: "veja tudo aqui", imageUrl: "https://example.com/foto.jpg", enabled: true, visible: true, blurred: true, shape: "card" as const, cardHeight: 480, ...patch } as PresellConfig["highlights"][number];
    return { ...base, buttons: [button], highlights: [highlight], blocks: [], blockOrder: ["button:b1", "highlight:h1"] };
  }

  it("fator 0,70 sobre a altura configurada, com teto responsivo, sem reescrever o config", async () => {
    const { compactHighlightHeight, HIGHLIGHT_COMPACT_FACTOR, isCompactPresellLayout } = await import("./PresellPageView");
    expect(HIGHLIGHT_COMPACT_FACTOR).toBe(0.7);
    expect(compactHighlightHeight(480)).toEqual({ height: "336px", maxHeight: "52dvh" });
    expect(compactHighlightHeight(undefined)).toEqual({ height: "336px", maxHeight: "52dvh" });
    expect(compactHighlightHeight(900)).toEqual({ height: "630px", maxHeight: "52dvh" });
    const config = simpleConfig();
    expect(isCompactPresellLayout(config)).toBe(true);
    const { container } = render(<PresellPageView config={config} standalone preview />);
    expect(container.querySelector(".pv-layout-compact")).toBeTruthy();
    const media = container.querySelector(".pv-hero-media-locked") as HTMLElement;
    expect(media.style.height).toBe("336px");
    expect(media.style.maxHeight).toBe("52dvh");
    // Config salvo intacto: a altura configurada continua 480.
    expect(config.highlights[0].cardHeight).toBe(480);
    // Botão principal preservado e antes do destaque.
    const button = screen.getByRole("link", { name: /ENTRAR NO GRUPINHO FREE/ });
    const hero = container.querySelector(".pv-hero-compact") as HTMLElement;
    expect(button.compareDocumentPosition(hero) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("página com mais elementos não entra no compacto (sem surpreender outras páginas)", async () => {
    const { isCompactPresellLayout } = await import("./PresellPageView");
    const base = simpleConfig();
    const twoHighlights: PresellConfig = { ...base, highlights: [base.highlights[0], { ...base.highlights[0], id: "h2" }], blockOrder: ["button:b1", "highlight:h1", "highlight:h2"] };
    expect(isCompactPresellLayout(twoHighlights)).toBe(false);
    const { container } = render(<PresellPageView config={twoHighlights} standalone preview />);
    expect(container.querySelector(".pv-layout-compact")).toBeNull();
    const media = container.querySelector(".pv-hero-media-locked") as HTMLElement;
    expect(media.style.height).toBe("480px");
  });

  it("formato Quadrado no compacto fica mais estreito e centralizado", () => {
    const { container } = render(<PresellPageView config={simpleConfig({ shape: "square" })} standalone preview />);
    const hero = container.querySelector(".pv-hero-compact") as HTMLElement;
    expect(hero.style.width).toBe("84%");
    const media = container.querySelector(".pv-hero-media-locked") as HTMLElement;
    expect(media.style.aspectRatio).toBe("1 / 1");
  });
});

describe("borrar foto de perfil + opacidade", () => {
  function avatarConfig(avatarPatch: Partial<PresellConfig["profile"]["avatar"]>): PresellConfig {
    const config = createDefaultPresellConfig();
    config.profile.name = "grupinho free";
    config.profile.avatar = { ...config.profile.avatar, url: "https://example.com/perfil.jpg", ...avatarPatch };
    return config;
  }

  it("defaults: sem borrão, intensidade 70, opacidade 100; config antigo sem os campos abre igual", async () => {
    const { presellConfigSchema } = await import("@shared/presell");
    const config = createDefaultPresellConfig();
    expect(config.profile.avatar.blurred).toBe(false);
    expect(config.profile.avatar.blurIntensity).toBe(70);
    expect(config.profile.avatar.opacity).toBe(100);
    const legacy = JSON.parse(JSON.stringify(config)) as Record<string, unknown>;
    const legacyAvatar = (legacy.profile as Record<string, unknown>).avatar as Record<string, unknown>;
    delete legacyAvatar.blurred;
    delete legacyAvatar.blurIntensity;
    delete legacyAvatar.opacity;
    const parsed = presellConfigSchema.parse(legacy);
    expect(parsed.profile.avatar.blurred).toBe(false);
    expect(parsed.profile.avatar.blurIntensity).toBe(70);
    expect(parsed.profile.avatar.opacity).toBe(100);
  });

  it("ligado: foto borrada na intensidade e com a opacidade escolhida", () => {
    const { container } = render(<PresellPageView config={avatarConfig({ blurred: true, blurIntensity: 50, opacity: 40 })} standalone preview />);
    const img = container.querySelector(".pv-avatar-image") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.style.filter).toContain("blur(10px)");
    expect(img.style.opacity).toBe("0.4");
    // Iniciais não vazam por trás da foto com opacidade baixa.
    const fallback = container.querySelector(".pv-avatar-fallback") as HTMLElement;
    expect(fallback.style.visibility).toBe("hidden");
    // Clique na prévia continua marcando o perfil/foto.
    const area = container.querySelector(".pv-avatar-area") as HTMLElement;
    expect(area.dataset.editTarget).toBe("profile:avatar");
  });

  it("desligado: sem filtro e opacidade cheia, como antes", () => {
    const { container } = render(<PresellPageView config={avatarConfig({ blurred: false, blurIntensity: 90, opacity: 100 })} standalone slug="teste" />);
    const img = container.querySelector(".pv-avatar-image") as HTMLImageElement;
    expect(img.style.filter).toBe("");
    expect(img.style.opacity).toBe("1");
  });
});
