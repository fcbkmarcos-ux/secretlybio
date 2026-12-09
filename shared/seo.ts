export const SOCIAL_IMAGE_PATH = "/manus-storage/async-images/HnYIZpooMi8FJtpCLkgHEY/image-1.webp";
const SITE_NAME = "Secret Ly";

export type RouteSeo = {
  title: string;
  description: string;
  keywords: string;
  imageAlt: string;
  imageUrl?: string;
  robots: "index,follow" | "noindex,nofollow";
  status: 200 | 404;
  canonicalPath?: string;
};

const routeSeo: Record<string, RouteSeo> = {
  "/": {
    title: "Secret Ly | Your links. Your space. Your identity.",
    description: "Crie uma página de links com a identidade da sua marca, personalize cada detalhe e compartilhe seu espaço online.",
    keywords: "Secret Ly, página de links, links na bio, criador de páginas, identidade digital",
    imageAlt: "Prévia de uma página Secret Ly para links e identidade digital.",
    imageUrl: SOCIAL_IMAGE_PATH,
    robots: "noindex,nofollow",
    status: 200,
  },
  "/preview": {
    title: "Prévia da sua página | Secret Ly",
    description: "Veja como sua página reúne perfil, links e projetos em uma experiência visual otimizada para dispositivos móveis.",
    keywords: "Secret Ly, prévia de página, links na bio, portfólio mobile",
    imageAlt: "Prévia de uma página Secret Ly para links e projetos.",
    imageUrl: SOCIAL_IMAGE_PATH,
    robots: "noindex,nofollow",
    status: 200,
  },
  "/login": {
    title: "Entrar na sua conta | Secret Ly",
    description: "Entre na Secret Ly para criar, salvar e gerenciar suas páginas de links de qualquer dispositivo.",
    keywords: "Secret Ly, entrar, login, página de links",
    imageAlt: "Secret Ly",
    imageUrl: SOCIAL_IMAGE_PATH,
    robots: "noindex,nofollow",
    status: 200,
  },
  "/editor": {
    title: "Editar sua página online | Secret Ly",
    description: "Edite perfil, conteúdo, imagens, links, aparência e publicação da sua página na Secret Ly.",
    keywords: "Secret Ly, editar página, editor de links",
    imageAlt: "Secret Ly",
    imageUrl: SOCIAL_IMAGE_PATH,
    robots: "noindex,nofollow",
    status: 200,
  },
  "/404": {
    title: "Página não encontrada | Secret Ly",
    description: "A página que você procura não existe ou mudou de endereço. Confira o link e tente novamente.",
    keywords: "Secret Ly, página não encontrada, editor visual, página de links",
    imageAlt: "Secret Ly",
    imageUrl: SOCIAL_IMAGE_PATH,
    robots: "noindex,nofollow",
    status: 404,
  },
};

export function normalizeSeoPath(rawPath: string): string {
  const pathname = new URL(rawPath, "https://pressell.invalid").pathname;
  return pathname === "/" ? "/" : pathname.replace(/\/+$/, "") || "/";
}

export function getPageSeo(rawPath: string): RouteSeo {
  const pathname = normalizeSeoPath(rawPath);
  if (/^\/editor\/[^/]+$/.test(pathname)) return routeSeo["/editor"];
  return routeSeo[pathname] ?? routeSeo["/404"];
}

export const SEO_SITE_NAME = SITE_NAME;
