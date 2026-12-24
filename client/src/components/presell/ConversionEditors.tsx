import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import type { PresellConfig } from "@shared/presell";
import { countryName, formatCountryCodes, parseCountryCodes, searchCountries } from "@shared/countries";
import type { ConfigSetter } from "./editor-utils";
import { ColorField, Field, Group, SelectField, Toggle } from "./EditorControls";

/**
 * Conversão: captura de lead, teste A/B do botão principal e SEO por
 * página. Tudo é parte da configuração da presell (rascunho/publicado),
 * então só vai ao ar quando a página é publicada.
 */

export function LeadCaptureEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const capture = config.leadCapture;
  const update = <K extends keyof typeof capture>(key: K, value: (typeof capture)[K]) =>
    setConfig(prev => ({ ...prev, leadCapture: { ...prev.leadCapture, [key]: value } }));
  return <Group title="Captura de lead" description="Nome + WhatsApp na página pública. Os contatos aparecem em Leads.">
    <Toggle label="Ativar captura de lead" checked={capture.enabled} onChange={enabled => update("enabled", enabled)} help="Desligado, a página pública não mostra o formulário." />
    <div className="editor-fields-grid">
      <Field label="Título do formulário" value={capture.title} maxLength={240} onChange={value => update("title", value)} />
      <Field label="Texto de apoio" value={capture.subtitle} maxLength={400} multiline onChange={value => update("subtitle", value)} />
      <Field label="Texto do botão" value={capture.buttonLabel} maxLength={80} onChange={value => update("buttonLabel", value)} />
      <Field label="Mensagem de confirmação" value={capture.successMessage} maxLength={240} onChange={value => update("successMessage", value)} />
    </div>
  </Group>;
}

export function AbTestEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const ab = config.abTest;
  const update = <K extends keyof typeof ab>(key: K, value: (typeof ab)[K]) =>
    setConfig(prev => ({ ...prev, abTest: { ...prev.abTest, [key]: value } }));
  const mainButton = config.buttons.find(item => item.enabled && item.visible);
  return <Group title="Teste A/B do botão principal" description="Duas versões do botão principal, 50/50. O painel mostra qual converte mais.">
    <Toggle label="Ativar teste A/B" checked={ab.enabled} onChange={enabled => update("enabled", enabled)} help="Desligado, todos os visitantes veem a variante A (o botão como está)." />
    <p className="field-help">Variante A (atual): {mainButton ? `“${mainButton.title}”` : "nenhum botão ativo — ative um botão para testar."}</p>
    <div className="editor-fields-grid">
      <Field label="Título da variante B" value={ab.variantBTitle} maxLength={240} placeholder="Ex.: Quero garantir o meu" onChange={value => update("variantBTitle", value)} help="Sem título, o teste não distribui a variante B." />
      <ColorField label="Cor de fundo da variante B" value={ab.variantBBackgroundColor} onChange={value => update("variantBBackgroundColor", value)} />
      <ColorField label="Cor do texto da variante B" value={ab.variantBTextColor} onChange={value => update("variantBTextColor", value)} />
    </div>
  </Group>;
}

export function SeoEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const seo = config.seo;
  const update = <K extends keyof typeof seo>(key: K, value: (typeof seo)[K]) =>
    setConfig(prev => ({ ...prev, seo: { ...prev.seo, [key]: value } }));
  return <Group title="SEO desta página" description="Título e imagem ao compartilhar o link. Vazio, usa o perfil.">
    <div className="editor-fields-grid">
      <Field label="Título da página" value={seo.title} maxLength={160} placeholder="Ex.: Maria Silva | Links e projetos" onChange={value => update("title", value)} help="Aparece na aba do navegador e no compartilhamento." />
      <Field label="Descrição" value={seo.description} maxLength={300} multiline placeholder="Ex.: Conheça meus projetos e fale comigo no WhatsApp." onChange={value => update("description", value)} help="Texto do cartão de compartilhamento (WhatsApp, Instagram, Google)." />
      <Field label="Imagem de compartilhamento (URL HTTPS)" value={seo.imageUrl} maxLength={2048} placeholder="https://…/imagem.jpg" onChange={value => update("imageUrl", value)} help="Vazia, usa a foto de perfil ou o primeiro destaque com imagem." />
      <Field label="Favicon (URL HTTPS)" value={seo.faviconUrl} maxLength={2048} placeholder="https://…/favicon.png" onChange={value => update("faviconUrl", value)} />
      <Field label="Pixel do LinkMach" value={seo.pixelId} maxLength={80} onChange={value => update("pixelId", value.trim())} help="Identificador do pixel próprio da página." />
      <Field label="Google Analytics (G-...)" value={seo.gaId} maxLength={40} onChange={value => update("gaId", value.trim())} />
      <Field label="Meta Pixel" value={seo.metaPixelId} maxLength={40} placeholder="123456789012345" onChange={value => update("metaPixelId", value.replace(/\D/g, ""))} help="ID do pixel da Meta. Os eventos de visualização e clique vão para ele." />
      <Field label="TikTok Pixel" value={seo.tiktokPixelId} maxLength={80} placeholder="CXXXXXXXXXXXXXXXXXXX" onChange={value => update("tiktokPixelId", value.replace(/[^A-Za-z0-9]/g, ""))} help="ID do pixel do TikTok." />
    </div>
    <Toggle label="Esconder dos buscadores (noindex)" checked={seo.noindex} onChange={value => update("noindex", value)} />
  </Group>;
}

const COUNTRY_SHORTCUTS: Array<[string, string]> = [
  ["Língua portuguesa", "BR, PT, AO, MZ, CV, GW, ST, TL"],
  ["América do Sul", "AR, BO, BR, CL, CO, EC, GY, PY, PE, SR, UY, VE"],
  ["América do Norte e Central", "CA, US, MX, GT, BZ, HN, SV, NI, CR, PA, CU, DO, HT, JM, BS, TT"],
  ["Europa", "PT, ES, FR, DE, IT, GB, IE, NL, BE, CH, AT, PL, SE, NO, DK, FI, GR, CZ, HU, RO, BG, HR, SK, SI, LT, LV, EE, LU, MT, CY"],
  ["África", "AO, MZ, ZA, NG, KE, EG, MA, DZ, TN, GH, CI, CM, SN, TZ, UG, ET"],
  ["Ásia", "JP, KR, CN, IN, ID, PH, VN, TH, MY, SG, AE, SA, IL, TR, PK, BD"],
  ["Oceania", "AU, NZ, PG, FJ, SB, VU, NC, PF, WS, TO, KI, FM, MH, PW, NR, TV"],
];

/** Seleção visual de países (Orion): busca, chips dos escolhidos e lista
 * país a país. Por baixo continua a string de códigos que o servidor lê. */
function CountryPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const selected = parseCountryCodes(value);
  const toggle = (code: string) =>
    onChange(formatCountryCodes(selected.includes(code) ? selected.filter(c => c !== code) : [...selected, code]));
  const results = searchCountries(query);
  return <div className="country-picker">
    <span className="country-picker-label">Países</span>
    <div className="country-chips">
      {selected.map(code => <span key={code} className="country-chip">{countryName(code)}
        <button type="button" aria-label={`Remover ${countryName(code)}`} onClick={() => toggle(code)}><X size={13} /></button>
      </span>)}
      <label className="country-search"><Search size={15} />
        <input value={query} placeholder="Buscar país" aria-label="Buscar país"
          onFocus={() => setOpen(true)} onChange={e => { setQuery(e.target.value); setOpen(true); }} />
      </label>
    </div>
    {open && <div className="country-list" role="listbox" aria-label="Países">
      {results.map(country => {
        const active = selected.includes(country.code);
        return <button key={country.code} type="button" role="option" aria-selected={active}
          className={active ? "country-option selected" : "country-option"} onClick={() => toggle(country.code)}>
          <span>{country.name}</span>{active && <Check size={15} />}
        </button>;
      })}
      {results.length === 0 && <p className="country-empty">Nenhum país encontrado.</p>}
    </div>}
    <small className="field-help">{selected.length === 0 ? "Nenhum país escolhido ainda." : `${selected.length} ${selected.length === 1 ? "país escolhido" : "países escolhidos"}.`}</small>
  </div>;
}

export function ProtectionEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const p = config.protection;
  const update = <K extends keyof typeof p>(key: K, value: (typeof p)[K]) =>
    setConfig(prev => ({ ...prev, protection: { ...prev.protection, [key]: value } }));
  const setPassword = async (value: string) => {
    if (!value) return update("passwordHash", "");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    update("passwordHash", [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join(""));
  };
  return <Group title="Proteção da página" description="Quem pode encontrar e abrir a sua página.">
    <Toggle label="Pedir confirmação de idade (+18)" checked={p.ageGate} onChange={v => update("ageGate", v)} />
    <div className="editor-fields-grid">
      <Field label={p.passwordHash ? "Senha ativa — digite para trocar, vazio remove" : "Senha da página (opcional)"} type="password" value="" maxLength={128} onChange={v => void setPassword(v)} help="Guardada só como hash; quem abre digita a senha." />
      <SelectField label="Filtro de robô" value={p.botFilter} options={[
        { value: "off", label: "Desligado" },
        { value: "light", label: "Básico: barra robô e acesso de servidor, sem tela extra" },
        { value: "normal", label: "Intermediário: pede uma prova rápida a quem parece robô" },
        { value: "strict", label: "Avançado: todo visitante prova que é uma pessoa" },
      ]} onChange={v => update("botFilter", v)} />
      <SelectField label="Quando for robô" value={p.botDestination} options={[
        { value: "not-found", label: "Mostrar página não encontrada" },
        { value: "block-page", label: "Mostrar página de bloqueio" },
      ]} onChange={v => update("botDestination", v)} />
      <Field label="Expira em" type="datetime-local" value={p.expiresAt} onChange={v => update("expiresAt", v)} />
    </div>
    <p className="field-help">A prova dura menos de um segundo e aparece uma vez a cada 12 horas. A prévia de link continua funcionando.</p>
    <Toggle label="Filtro por país" checked={p.countryFilterEnabled} onChange={v => update("countryFilterEnabled", v)} />
    {p.countryFilterEnabled && <>
      <div className="country-mode" role="group" aria-label="Quem pode entrar">
        <span>Quem pode entrar</span>
        <div>
          <button type="button" className={p.countryMode === "allow" ? "selected" : ""} aria-pressed={p.countryMode === "allow"} onClick={() => update("countryMode", "allow")}>Só estes países</button>
          <button type="button" className={p.countryMode === "block" ? "selected" : ""} aria-pressed={p.countryMode === "block"} onClick={() => update("countryMode", "block")}>Todos, menos estes</button>
        </div>
      </div>
      <CountryPicker value={p.countryMode === "allow" ? p.allowedCountries : p.blockedCountries}
        onChange={v => update(p.countryMode === "allow" ? "allowedCountries" : "blockedCountries", v)} />
      <div className="editor-fields-grid">
        <SelectField label="Quem for de outro país" value={p.blockDestination} options={[
          { value: "block-page", label: "Mostrar outra página" },
          { value: "redirect", label: "Mandar para outro endereço" },
          { value: "not-found", label: "Bloquear" },
        ]} onChange={v => update("blockDestination", v)} />
        {p.blockDestination === "redirect" && <Field label="Endereço" value={p.blockRedirectUrl} maxLength={2048} placeholder="https://…" onChange={v => update("blockRedirectUrl", v.trim())} help="Quem for de outro país vai para este endereço." />}
      </div>
      <div className="country-shortcuts" role="group" aria-label="Atalhos de países">
        {COUNTRY_SHORTCUTS.map(([label, codes]) => <button key={label} type="button" className="subtle-action" onClick={() => update(p.countryMode === "allow" ? "allowedCountries" : "blockedCountries", codes)}>{label}</button>)}
      </div>
      <Toggle label="Conferir também o idioma do navegador" checked={p.checkBrowserLanguage} onChange={v => update("checkBrowserLanguage", v)} help="Idioma incompatível com os países escolhidos também cai no bloqueio." />
    </>}
    <Toggle label="Horário de funcionamento" checked={p.scheduleEnabled} onChange={v => update("scheduleEnabled", v)} />
    {p.scheduleEnabled && <div className="editor-fields-grid">
      <Field label="Dias (0=dom … 6=sáb)" value={p.scheduleDays} maxLength={40} onChange={v => update("scheduleDays", v)} />
      <Field label="Abre às" type="time" value={p.scheduleStart} onChange={v => update("scheduleStart", v)} />
      <Field label="Fecha às" type="time" value={p.scheduleEnd} onChange={v => update("scheduleEnd", v)} />
    </div>}
    <Toggle label="Proteção contra cópia (clique direito/seleção)" checked={p.copyProtection} onChange={v => update("copyProtection", v)} />
  </Group>;
}
