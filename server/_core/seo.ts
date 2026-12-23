import { getPageSeo, normalizeSeoPath, SOCIAL_IMAGE_PATH, type RouteSeo } from "@shared/seo";
export { getPageSeo, SOCIAL_IMAGE_PATH } from "@shared/seo";
export type PageSeo = RouteSeo;

function escapeAttribute(value: string): string {
  return value.replace(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export function configuredPublicOrigin(): string | undefined {
  const configuredOrigin = process.env.PUBLIC_SITE_ORIGIN?.trim();
  if (!configuredOrigin) return undefined;

  try {
    const url = new URL(configuredOrigin);
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

function absoluteImageUrl(rawImage: string | undefined, origin: string | undefined): string | undefined {
  if (!rawImage) return undefined;
  if (rawImage.startsWith("/manus-storage/") || rawImage.startsWith("/uploads/")) return origin ? new URL(rawImage, origin).toString() : undefined;
  try {
    const url = new URL(rawImage);
    return url.protocol === "https:" && !url.username && !url.password ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Route metadata is injected into the initial document. Absolute first-party URLs require a configured real origin. */
export function renderSeoHead(html: string, rawPath: string, overrides?: Partial<PageSeo>): string {
  const pathname = normalizeSeoPath(rawPath);
  const page = { ...getPageSeo(pathname), ...overrides };
  const origin = configuredPublicOrigin();
  const imageUrl = absoluteImageUrl(page.imageUrl, origin);
  const tags = [
    `<title>${escapeAttribute(page.title)}</title>`,
    `<meta name="description" content="${escapeAttribute(page.description)}" />`,
    `<meta name="keywords" content="${escapeAttribute(page.keywords)}" />`,
    `<meta name="robots" content="${page.robots}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="LinkMach" />`,
    `<meta property="og:title" content="${escapeAttribute(page.title)}" />`,
    `<meta property="og:description" content="${escapeAttribute(page.description)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeAttribute(page.title)}" />`,
    `<meta name="twitter:description" content="${escapeAttribute(page.description)}" />`,
  ];
  if (imageUrl) {
    tags.push(
      `<meta property="og:image" content="${escapeAttribute(imageUrl)}" />`,
      `<meta property="og:image:alt" content="${escapeAttribute(page.imageAlt)}" />`,
      `<meta name="twitter:image" content="${escapeAttribute(imageUrl)}" />`,
      `<meta name="twitter:image:alt" content="${escapeAttribute(page.imageAlt)}" />`,
    );
  }
  if (origin && page.canonicalPath) {
    const canonicalUrl = new URL(page.canonicalPath, origin).toString();
    tags.push(
      `<link rel="canonical" href="${escapeAttribute(canonicalUrl)}" />`,
      `<meta property="og:url" content="${escapeAttribute(canonicalUrl)}" />`,
    );
  }

  const marker = /<!-- SEO_METADATA_START -->[\s\S]*?<!-- SEO_METADATA_END -->/;
  if (!marker.test(html)) throw new Error("SEO metadata markers are missing from client/index.html");
  return html.replace(marker, () => `<!-- SEO_METADATA_START -->\n    ${tags.join("\n    ")}\n    <!-- SEO_METADATA_END -->`);
}

export function renderPublicErrorDocument(title: string, description: string, stylesheetHref: string, status: 403 | 404 | 503 = 404): string {
  const notFound = status === 404;
  const document = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><link rel="stylesheet" href="${escapeAttribute(stylesheetHref)}" /><!-- SEO_METADATA_START --><!-- SEO_METADATA_END --></head><body><main class="public-error"><h1>${escapeAttribute(title)}</h1><p>${escapeAttribute(description)}</p>${notFound ? "<a href=\"/\">Voltar ao LinkMach</a>" : ""}</main></body></html>`;
  return renderSeoHead(document, notFound ? "/404" : "/maintenance", {
    title,
    description,
    keywords: "LinkMach, página não disponível",
    imageAlt: "LinkMach",
    imageUrl: SOCIAL_IMAGE_PATH,
    robots: "noindex,nofollow",
    status: notFound ? 404 : 200,
  });
}
