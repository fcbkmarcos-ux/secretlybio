import type { PresellConfig } from "@shared/presell";
import type { ConfigSetter } from "./editor-utils";
import { ColorField, Field, Group, Toggle } from "./EditorControls";

/**
 * Conversão: captura de lead, teste A/B do botão principal e SEO por
 * página. Tudo é parte da configuração da presell (rascunho/publicado),
 * então só vai ao ar quando a página é publicada.
 */

export function LeadCaptureEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const capture = config.leadCapture;
  const update = <K extends keyof typeof capture>(key: K, value: (typeof capture)[K]) =>
    setConfig(prev => ({ ...prev, leadCapture: { ...prev.leadCapture, [key]: value } }));
  return <Group title="Captura de lead" description="Formulário de nome + WhatsApp na página pública. Sem login para o visitante, sem etapas extras: ele digita e envia direto. Os contatos aparecem na seção Leads.">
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
  return <Group title="Teste A/B do botão principal" description="Duas versões do botão principal, distribuídas 50/50 entre os visitantes — sem login para eles. O painel mostra qual variante converte mais.">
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
  return <Group title="SEO desta página" description="Título, descrição e imagem de compartilhamento desta presell. Vazios, usam o SEO gerado a partir do perfil. Vale só para a versão publicada.">
    <div className="editor-fields-grid">
      <Field label="Título da página" value={seo.title} maxLength={160} placeholder="Ex.: Maria Silva | Links e projetos" onChange={value => update("title", value)} help="Aparece na aba do navegador e no compartilhamento." />
      <Field label="Descrição" value={seo.description} maxLength={300} multiline placeholder="Ex.: Conheça meus projetos e fale comigo no WhatsApp." onChange={value => update("description", value)} help="Texto do cartão de compartilhamento (WhatsApp, Instagram, Google)." />
      <Field label="Imagem de compartilhamento (URL HTTPS)" value={seo.imageUrl} maxLength={2048} placeholder="https://…/imagem.jpg" onChange={value => update("imageUrl", value)} help="Vazia, usa a foto de perfil ou o primeiro destaque com imagem." />
    </div>
  </Group>;
}
