/**
 * Clique-para-editar na prévia C do editor A/B/C.
 *
 * A prévia marca cada parte clicável com `data-edit-target` (só na prévia,
 * nunca na página pública):
 * - "appearance"        fundo/ao redor → B Aparência (tema/fundo)
 * - "profile:<campo>"   avatar/nome/bio/... → B Perfil, campo certo
 * - "field:<rótulo>"    texto dentro de um bloco → bloco dono, campo certo
 * Bloco sem marca interna cai no `data-block-token` do embrulho, e o que
 * não é nada disso (fundo da página) cai em Aparência.
 */
export type PreviewEditTarget =
  | { kind: "appearance"; field: string }
  | { kind: "profile"; field: string }
  | { kind: "token"; token: string; field?: string };

/** Rótulo do campo no inspector para cada parte do perfil clicada. */
export const profileFieldLabels: Record<string, string> = {
  avatar: "Enviar foto",
  name: "Nome exibido",
  bio: "Bio",
  handle: "Handle",
  subtitle: "Subtítulo",
  status: "Status",
  badge: "Selo (texto)",
  verified: "Selo de verificado",
  helper: "Texto auxiliar",
  footer: "Rodapé",
  socials: "Redes sociais",
};

type ClosestLike = {
  closest: (selector: string) => { getAttribute: (name: string) => string | null } | null;
};

export function resolvePreviewEditTarget(target: ClosestLike): PreviewEditTarget {
  const marked = target.closest("[data-edit-target]")?.getAttribute("data-edit-target") ?? "";
  if (marked.startsWith("profile:")) {
    const key = marked.slice("profile:".length);
    return { kind: "profile", field: profileFieldLabels[key] ?? "Nome exibido" };
  }
  const token = target.closest("[data-block-token]")?.getAttribute("data-block-token");
  if (token) {
    return marked.startsWith("field:")
      ? { kind: "token", token, field: marked.slice("field:".length) }
      : { kind: "token", token };
  }
  // Fundo/ao redor da página (sem marca e fora de bloco): tema.
  return { kind: "appearance", field: "Fundo da página" };
}
