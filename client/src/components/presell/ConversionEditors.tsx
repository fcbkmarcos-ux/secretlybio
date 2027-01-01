import { useRef, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { useConfirm } from "../ui/confirm-dialog";
import { FALLBACK_SAVED_MESSAGE, uploadImageWithFallback } from "./image-fallback";
import { Check, Search, X } from "lucide-react";
import type { PresellConfig } from "@shared/presell";
import { countryName, formatCountryCodes, parseCountryCodes, searchCountries } from "@shared/countries";
import type { ConfigSetter } from "./editor-utils";
import { ColorField, Field, Group, SelectField, ToggleControl } from "./EditorControls";
import { MediaPicker } from "./MediaPicker";
import { transformFrom } from "./media-transform";
import { transformDefaults } from "@shared/presell";
type ImageRecord = { id: string; imageUrl: string; fileName: string; fileSize: number };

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
    <ToggleControl label="Ativar captura de lead" checked={capture.enabled} onChange={enabled => update("enabled", enabled)} help="Desligado, a página pública não mostra o formulário." />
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
    <ToggleControl label="Ativar teste A/B" checked={ab.enabled} onChange={enabled => update("enabled", enabled)} help="Desligado, todos os visitantes veem a variante A (o botão como está)." />
    <p className="field-help">Variante A (atual): {mainButton ? `“${mainButton.title}”` : "nenhum botão ativo — ative um botão para testar."}</p>
    <div className="editor-fields-grid">
      <Field label="Título da variante B" value={ab.variantBTitle} maxLength={240} placeholder="Ex.: Quero garantir o meu" onChange={value => update("variantBTitle", value)} help="Sem título, o teste não distribui a variante B." />
      <ColorField label="Cor de fundo da variante B" value={ab.variantBBackgroundColor} onChange={value => update("variantBBackgroundColor", value)} />
      <ColorField label="Cor do texto da variante B" value={ab.variantBTextColor} onChange={value => update("variantBTextColor", value)} />
    </div>
  </Group>;
}


export function SeoEditor({ config, setConfig, pageId, slug, images = [] }: { config: PresellConfig; setConfig: ConfigSetter; pageId?: string; slug?: string; images?: ImageRecord[] }) {
  const seo = config.seo;
  const update = <K extends keyof typeof seo>(key: K, value: (typeof seo)[K]) =>
    setConfig(prev => ({ ...prev, seo: { ...prev.seo, [key]: value } }));
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = trpc.presell.images.upload.useMutation();
  const deletePage = trpc.presell.pages.delete.useMutation();
  const confirm = useConfirm();
  const sendImage = async (file?: File) => {
    if (!file || !pageId) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      toast.error("Escolha um arquivo JPG, PNG ou WebP de até 5 MB."); return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const mimeType = file.type as "image/jpeg" | "image/png" | "image/webp";
      const base = file.name.replace(/\.[^.]+$/, "") || "compartilhamento";
      const result = await uploadImageWithFallback(file, async () => (await upload.mutateAsync({ pageId, fileName: `${base}.${mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : "webp"}`, mimeType, dataBase64: window.btoa(binary) })).imageUrl, 1200);
      update("imageUrl", result.url);
      toast.success(result.fallback ? FALLBACK_SAVED_MESSAGE : "Imagem de compartilhamento enviada.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível enviar a imagem."); }
    finally { if (fileRef.current) fileRef.current.value = ""; }
  };
  const previewTitle = seo.title.trim() || config.profile.name.trim() || "Sua página";
  const previewDescription = seo.description.trim() || config.profile.description.trim();
  return <>
  <Group title="Como aparece no Google e ao compartilhar" description="O título, a descrição e a imagem que aparecem na busca e ao colar o link.">
    <Field label="Título" value={seo.title} maxLength={160} onChange={value => update("title", value)} help="Vazio usa o nome exibido do perfil." />
    <Field label="Descrição" value={seo.description} maxLength={300} multiline onChange={value => update("description", value)} help="Vazio usa a bio." />
    <div className="paridade-compartilhamento">
      {pageId
        ? <MediaPicker pageId={pageId} label="Imagem de compartilhamento" currentUrl={seo.imageUrl} images={images} targetWidth={1200} targetHeight={630}
            {...transformFrom(seo, "image")}
            onTransformChange={patch => setConfig(prev => ({ ...prev, seo: { ...prev.seo, ...patch } }))}
            onSelect={imageUrl => setConfig(prev => ({ ...prev, seo: { ...prev.seo, imageUrl, ...transformDefaults("image") } }))}
            onSelectExisting={imageUrl => setConfig(prev => ({ ...prev, seo: { ...prev.seo, imageUrl, ...transformDefaults("image") } }))} />
        : <>
          <span>Imagem de compartilhamento</span>
          {seo.imageUrl && <img className="paridade-compartilhamento-img" src={seo.imageUrl} alt="Imagem de compartilhamento" />}
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden onChange={event => void sendImage(event.target.files?.[0])} />
          <button type="button" className="paridade-enviar-imagem" disabled={!pageId || upload.isPending} title={pageId ? undefined : "Upload indisponível nesta tela"} onClick={() => fileRef.current?.click()}>⬆ {upload.isPending ? "Enviando…" : "Enviar imagem"}</button>
        </>}
      <small className="field-help">Aparece quando o link é colado no WhatsApp, no Telegram e nas redes. O enquadramento aqui é a prévia do recorte; as redes usam a imagem original.</small>
      <details className="paridade-avancado molde-avancado"><summary>Avançado — endereço da imagem</summary>
        <Field label="Imagem de compartilhamento (URL HTTPS)" value={seo.imageUrl} maxLength={2048} placeholder="https://…/imagem.jpg" onChange={value => update("imageUrl", value)} help="Vazia, usa a foto de perfil ou o primeiro destaque com imagem." />
      </details>
    </div>
    <div style={{ maxWidth: 420 }}>
      <Field label="Favicon" value={seo.faviconUrl} maxLength={2048} placeholder="https://…/favicon.png" onChange={value => update("faviconUrl", value)} />
    </div>
    <div className="paridade-busca-previa">
      <span>Como aparece na busca</span>
      <div className="paridade-busca-card">
        <small style={{ color: "var(--orion-muted)", wordBreak: "break-all" }}>{slug ? `/p/${slug}` : "/p/…"}</small>
        <strong>{previewTitle}</strong>
        {previewDescription && <p>{previewDescription}</p>}
      </div>
    </div>
  </Group>
  <Group title="Privacidade">
    <ToggleControl label="Aparecer no Google" checked={!seo.noindex} onChange={value => update("noindex", !value)}
      help="Ligado, a página pode aparecer nas buscas. Desligado, ela some dos buscadores (meta robots noindex) e quem tem o link continua abrindo normalmente." />
  </Group>
  <Group title="Seus pixels" description="Os IDs ficam salvos nesta página e disparam na página publicada.">
    <div className="editor-fields-grid">
      <Field label="Meta Pixel" value={seo.metaPixelId} maxLength={40} placeholder="123456789012345" onChange={value => update("metaPixelId", value.replace(/\D/g, ""))} help="ID do pixel da Meta. Os eventos de visualização e clique vão para ele." />
      <Field label="Google Analytics" value={seo.gaId} maxLength={40} placeholder="G-..." onChange={value => update("gaId", value.trim())} />
      <Field label="TikTok Pixel" value={seo.tiktokPixelId} maxLength={80} placeholder="CXXXXXXXXXXXXXXXXXXX" onChange={value => update("tiktokPixelId", value.replace(/[^A-Za-z0-9]/g, ""))} help="ID do pixel do TikTok." />
    </div>
    <details className="paridade-avancado molde-avancado"><summary>Avançado</summary>
      <Field label="Pixel do LinkMach" value={seo.pixelId} maxLength={80} onChange={value => update("pixelId", value.trim())} help="Identificador do pixel próprio da página." />
    </details>
  </Group>
  <Group title="Zona de perigo" description="Excluir apaga esta página do painel e não volta." className="paridade-zona-perigo">
    <button type="button" className="paridade-secondary-button molde-danger" style={{color:"#e11d48",borderColor:"#e11d4855"}} disabled={!pageId || deletePage.isPending} title={pageId ? undefined : "Exclusão indisponível nesta tela"}
      onClick={async () => {
        if (!pageId) return;
        if (!await confirm("Excluir esta página?\n\nExcluir apaga esta página do painel e não volta.", { danger: true, confirmLabel: "Excluir esta página" })) return;
        try { await deletePage.mutateAsync({ pageId }); toast.success("Página excluída."); window.location.href = "/"; }
        catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível excluir a página."); }
      }}>Excluir esta página</button>
  </Group>
  </>;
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
function CountryPicker({ value, onChange, placeholder = "Buscar país" }: { value: string; onChange: (value: string) => void; placeholder?: string }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(true);
  const selected = parseCountryCodes(value);
  const toggle = (code: string) =>
    onChange(formatCountryCodes(selected.includes(code) ? selected.filter(c => c !== code) : [...selected, code]));
  const results = searchCountries(query);
  return <div className="country-picker">
    <span className="country-picker-label" style={{ color: "var(--orion-ink)" }}>Países</span>
    {selected.length > 0
      ? <div className="country-chips molde-chips" style={{ border: 0, padding: 0, margin: "10px 0" }}>
          {selected.map(code => <span key={code} className="country-chip">{countryName(code)}
            <button type="button" aria-label={`Remover ${countryName(code)}`} onClick={() => toggle(code)}><X size={13} /></button>
          </span>)}
        </div>
      : <p className="field-help" style={{ color: "var(--orion-muted)" }}>Nenhum país na lista ainda.</p>}
    <label className="country-search molde-country-search" style={{ display: "flex", width: "100%", boxSizing: "border-box", padding: "4px 12px", border: "1px solid var(--orion-line)", borderRadius: 10 }}><Search size={15} />
      <input value={query} placeholder={placeholder} aria-label="Buscar país" type="search" name="buscar-pais-linkmach"
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        onFocus={() => setOpen(true)} onChange={e => { setQuery(e.target.value); setOpen(true); }} />
    </label>
    {open && <div className="country-list molde-country-list" role="listbox" aria-label="Países" style={{ maxHeight: 190, borderColor: "var(--orion-line)" }}>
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


const BOT_LEVELS = [
  { value: "off", label: "Desligado", help: "Sem verificação: todo mundo abre a página direto." },
  { value: "light", label: "Leve", help: "Barra robô e acesso de servidor, sem tela extra para quem é pessoa." },
  { value: "normal", label: "Normal (recomendado)", help: "Pede uma prova rápida a quem parece robô. É o equilíbrio recomendado." },
  { value: "strict", label: "Rigoroso", help: "Todo visitante prova que é uma pessoa antes de abrir a página." },
] as const;

export function ProtectionEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const p = config.protection;
  const update = <K extends keyof typeof p>(key: K, value: (typeof p)[K]) =>
    setConfig(prev => ({ ...prev, protection: { ...prev.protection, [key]: value } }));
  const setPassword = async (value: string) => {
    if (!value) return update("passwordHash", "");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    update("passwordHash", [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join(""));
  };
  const selectedCodes = parseCountryCodes(p.countryMode === "allow" ? p.allowedCountries : p.blockedCountries);
  const selectedNames = selectedCodes.map(countryName);
  const destinationLabel = p.blockDestination === "redirect" ? "Mandar para outro endereço" : p.blockDestination === "not-found" ? "Bloquear" : "Mostrar outra página";
  const protBox = { background: "transparent", border: "1px solid var(--orion-line)", borderRadius: 13, padding: 16, marginBottom: 13 } as const;
  return <Group title="Proteção" description="Quem pode encontrar e abrir sua página.">
    <div className="paridade-filtro molde-prot-box" style={{ ...protBox, marginTop: 0 }}>
      <h4 style={{ color: "var(--orion-ink)", fontSize: 12, letterSpacing: ".07em", margin: 0 }}>FILTRO DE ROBÔ</h4>
      <p style={{ color: "var(--orion-muted)", fontSize: 12.5, marginTop: 4, lineHeight: 1.55 }}>Esconde sua página de buscador, de prévia de link e de verificador de rede social.</p>
      <SelectField label="Nível" value={p.botFilter}
        options={BOT_LEVELS.map(level => ({ value: level.value, label: level.label }))}
        help={BOT_LEVELS.find(level => level.value === p.botFilter)?.help}
        onChange={botFilter => update("botFilter", botFilter)} />
      {p.botFilter !== "off" && <>
        <SelectField label="Quando for robô" value={p.botDestination} options={[
          { value: "block-page", label: "Mostrar outra página" },
          { value: "redirect", label: "Mandar para outro endereço" },
          { value: "not-found", label: "Bloquear" },
        ]} onChange={botDestination => update("botDestination", botDestination)} />
        {p.botDestination === "redirect" && <Field label="Endereço de destino" value={p.botRedirectUrl} maxLength={2048} placeholder="https://exemplo.com" onChange={v => update("botRedirectUrl", v.trim())} help="Quem for robô vai para este endereço." />}
        <p className="field-help" style={{ color: "var(--orion-muted)" }}>Com o filtro ligado, o link para de mostrar foto e título quando é colado no WhatsApp ou no Telegram. Quem clica abre a página normalmente.</p>
        <p className="field-help" style={{ color: "var(--orion-muted)" }}>A prova dura menos de um segundo e aparece uma vez a cada 12 horas. A prévia de link continua funcionando.</p>
      </>}
    </div>
    <div className="paridade-filtro molde-prot-box" style={{ ...protBox, marginTop: 0 }}>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        <div style={{ flex: 1 }}>
          <h4 style={{ color: "var(--orion-ink)", fontSize: 12, letterSpacing: ".07em", margin: 0 }}>FILTRO POR PAÍS</h4>
          <p style={{ color: "var(--orion-muted)", fontSize: 12.5, marginTop: 4, lineHeight: 1.55 }}>Escolha de quais países as pessoas podem abrir a sua página.</p>
        </div>
        <ToggleControl variant="bare" label="Filtro por país" checked={p.countryFilterEnabled} onChange={v => update("countryFilterEnabled", v)} />
      </div>
      {p.countryFilterEnabled && <>
        <div className="paridade-busca-card molde-como-fica" style={{ margin: "14px 0", borderColor: "var(--orion-line)" }}>
          <strong style={{ color: "var(--orion-ink)", fontSize: 13.5 }}>Como fica</strong>
          <p style={{ color: "var(--orion-muted)", fontSize: 13, lineHeight: 1.7, margin: "7px 0 0" }}>
            {p.countryMode === "allow"
              ? selectedNames.length
                ? <>Quem está em {selectedNames.join(", ")} abre a sua página.<br />Quem está em qualquer outro país: {destinationLabel.toLowerCase()}.</>
                : <>Nenhum país escolhido ainda — assim, ninguém abre a sua página. Escolha pelo menos um país abaixo.</>
              : selectedNames.length
                ? <>Quem está em {selectedNames.join(", ")}: {destinationLabel.toLowerCase()}.<br />Todos os outros países abrem a sua página.</>
                : "Nenhum país barrado: todo mundo abre a sua página."}
          </p>
        </div>
        <span className="paridade-campo-rotulo" style={{ color: "var(--orion-ink)" }}>Quem pode entrar</span>
        <div className="molde-seg" role="group" aria-label="Quem pode entrar"
          style={{ display: "flex", gap: 4, padding: 4, border: "1px solid var(--orion-line)", borderRadius: 12, marginBottom: 6 }}>
          {([["allow", "Só estes países"], ["block", "Todos, menos estes"]] as const).map(([mode, label]) =>
            <button key={mode} type="button" aria-pressed={p.countryMode === mode} onClick={() => update("countryMode", mode)}
              className={p.countryMode === mode ? "selected paridade-selecionado" : ""}
              style={{ flex: 1, padding: 8, borderRadius: 9, border: `1px solid ${p.countryMode === mode ? "var(--paridade-accent,#6d4dff)" : "transparent"}`, background: p.countryMode === mode ? "var(--orion-purple-soft)" : "transparent", color: p.countryMode === mode ? "var(--orion-purple-dark)" : "var(--orion-muted)", fontWeight: 700, cursor: "pointer" }}>{label}</button>)}
        </div>
        <CountryPicker value={p.countryMode === "allow" ? p.allowedCountries : p.blockedCountries}
          placeholder={p.countryMode === "allow" ? "Buscar país que pode entrar…" : "Buscar país que não pode entrar…"}
          onChange={v => update(p.countryMode === "allow" ? "allowedCountries" : "blockedCountries", v)} />
        <div className="country-shortcuts molde-shortcuts" role="group" aria-label="Atalhos de países" style={{ display: "flex", gap: 7, flexWrap: "wrap", marginTop: 11 }}>
          {COUNTRY_SHORTCUTS.map(([label, codes]) => <button key={label} type="button"
            style={{ border: "1px solid var(--orion-line)", borderRadius: 99, padding: "6px 12px", background: "transparent", color: "var(--orion-muted)", fontWeight: 600, fontSize: 12.5, cursor: "pointer" }}
            onClick={() => update(p.countryMode === "allow" ? "allowedCountries" : "blockedCountries", codes)}>{label}</button>)}
        </div>
        <SelectField label="Quem for de outro país" value={p.blockDestination} options={[
          { value: "block-page", label: "Mostrar outra página" },
          { value: "redirect", label: "Mandar para outro endereço" },
          { value: "not-found", label: "Bloquear" },
        ]} onChange={v => update("blockDestination", v)} />
        {p.blockDestination === "redirect" && <Field label="Endereço" value={p.blockRedirectUrl} maxLength={2048} placeholder="https://…" onChange={v => update("blockRedirectUrl", v.trim())} help="Quem for de outro país vai para este endereço." />}
        <ToggleControl label="Conferir também o idioma do navegador" checked={p.checkBrowserLanguage} onChange={v => update("checkBrowserLanguage", v)}
          help="Pode pegar gente de verdade que usa o celular em outro idioma, como um brasileiro morando fora. Quem o filtro de robô barrar continua recebendo o que está configurado nele." />
      </>}
    </div>
    <details className="paridade-avancado molde-avancado"><summary>Avançado</summary>
      <ToggleControl label="Pedir confirmação de idade (+18)" checked={p.ageGate} onChange={v => update("ageGate", v)} />
      <div className="editor-fields-grid">
        <Field label={p.passwordHash ? "Senha ativa — digite para trocar, vazio remove" : "Senha da página (opcional)"} type="password" value="" maxLength={128} onChange={v => void setPassword(v)} help="Guardada só como hash; quem abre digita a senha." />
        <Field label="Expira em" type="datetime-local" value={p.expiresAt} onChange={v => update("expiresAt", v)} />
      </div>
      <ToggleControl label="Horário de funcionamento" checked={p.scheduleEnabled} onChange={v => update("scheduleEnabled", v)} />
      {p.scheduleEnabled && <>
        <div className="paridade-field-group">
          <span className="paridade-field-label">Dias em que a página abre</span>
          <div className="qa-days" role="group" aria-label="Dias em que a página abre">
            {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((label, day) => {
              const days = p.scheduleDays.split(",").map(v => v.trim()).filter(Boolean);
              const active = days.includes(String(day));
              return <button key={label} type="button" aria-pressed={active}
                className={`qa-day${active ? " active" : ""}`}
                onClick={() => update("scheduleDays", (active ? days.filter(v => v !== String(day)) : [...days, String(day)]).sort().join(","))}>{label}</button>;
            })}
          </div>
          {p.scheduleDays.trim() === "" && <p className="field-help paridade-field-help" role="alert">⚠️ Nenhum dia marcado: a página fica fechada todos os dias.</p>}
        </div>
        <div className="editor-fields-grid">
          <Field label="Abre às" type="time" value={p.scheduleStart} onChange={v => update("scheduleStart", v)} />
          <Field label="Fecha às" type="time" value={p.scheduleEnd} onChange={v => update("scheduleEnd", v)} />
        </div>
      </>}
      <ToggleControl label="Proteção contra cópia (clique direito/seleção)" checked={p.copyProtection} onChange={v => update("copyProtection", v)} />
    </details>
  </Group>;
}
