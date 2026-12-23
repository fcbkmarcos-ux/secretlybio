import type { PresellConfig } from "@shared/presell";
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
      <Field label="Google Analytics (G-...)" value={seo.gaId} maxLength={40} onChange={value => update("gaId", value.trim())} />
      <Field label="Meta Pixel (só números)" value={seo.metaPixelId} maxLength={40} onChange={value => update("metaPixelId", value.replace(/\D/g, ""))} />
    </div>
    <Toggle label="Esconder dos buscadores (noindex)" checked={seo.noindex} onChange={value => update("noindex", value)} />
  </Group>;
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
  return <Group title="Proteção da página" description="+18, senha, filtro de robô/país, horário e expiração.">
    <Toggle label="Pedir confirmação de idade (+18)" checked={p.ageGate} onChange={v => update("ageGate", v)} />
    <div className="editor-fields-grid">
      <Field label={p.passwordHash ? "Senha ativa — digite para trocar, vazio remove" : "Senha da página (opcional)"} type="password" value="" maxLength={128} onChange={v => void setPassword(v)} help="Guardada só como hash; quem abre digita a senha." />
      <SelectField label="Filtro de robô" value={p.botFilter} options={[
        { value: "off", label: "Desligado" }, { value: "light", label: "Leve" },
        { value: "normal", label: "Normal" }, { value: "strict", label: "Rigoroso" },
      ]} onChange={v => update("botFilter", v)} />
      <Field label="Países permitidos (BR, PT… vazio = todos)" value={p.allowedCountries} maxLength={500} onChange={v => update("allowedCountries", v.toUpperCase())} />
      <Field label="Países bloqueados" value={p.blockedCountries} maxLength={500} onChange={v => update("blockedCountries", v.toUpperCase())} />
      <Field label="Expira em" type="datetime-local" value={p.expiresAt} onChange={v => update("expiresAt", v)} />
    </div>
    <Toggle label="Horário de funcionamento" checked={p.scheduleEnabled} onChange={v => update("scheduleEnabled", v)} />
    {p.scheduleEnabled && <div className="editor-fields-grid">
      <Field label="Dias (0=dom … 6=sáb)" value={p.scheduleDays} maxLength={40} onChange={v => update("scheduleDays", v)} />
      <Field label="Abre às" type="time" value={p.scheduleStart} onChange={v => update("scheduleStart", v)} />
      <Field label="Fecha às" type="time" value={p.scheduleEnd} onChange={v => update("scheduleEnd", v)} />
    </div>}
    <Toggle label="Proteção contra cópia (clique direito/seleção)" checked={p.copyProtection} onChange={v => update("copyProtection", v)} />
  </Group>;
}
