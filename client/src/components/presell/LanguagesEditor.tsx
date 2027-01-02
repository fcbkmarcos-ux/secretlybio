import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Languages, RotateCcw, Sparkles } from "lucide-react";
import type { PresellConfig } from "@shared/presell";
import {
  collectTranslatableTexts, PAGE_LANGS, PAGE_LANG_LABELS, type PageLang,
} from "@shared/i18n";
import { trpc } from "@/lib/trpc";
import type { ConfigSetter } from "./editor-utils";
import { Group, SelectField, ToggleControl } from "./EditorControls";

/**
 * Idiomas da página: uma presell só, copies traduzidas automaticamente
 * para o idioma do visitante. Aqui o admin liga/desliga idiomas, define
 * principal/alternativo, gera as traduções, edita qualquer uma na mão
 * (manual nunca é sobrescrita) e restaura a automática.
 */
export function LanguagesEditor({ pageId, config, setConfig, previewLang, onPreviewLang }: {
  pageId: string;
  config: PresellConfig;
  setConfig: ConfigSetter;
  previewLang: PageLang | null;
  onPreviewLang: (lang: PageLang | null) => void;
}) {
  const i18n = config.i18n;
  const [editLang, setEditLang] = useState<PageLang>(i18n.defaultLang === "es" ? "en" : "es");
  const translate = trpc.presell.pages.translate.useMutation();
  const texts = useMemo(() => collectTranslatableTexts(config), [config]);

  const update = (patch: Partial<PresellConfig["i18n"]>) =>
    setConfig(prev => ({ ...prev, i18n: { ...prev.i18n, ...patch } }));

  const toggleLang = (lang: PageLang, on: boolean) => {
    const enabledLangs = on
      ? [...new Set([...i18n.enabledLangs, lang])]
      : i18n.enabledLangs.filter(item => item !== lang);
    update({ enabledLangs });
  };

  const statusOf = (lang: PageLang) => {
    if (lang === i18n.defaultLang) return `${texts.length}/${texts.length}`;
    const table = i18n.translations[lang] ?? {};
    const done = texts.filter(item => table[item.hash]?.text).length;
    return `${done}/${texts.length}`;
  };

  const generate = async (lang?: PageLang) => {
    try {
      const result = await translate.mutateAsync({ pageId, lang, config });
      setConfig(result.config);
      if (result.translated > 0) toast.success(`${result.translated} texto(s) traduzido(s).`);
      else if (result.failed > 0) toast.error("O serviço gratuito de tradução limitou agora. Tente de novo em instantes — ou edite na mão abaixo.");
      else toast.success("Traduções já estavam em dia.");
      if (result.pending > 0) toast.info(`${result.pending} texto(s) ficaram para a próxima geração.`);
    } catch {
      toast.error("Não foi possível gerar as traduções agora.");
    }
  };

  const setManual = (hash: string, text: string) =>
    setConfig(prev => ({
      ...prev,
      i18n: {
        ...prev.i18n,
        translations: {
          ...prev.i18n.translations,
          [editLang]: { ...(prev.i18n.translations[editLang] ?? {}), [hash]: { text, manual: true } },
        },
      },
    }));

  const restoreAuto = (hash: string) =>
    setConfig(prev => {
      const table = { ...(prev.i18n.translations[editLang] ?? {}) };
      delete table[hash];
      return { ...prev, i18n: { ...prev.i18n, translations: { ...prev.i18n.translations, [editLang]: table } } };
    });

  const langOptions = PAGE_LANGS.map(lang => ({ value: lang, label: PAGE_LANG_LABELS[lang] }));

  return <Group title="Idiomas da página" description="Uma página só: o visitante vê as copies no idioma do navegador dele. Links e mídia nunca mudam.">
    <ToggleControl label="Tradução automática" checked={i18n.enabled} onChange={enabled => update({ enabled })}
      help="Desligado, todo mundo vê o idioma principal." />
    <div className="editor-fields-grid">
      <SelectField label="Idioma principal" value={i18n.defaultLang} options={langOptions}
        onChange={value => update({ defaultLang: value as PageLang })} />
      <SelectField label="Idioma alternativo" value={i18n.fallbackLang} options={langOptions}
        onChange={value => update({ fallbackLang: value as PageLang })} />
    </div>
    <ToggleControl label="Seletor de idioma na página" checked={i18n.showSelector} onChange={showSelector => update({ showSelector })}
      help="Botõezinhos discretos no canto para o visitante trocar na mão. A escolha fica salva." />

    <div className="editor-fields-grid">
      {PAGE_LANGS.map(lang => <ToggleControl key={lang}
        label={`${PAGE_LANG_LABELS[lang]} · ${statusOf(lang)}`}
        checked={i18n.enabledLangs.includes(lang)}
        onChange={on => toggleLang(lang, on)} />)}
    </div>

    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
      <button type="button" className="btn-primary" disabled={translate.isPending || !i18n.enabled}
        onClick={() => void generate()}>
        <Sparkles size={14} /> {translate.isPending ? "Traduzindo…" : "Gerar traduções"}
      </button>
      <button type="button" disabled={translate.isPending || !i18n.enabled}
        onClick={() => void generate(editLang)}>
        Gerar só {PAGE_LANG_LABELS[editLang]}
      </button>
    </div>
    <p className="field-help">
      Tradução real e gratuita, gerada ao publicar e sob demanda. Copy alterada retraduz só ela.
      Se o serviço gratuito limitar, a página mostra o idioma principal até completar — nunca fica vazia.
    </p>

    <div className="editor-fields-grid">
      <SelectField label="Editar traduções de" value={editLang}
        options={langOptions.filter(option => option.value !== i18n.defaultLang)}
        onChange={value => setEditLang(value as PageLang)} />
      <SelectField label="Ver prévia em" value={previewLang ?? i18n.defaultLang} options={langOptions}
        onChange={value => onPreviewLang(value === i18n.defaultLang ? null : value as PageLang)} />
    </div>

    <div style={{ display: "grid", gap: 10, marginTop: 8 }}>
      {texts.map(item => {
        const entry = i18n.translations[editLang]?.[item.hash];
        return <div key={item.hash} style={{ display: "grid", gap: 4 }}>
          <span className="field-help"><Languages size={12} /> {item.label}: “{item.text}”{entry?.manual ? " · manual" : entry ? " · automática" : " · sem tradução ainda"}</span>
          <div style={{ display: "flex", gap: 6 }}>
            <input value={entry?.text ?? ""} maxLength={4000} style={{ flex: 1 }}
              placeholder="Sem tradução — vale o idioma principal"
              onChange={event => setManual(item.hash, event.target.value)} />
            {entry && <button type="button" title="Restaurar tradução automática" aria-label="Restaurar tradução automática"
              onClick={() => restoreAuto(item.hash)}><RotateCcw size={14} /></button>}
          </div>
        </div>;
      })}
      {texts.length === 0 && <p className="field-help">Nenhuma copy cadastrada ainda.</p>}
    </div>
  </Group>;
}
