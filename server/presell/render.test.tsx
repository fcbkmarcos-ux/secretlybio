import { afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createDefaultPresellConfig, migrateLegacyPresellConfig, presellConfigSchema } from "../../shared/presell";
import { getPageSeo, renderSeoHead } from "../_core/seo";
import { publicMetadata } from "./publicRoute";
import { PresellPageView } from "../../client/src/components/presell/PresellPageView";

const previousOrigin = process.env.PUBLIC_SITE_ORIGIN;
afterEach(() => {
  if (previousOrigin === undefined) delete process.env.PUBLIC_SITE_ORIGIN;
  else process.env.PUBLIC_SITE_ORIGIN = previousOrigin;
});

describe("Secret Ly page configuration", () => {
  it("parses current defaults with isolated global-font inheritance", () => {
    const config = presellConfigSchema.parse(createDefaultPresellConfig());
    expect(config.textStyles.name.inheritGlobalFont).toBe(true);
    expect(config.textStyles.name.inheritGlobalColor).toBe(true);
    expect(config.textStyles.description.inheritGlobalColor).toBe(false);
  });

  it("preserves explicit values from old text styles when new inheritance flags are absent", () => {
    const oldConfig = JSON.parse(JSON.stringify(createDefaultPresellConfig())) as Record<string, any>;
    delete oldConfig.textStyles.name.inheritGlobalColor;
    delete oldConfig.textStyles.name.inheritGlobalFont;
    oldConfig.textStyles.name.color = "#aabbcc";
    oldConfig.textStyles.name.fontFamily = "serif";
    const parsed = presellConfigSchema.parse(oldConfig);
    expect(parsed.textStyles.name).toMatchObject({ color: "#aabbcc", fontFamily: "serif", inheritGlobalColor: false, inheritGlobalFont: false });
  });

  it("migrates legacy text without preserving inline Base64 images or unsafe button URLs", () => {
    const config = migrateLegacyPresellConfig({
      name: "Marcos", handle: "@marcos", bio: "Designer", avatar: "data:image/png;base64,AAAA",
      ctaText: "Abrir", ctaUrl: "javascript:alert(1)",
    });
    expect(config.profile.name).toBe("Marcos");
    expect(config.profile.avatar.url).toBe("");
    expect(config.buttons[0]?.url).toBe("");
    expect(config.buttons[0]?.enabled).toBe(false);
  });

  it("fills professional highlight framing defaults when migrating old data", () => {
    const config = migrateLegacyPresellConfig({ highlights: [{ id: "old", title: "Antigo", image: "/manus-storage/original.jpg" }] });
    expect(config.highlights[0]).toMatchObject({ imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill", customAspectRatio: 1.5 });
  });

  it("renders persisted highlight framing parameters for the public page", () => {
    const config = migrateLegacyPresellConfig({ highlights: [{ id: "frame", title: "Enquadramento" }] });
    config.highlights[0] = { ...config.highlights[0]!, enabled: true, visible: true, imageUrl: "/manus-storage/original.jpg", aspectRatio: "9:16", imagePositionX: 22, imagePositionY: 78, imageZoom: 2.5, imageRotation: 90, imageFlipX: true, imageFlipY: false, imageFitMode: "fit", customAspectRatio: 1.2 };
    const html = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true }));
    // LinkMach: o 1º destaque é o card principal largo (Stan); o
    // enquadramento salvo (posição/zoom/rotação/ajuste) continua aplicado.
    expect(html).toContain("pv-hero");
    expect(html).toContain("scale(2.5) rotate(90deg) scaleX(-1)");
    expect(html).toContain("object-fit:contain");
  });

  it("opens highlight images instantly: eager preload and lightbox button instead of a direct Instagram link", () => {
    const config = migrateLegacyPresellConfig({ highlights: [{ id: "instant", title: "Conversa estranha" }] });
    config.highlights[0] = { ...config.highlights[0]!, enabled: true, visible: true, imageUrl: "https://secretlybio.vercel.app/images/flagras00/reel-conversa.jpg", destination: "https://www.instagram.com/reel/ABC123/" };
    const html = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true }));
    // A capa é pré-carregada junto com a página, então o clique abre na hora.
    expect(html).toContain('loading="eager"');
    expect(html).toContain('fetchPriority="high"');
    expect(html).toContain('<link rel="preload" as="image"');
    // O destaque virou botão que abre a imagem em tela cheia; o destino do
    // reel vai num atributo de dados (não como link clicável) para o script
    // da tela cheia da página estática montar o botão "Ver reel no Instagram".
    expect(html).toContain('data-analytics-event="highlight_click"');
    expect(html).toContain('data-destination="https://www.instagram.com/reel/ABC123/"');
    expect(html).not.toContain('href="https://www.instagram.com/reel/ABC123/"');
    expect(html).not.toContain('class="pv-lightbox"');
  });

  it("mostra o formulário de lead na prévia do editor sem apontar o envio para o servidor", () => {
    const config = createDefaultPresellConfig();
    config.leadCapture.enabled = true;
    const previewHtml = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true, preview: true }));
    expect(previewHtml).toContain("Quero receber");
    expect(previewHtml).not.toContain('action="/api/leads/submit"');
    // Sem prévia e sem slug, o formulário continua fora da página.
    const noLeadHtml = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true }));
    expect(noLeadHtml).not.toContain("Quero receber");
  });

  it("rejects remote HTTP image URLs and invalid action protocols", () => {
    const config = JSON.parse(JSON.stringify(createDefaultPresellConfig())) as Record<string, any>;
    config.appearance.backgroundType = "image";
    config.appearance.backgroundImageUrl = "http://unsafe.example/photo.jpg";
    expect(() => presellConfigSchema.parse(config)).toThrow();

    const legacy = migrateLegacyPresellConfig({ ctaText: "Teste", ctaUrl: "https://example.com" });
    legacy.buttons[0]!.url = "javascript:alert(1)";
    expect(() => presellConfigSchema.parse(legacy)).toThrow();
  });

  it("renders actions only for safe URLs and uses the global font variable", () => {
    const config = migrateLegacyPresellConfig({ ctaText: "Não deve virar link", ctaUrl: "https://example.com" });
    config.buttons[0]!.url = "javascript:alert(1)";
    const html = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true }));
    expect(html).not.toContain("Não deve virar link");
    expect(html).toContain("var(--pv-global-font-family)");
  });


  it("renders Orion button and header appearance options", () => {
    const config = migrateLegacyPresellConfig({ name: "Teste", ctaText: "Entrar", ctaUrl: "https://example.com" });
    Object.assign(config.appearance, {
      headerLayout: "name-on-photo", buttonFill: "glass", buttonBorderStyle: "torn",
      buttonShadowLevel: "hard", buttonCornerRadius: 22, buttonSize: "large", buttonTextAlign: "left",
    });
    config.profile.avatar.shape = "arch";
    const html = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true }));
    expect(html).toContain("pv-header-name-on-photo");
    expect(html).toContain("pv-avatar-shape-arch");
    expect(html).toContain("pv-button-fill-glass");
    expect(html).toContain("pv-button-border-torn");
    expect(html).toContain("pv-button-text-left");
    expect(html).toContain("border-radius:22px");
    expect(html).toContain("clip-path:polygon");
  });

  it("keeps the badge independently visible when the avatar and status are hidden", () => {
    const config = createDefaultPresellConfig();
    config.profile.badge = "Criadora";
    config.profile.visibility.avatar = false;
    config.profile.visibility.status = false;
    config.profile.visibility.badge = true;
    config.layout.sectionVisibility.status = false;
    const html = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true }));
    expect(html).toContain("Criadora");
    expect(html).toContain('aria-label="Selo do perfil"');
    expect(html).not.toContain('class="pv-avatar-area"');
  });
});

describe("public page metadata", () => {
  it("does not expose hidden profile content and keeps generated title/description useful", () => {
    const config = createDefaultPresellConfig();
    config.profile.name = "NOME PRIVADO DE TESTE";
    config.profile.description = "BIO PRIVADA DE TESTE";
    config.profile.handle = "@handle_privado_teste";
    config.profile.visibility.name = false;
    config.profile.visibility.description = false;
    config.profile.visibility.handle = false;
    config.profile.avatar.url = "/manus-storage/avatar.webp";
    const metadata = publicMetadata({ slug: "perfil-demo", publishedConfig: config });
    expect(metadata.title?.length).toBeGreaterThanOrEqual(30);
    expect(metadata.title?.length).toBeLessThanOrEqual(60);
    expect(metadata.description?.length).toBeGreaterThanOrEqual(50);
    expect(metadata.description?.length).toBeLessThanOrEqual(160);
    expect(metadata.title).not.toContain("NOME PRIVADO DE TESTE");
    expect(metadata.description).not.toContain("BIO PRIVADA DE TESTE");
    expect(metadata.keywords).not.toContain("handle_privado_teste");
    expect(metadata.robots).toBe("index,follow");
    const publicHtml = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true }));
    expect(publicHtml).toContain("<h1");
    expect(publicHtml).toContain("Página de apresentação");
    expect(publicHtml).not.toContain("NOME PRIVADO DE TESTE");
    expect(publicHtml).toContain('alt="Foto de perfil"');
  });

  it("renders a semantic heading for a visible link collection", () => {
    const config = migrateLegacyPresellConfig({ ctaText: "Fale comigo", ctaUrl: "https://example.com" });
    config.buttons[0]!.enabled = true;
    config.buttons[0]!.visible = true;
    const html = renderToStaticMarkup(createElement(PresellPageView, { config, standalone: true }));
    expect(html).toContain("<h2");
    expect(html).toContain("LINKS");
  });
});

describe("route SEO metadata", () => {
  it.each(["/", "/preview", "/login", "/editor/page-123", "/404"])("defines useful SEO lengths and share artwork for %s", path => {
    const metadata = getPageSeo(path);
    expect(metadata.title.length).toBeGreaterThanOrEqual(30);
    expect(metadata.title.length).toBeLessThanOrEqual(60);
    expect(metadata.description.length).toBeGreaterThanOrEqual(50);
    expect(metadata.description.length).toBeLessThanOrEqual(160);
    expect(metadata.imageUrl).toBeTruthy();
  });

  it("marks private routes and unknown routes correctly", () => {
    expect(getPageSeo("/editor/123").robots).toBe("noindex,nofollow");
    expect(getPageSeo("/broken").status).toBe(404);
  });

  it("does not emit a guessed absolute image URL when no public origin is configured", () => {
    delete process.env.PUBLIC_SITE_ORIGIN;
    const html = renderSeoHead("<html><head><!-- SEO_METADATA_START --><!-- SEO_METADATA_END --></head></html>", "/p/demo", {
      title: "Portfólio de Marcos | Secret Ly", description: "Veja os projetos de Marcos, links selecionados e formas de contato em sua página de apresentação.",
      keywords: "portfólio, página de apresentação", imageAlt: "Portfólio de Marcos", imageUrl: "/manus-storage/portfolio.webp",
      canonicalPath: "/p/demo", robots: "index,follow", status: 200,
    });
    expect(html).not.toContain("property=\"og:image\"");
    expect(html).not.toContain("rel=\"canonical\"");
  });

  it("emits absolute share image and canonical only from an explicit HTTPS origin", () => {
    process.env.PUBLIC_SITE_ORIGIN = "https://pressell.example";
    const html = renderSeoHead("<html><head><!-- SEO_METADATA_START --><!-- SEO_METADATA_END --></head></html>", "/p/demo", {
      title: "Portfólio de Marcos | Secret Ly", description: "Veja os projetos de Marcos, links selecionados e formas de contato em sua página de apresentação.",
      keywords: "portfólio, página de apresentação", imageAlt: "Portfólio de Marcos", imageUrl: "/manus-storage/portfolio.webp",
      canonicalPath: "/p/demo", robots: "index,follow", status: 200,
    });
    expect(html).toContain("https://pressell.example/manus-storage/portfolio.webp");
    expect(html).toContain("https://pressell.example/p/demo");
  });
});
