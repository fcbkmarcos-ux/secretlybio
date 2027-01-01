import { describe, expect, it } from "vitest";
import { resolvePreviewEditTarget } from "./preview-edit-target";

/** Elemento falso: responde closest() a partir de um mapa seletor→atributos. */
function fakeTarget(map: Record<string, Record<string, string>>) {
  return {
    closest: (selector: string) => {
      const attrs = map[selector];
      return attrs ? { getAttribute: (name: string) => attrs[name] ?? null } : null;
    },
  };
}

describe("resolvePreviewEditTarget (clique na prévia C)", () => {
  it("fundo/ao redor abre Aparência no Fundo da página", () => {
    expect(resolvePreviewEditTarget(fakeTarget({
      "[data-edit-target]": { "data-edit-target": "appearance" },
    }))).toEqual({ kind: "appearance", field: "Fundo da página" });
    // Sem marca nenhuma e fora de bloco também é fundo.
    expect(resolvePreviewEditTarget(fakeTarget({})))
      .toEqual({ kind: "appearance", field: "Fundo da página" });
  });

  it("partes do perfil abrem o Perfil no campo certo", () => {
    const cases: Array<[string, string]> = [
      ["profile:avatar", "Enviar foto"],
      ["profile:name", "Nome exibido"],
      ["profile:bio", "Bio"],
      ["profile:handle", "Handle"],
      ["profile:subtitle", "Subtítulo"],
      ["profile:status", "Status"],
      ["profile:badge", "Selo (texto)"],
      ["profile:verified", "Selo de verificado"],
      ["profile:helper", "Texto auxiliar"],
      ["profile:footer", "Rodapé"],
      ["profile:socials", "Redes sociais"],
    ];
    for (const [mark, field] of cases) {
      expect(resolvePreviewEditTarget(fakeTarget({
        "[data-edit-target]": { "data-edit-target": mark },
      }))).toEqual({ kind: "profile", field });
    }
  });

  it("texto dentro do bloco abre o bloco dono no campo do texto", () => {
    expect(resolvePreviewEditTarget(fakeTarget({
      "[data-edit-target]": { "data-edit-target": "field:Texto do botão" },
      "[data-block-token]": { "data-block-token": "button:abc" },
    }))).toEqual({ kind: "token", token: "button:abc", field: "Texto do botão" });
    expect(resolvePreviewEditTarget(fakeTarget({
      "[data-edit-target]": { "data-edit-target": "field:Texto do cadeado" },
      "[data-block-token]": { "data-block-token": "highlight:xyz" },
    }))).toEqual({ kind: "token", token: "highlight:xyz", field: "Texto do cadeado" });
  });

  it("clique no bloco fora do texto não cai no fundo (marca appearance é do main)", () => {
    expect(resolvePreviewEditTarget(fakeTarget({
      "[data-edit-target]": { "data-edit-target": "appearance" },
      "[data-block-token]": { "data-block-token": "button:abc" },
    }))).toEqual({ kind: "token", token: "button:abc" });
  });

  it("bloco sem marca interna seleciona o bloco (comportamento de sempre)", () => {
    expect(resolvePreviewEditTarget(fakeTarget({
      "[data-block-token]": { "data-block-token": "block:1" },
    }))).toEqual({ kind: "token", token: "block:1" });
  });
});
