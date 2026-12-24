import { describe, expect, it } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { COUNTRIES, countryName, formatCountryCodes, parseCountryCodes, searchCountries } from "../shared/countries";
import { createDefaultPresellConfig, presellConfigSchema } from "../shared/presell";
import { PresellPageView } from "../client/src/components/presell/PresellPageView";

describe("seleção visual de países (Proteção)", () => {
  it("lista completa com código único por país", () => {
    expect(COUNTRIES).toHaveLength(249);
    expect(new Set(COUNTRIES.map(c => c.code)).size).toBe(249);
    expect(countryName("BR")).toBe("Brasil");
    expect(countryName("PT")).toBe("Portugal");
  });

  it("busca por nome sem acento e por código", () => {
    expect(searchCountries("brasil").map(c => c.code)).toContain("BR");
    expect(searchCountries("mocambique").map(c => c.code)).toContain("MZ");
    expect(searchCountries("PT").map(c => c.code)).toEqual(["PT"]);
    expect(searchCountries("")).toHaveLength(249);
  });

  it("chips leem e gravam a string de códigos antiga", () => {
    expect(parseCountryCodes("BR, pt,BR")).toEqual(["BR", "PT"]);
    expect(formatCountryCodes(["BR", "PT", "BR"])).toBe("BR, PT");
    expect(parseCountryCodes("")).toEqual([]);
  });

  it("config antiga sem blockRedirectUrl continua válida; redirect novo também", () => {
    const old = createDefaultPresellConfig() as unknown as Record<string, any>;
    delete old.protection.blockRedirectUrl;
    const parsedOld = presellConfigSchema.parse(old);
    expect(parsedOld.protection.blockRedirectUrl).toBe("");

    const next = createDefaultPresellConfig();
    next.protection.blockDestination = "redirect";
    next.protection.blockRedirectUrl = "https://example.com";
    next.protection.allowedCountries = formatCountryCodes(COUNTRIES.map(c => c.code));
    expect(presellConfigSchema.parse(next).protection.blockDestination).toBe("redirect");
  });
});

describe("bio com quebra de linha como digitada", () => {
  it("prévia/pública mantém o Enter da bio mesmo com preserveLineBreaks desligado", () => {
    const config = createDefaultPresellConfig();
    config.profile.name = "secreto free 🎁";
    config.profile.description = "21 aninhos\nClica no botão abaixo e vem";
    config.textStyles.description.preserveLineBreaks = false;
    const html = renderToStaticMarkup(<PresellPageView config={config} standalone slug="testedobot" />);
    expect(html).toContain("white-space:pre-line");
    expect(html).toContain("21 aninhos\nClica no botão abaixo e vem");
  });

  it("bio antiga sem quebra continua igual", () => {
    const config = createDefaultPresellConfig();
    config.profile.name = "secreto free";
    config.profile.description = "21 aninhos";
    const html = renderToStaticMarkup(<PresellPageView config={config} standalone slug="testedobot" />);
    expect(html).toContain("21 aninhos");
  });
});
