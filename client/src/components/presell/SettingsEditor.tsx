import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Clock3, Copy, Download, Eye, FileDown, History, Link2, Plus, RefreshCw, Save, Upload } from "lucide-react";
import { toast } from "sonner";
import type { PresellConfig } from "@shared/presell";
import { migrateLegacyPresellConfig, normalizeCollectionIds, presellConfigSchema } from "@shared/presell";
import { trpc } from "@/lib/trpc";
import { useConfirm } from "../ui/confirm-dialog";
import { Field, Group } from "./EditorControls";

function slugify(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120).replace(/-+$/g, "");
}

function downloadJson(value: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function containsInlineImage(value: unknown): boolean {
  if (typeof value === "string") return /^data:image\//i.test(value);
  if (Array.isArray(value)) return value.some(containsInlineImage);
  if (value && typeof value === "object") return Object.values(value as Record<string, unknown>).some(containsInlineImage);
  return false;
}

export function SettingsEditor({
  pageId,
  pageName,
  pageSlug,
  pageStatus,
  customDomain,
  onImported,
  onReset,
}: {
  pageId: string;
  pageName: string;
  pageSlug: string;
  pageStatus: "draft" | "published";
  customDomain: string | null;
  onImported: (draftConfig: PresellConfig) => void;
  onReset: () => void;
}) {
  const [name, setName] = useState(pageName);
  const [slug, setSlug] = useState(pageSlug);
  const [domain, setDomain] = useState(customDomain ?? "");
  const [previewHours, setPreviewHours] = useState(72);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const createPreview = trpc.presell.preview.create.useMutation();
  const revokePreview = trpc.presell.preview.revoke.useMutation();
  const previewTokensQuery = trpc.presell.preview.list.useQuery({ pageId }, { staleTime: 5_000 });
  const [checking, setChecking] = useState(false);
  const [slugState, setSlugState] = useState<"idle" | "available" | "unavailable" | "invalid">("idle");
  const fileRef = useRef<HTMLInputElement>(null);
  const confirm = useConfirm();
  const utils = trpc.useUtils();
  const publicOrigin = trpc.system.publicSiteOrigin.useQuery(undefined, { staleTime: 60_000 });
  const updateMetadata = trpc.presell.pages.updateMetadata.useMutation();
  const importPage = trpc.presell.pages.import.useMutation();
  const exportPage = trpc.presell.pages.export.useQuery({ pageId }, { enabled: false });
  const historyQuery = trpc.presell.pages.history.useQuery({ pageId }, { staleTime: 5_000 });
  const restore = trpc.presell.pages.restore.useMutation({
    onSuccess: async page => {
      onImported(page.draftConfig);
      toast.success("Versão restaurada no rascunho. A página publicada continua inalterada.");
      await Promise.all([utils.presell.pages.get.invalidate({ pageId }), utils.presell.pages.history.invalidate({ pageId }), utils.presell.pages.list.invalidate()]);
    },
  });
  const generatedSlug = useMemo(() => slugify(name), [name]);
  const changed = name.trim() !== pageName || slug.trim() !== pageSlug || domain.trim() !== (customDomain ?? "");
  const localLegacy = useMemo(() => {
    try {
      const raw = window.localStorage.getItem("pressell-config");
      return raw ? JSON.parse(raw) as unknown : null;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    setName(pageName);
    setSlug(pageSlug);
    setDomain(customDomain ?? "");
    setSlugState("idle");
  }, [pageId, pageName, pageSlug, customDomain]);

  const checkSlug = async () => {
    if (slug.trim().toLowerCase() === pageSlug) { setSlugState("available"); return; }
    setChecking(true);
    setSlugState("idle");
    try {
      const result = await utils.presell.pages.checkSlug.fetch({ slug, pageId });
      // O servidor devolve a forma normalizada ("Meu Slug" → "meu-slug"):
      // mostra ela no campo para o usuário ver o que será salvo.
      if (result.slug && result.slug !== slug) setSlug(result.slug);
      setSlugState(result.valid && result.available ? "available" : result.valid ? "unavailable" : "invalid");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível validar o endereço.");
    } finally {
      setChecking(false);
    }
  };

  const saveNameAndSlug = async () => {
    if (!name.trim() || !slug.trim()) return toast.error("Informe um nome e um slug.");
    try {
      if (slugState !== "available" && slug !== pageSlug) {
        const result = await utils.presell.pages.checkSlug.fetch({ slug, pageId });
        if (!result.valid || !result.available) {
          setSlugState(result.valid ? "unavailable" : "invalid");
          return toast.error(result.valid ? "Este endereço não está disponível." : "O endereço usa formato inválido ou reservado.");
        }
      }
      await updateMetadata.mutateAsync({ pageId, name: name.trim(), slug: slug.trim(), customDomain: domain.trim() ? domain.trim() : null });
      setSlugState("available");
      await utils.presell.pages.list.invalidate();
      await utils.presell.pages.get.invalidate({ pageId });
      toast.success("Nome, endereço e domínio salvos.");
    } catch (error) {
      setSlugState("unavailable");
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o endereço.");
    }
  };

  const downloadBackup = async () => {
    try {
      const result = await exportPage.refetch();
      if (!result.data) throw new Error("Backup vazio.");
      downloadJson(result.data, `linkmach-${pageSlug}-${new Date().toISOString().slice(0, 10)}.json`);
      toast.success("Backup JSON baixado, incluindo histórico e publicação arquivada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível exportar o backup.");
    }
  };

  const importFile = async (file?: File) => {
    if (!file) return;
    try {
      if (!await confirm("Importar este backup como uma presell nova? Nenhum conteúdo existente será sobrescrito.")) return;
      if (file.size > 25 * 1024 * 1024) throw new Error("O arquivo JSON deve ter até 25 MB.");
      const value = JSON.parse(await file.text()) as { format?: string; version?: number; page?: { name?: string; draftConfig?: unknown; publishedConfig?: unknown }; history?: Array<{ changeType: string; configurationSnapshot: unknown; createdAt: string }> };
      if (value.format !== "pressell-backup" || value.version !== 1 || !value.page || typeof value.page.name !== "string") throw new Error("Formato de backup desconhecido.");
      const validatedDraft = normalizeCollectionIds(presellConfigSchema.parse(value.page.draftConfig));
      const validatedPublished = value.page.publishedConfig == null ? null : normalizeCollectionIds(presellConfigSchema.parse(value.page.publishedConfig));
      if (value.history && value.history.length > 100) throw new Error("O backup pode conter no máximo 100 snapshots.");
      const allowedChanges = ["save", "publish", "unpublish", "restore"] as const;
      const history = (value.history ?? []).map(item => {
        if (!allowedChanges.includes(item.changeType as typeof allowedChanges[number])) throw new Error("Tipo de snapshot inválido.");
        const createdAt = new Date(item.createdAt);
        if (Number.isNaN(createdAt.getTime())) throw new Error("Data de snapshot inválida.");
        return { changeType: item.changeType as typeof allowedChanges[number], configurationSnapshot: normalizeCollectionIds(presellConfigSchema.parse(item.configurationSnapshot)), createdAt };
      });
      await importPage.mutateAsync({ name: `${value.page.name} (restaurada)`.slice(0, 160), backup: { format: "pressell-backup", version: 1, page: { name: value.page.name, draftConfig: validatedDraft, publishedConfig: validatedPublished }, history } });
      await utils.presell.pages.list.invalidate();
      toast.success("Backup validado e importado como uma presell nova. Nenhum conteúdo existente foi sobrescrito.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Arquivo inválido.";
      toast.error(`Não foi possível restaurar o backup: ${message}`);
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const importLegacy = async () => {
    if (!localLegacy || typeof localLegacy !== "object") return;
    if (!await confirm("Migrar a configuração deste navegador como uma presell nova? Nada será apagado nem sobrescrito.")) return;
    try {
      const hasInlineImages = containsInlineImage(localLegacy);
      const migrated = migrateLegacyPresellConfig(localLegacy);
      const displayName = migrated.profile.name.trim() || "Presell importada deste navegador";
      await importPage.mutateAsync({ name: `${displayName} (importada)`.slice(0, 160), backup: { format: "pressell-backup", version: 1, page: { name: displayName, draftConfig: migrated, publishedConfig: null } } });
      await utils.presell.pages.list.invalidate();
      toast.success("Configuração antiga importada para o banco como uma presell separada.");
      if (hasInlineImages) toast.info("A configuração antiga continha imagens Base64 locais; envie esses arquivos novamente na seção Fotos.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível migrar a configuração local.");
    }
  };

  const copyRelativeAddress = async () => {
    const path = `/p/${pageSlug}`;
    const address = publicOrigin.data ? new URL(path, publicOrigin.data).toString() : path;
    try {
      await navigator.clipboard.writeText(address);
      if (publicOrigin.data) toast.success("URL pública completa copiada.");
      else toast.info("Caminho copiado. Configure PUBLIC_SITE_ORIGIN e publique o site para obter um endereço absoluto compartilhável.");
    } catch {
      toast.info(publicOrigin.data ? `URL pública: ${address}` : `Caminho: ${path}. Configure o domínio público antes de compartilhar.`);
    }
  };

  const realAddress = publicOrigin.data ? `${publicOrigin.data.replace(/\/$/, "")}/p/${slug.trim() || pageSlug}` : `/p/${slug.trim() || pageSlug}`;
  const domainLabel = publicOrigin.data ? `${publicOrigin.data.replace(/^https?:\/\//, "").replace(/\/$/, "")} — Padrão da LinkMach` : "Padrão da LinkMach (/p/)";
  const changeLabel = (changeType: string) => ({ save: "Salvamento manual", publish: "Publicação", unpublish: "Despublicação", restore: "Restauração" }[changeType] || "Alteração");

  return <>
    <Group title="Endereço da página" description="O endereço que você cola na bio.">
      <label className="field molde-field"><span style={{ color: "var(--orion-ink)" }}>Domínio</span>
        <select className="molde-select" value="padrao" aria-label="Domínio" disabled title="Domínio próprio fica no avançado abaixo"
          style={{ width: "100%", minHeight: 44, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--orion-line)", background: "transparent", color: "var(--orion-ink)", fontSize: 13.5 }}>
          <option value="padrao">{domainLabel}</option>
        </select></label>
      <div className="field molde-field" style={{ marginTop: 16 }}><span style={{ color: "var(--orion-ink)" }}>Endereço</span>
        <div className="molde-copy-row" style={{ display: "flex", gap: 10 }}>
          <input value={slug} maxLength={120} aria-label="Endereço" spellCheck={false}
            style={{ flex: 1, minWidth: 0, minHeight: 44, padding: "10px 12px", borderRadius: 10, border: "1px solid var(--orion-line)", background: "transparent", color: "var(--orion-ink)", fontSize: 13.5 }}
            onChange={event => { setSlug(event.target.value); setSlugState("idle"); }} placeholder="minha-pagina" />
          <button type="button" className="paridade-btn-soft molde-copiar" onClick={() => void copyRelativeAddress()}>Copiar</button>
        </div>
        <div className="molde-seo-full" style={{ fontFamily: "'Space Mono',ui-monospace,monospace", fontSize: 12.5, color: "var(--orion-muted)", marginTop: 9, wordBreak: "break-all" }}>{realAddress}</div>
      </div>
      <p className="paridade-aviso-endereco molde-seo-warn">Trocar isso quebra o link que já estiver na sua bio do Instagram. Quem abrir o endereço antigo vai ver uma página de erro.</p>
      <div className="paridade-dominio-proprio molde-dominio-proprio" style={{ marginTop: 14 }}>
        <h4 style={{ color: "var(--orion-ink)", fontSize: 13.5, margin: "0 0 10px" }}>Domínio próprio</h4>
        <button type="button" className="paridade-secondary-button" disabled aria-disabled="true">Em breve</button>
        <small className="field-help" style={{ color: "var(--orion-muted)", display: "block", marginTop: 7 }}>Quem já tem domínio próprio cadastrado continua valendo; o campo fica no avançado abaixo.</small>
      </div>
      <details className="paridade-avancado molde-avancado"><summary>Avançado</summary>
        <div className="editor-fields-grid">
          <Field label="Nome interno" value={name} maxLength={160} onChange={setName} />
          <div className="field"><span>Gerar endereço do nome</span><button type="button" className="paridade-secondary-button molde-btn-ghost" onClick={() => { setSlug(generatedSlug); setSlugState("idle"); }}><RefreshCw size={14} />Gerar do nome</button><small className="field-help">Letras sem acento, números e hífens · 3–120 caracteres. Endereço real atual: /p/{pageSlug}</small></div>
          <Field label="Domínio próprio (opcional)" value={domain} maxLength={255} placeholder="links.meudominio.com" onChange={setDomain} help="Só o hostname, sem https:// e sem caminho. Vazio = sem domínio próprio." />
        </div>
        {customDomain && <p className="field-help">Domínio atual: <strong>{customDomain}</strong> — responda na raiz quando a presell estiver publicada.</p>}
      </details>
      <div className="metadata-actions"><button type="button" className="paridade-secondary-button molde-btn-ghost" disabled={checking || !slug.trim()} onClick={() => void checkSlug()}>{checking ? "Verificando…" : "Verificar disponibilidade"}</button>
        {slugState === "available" && <span className="inline-state state-good"><Check size={14} /> {slug.trim().toLowerCase() === pageSlug ? "É o seu endereço atual" : "Disponível"}</span>}
        {slugState === "unavailable" && <span className="inline-state state-bad">Ocupado</span>}
        {slugState === "invalid" && <span className="inline-state state-bad">Formato inválido ou reservado</span>}
        <button type="button" className="paridade-btn-soft molde-btn-soft" disabled={!changed || updateMetadata.isPending} onClick={() => void saveNameAndSlug()}><Save size={15} />Salvar endereço</button>
      </div>
      <details className="paridade-avancado molde-avancado"><summary>Avançado — estado e QR code</summary><div className="paridade-busca-card molde-path-card" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><div><Link2 size={16} /><span><strong>{pageStatus === "published" ? "Presell publicada" : "Rascunho privado"}</strong><small>{publicOrigin.data ? `${publicOrigin.data}/p/${pageSlug}` : `/p/${pageSlug}`} · somente a configuração publicada é visível publicamente</small></span></div><button type="button" className="paridade-secondary-button molde-btn-ghost" disabled={pageStatus !== "published"} title={pageStatus !== "published" ? "Publique a presell antes de copiar o link" : publicOrigin.data ? "Copiar URL pública completa" : "Copiar o caminho; configure o domínio público para obter uma URL completa"} onClick={() => void copyRelativeAddress()}><Copy size={14} />{publicOrigin.data ? "Copiar URL" : "Copiar caminho"}</button></div>
      {pageStatus === "published" ? <div className="paridade-busca-card molde-qr-card" style={{display:"flex",gap:14,alignItems:"center",flexWrap:"wrap"}}><img alt={`QR code de /p/${pageSlug}`} width={132} height={132} src={`https://api.qrserver.com/v1/create-qr-code/?size=264x264&margin=8&data=${encodeURIComponent(publicOrigin.data ? `${publicOrigin.data}/p/${pageSlug}` : `${typeof window !== "undefined" ? window.location.origin : ""}/p/${pageSlug}`)}`} /><span><strong>QR code da página</strong><small>Imprima ou compartilhe; aponta para o endereço público.</small><a className="paridade-secondary-button molde-btn-ghost" download={`qr-${pageSlug}.png`} target="_blank" rel="noopener noreferrer" href={`https://api.qrserver.com/v1/create-qr-code/?size=1024x1024&margin=16&data=${encodeURIComponent(publicOrigin.data ? `${publicOrigin.data}/p/${pageSlug}` : `${typeof window !== "undefined" ? window.location.origin : ""}/p/${pageSlug}`)}`}><Download size={14} />Baixar PNG</a></span></div> : <div className="paridade-busca-card molde-qr-card"><span><strong>QR code disponível após publicar</strong><small>Em rascunho o endereço público ainda não abre, então o QR não é gerado para não compartilhar link quebrado.</small></span></div>}
      <p className="field-help">O endereço de produção depende da publicação do aplicativo e de um domínio público real; nenhum host de Preview é usado nos metadados.</p>
      {!publicOrigin.data && <p role="note" className="field-help">Sem PUBLIC_SITE_ORIGIN configurado, o botão acima copia só o caminho /p/{pageSlug} — não uma URL completa. Configure o domínio HTTPS real (veja o README) para compartilhar uma URL pública válida.</p>}
      </details>
    </Group>


    <details className="paridade-avancado molde-avancado"><summary>Avançado — prévia compartilhável</summary><Group title="Prévia compartilhável" description="Link do rascunho para revisão. Expira sozinho e pode ser revogado.">
      <div className="metadata-actions">
        <label className="field"><span>Validade do link</span><select value={previewHours} onChange={event => setPreviewHours(Number(event.target.value))}>
          <option value={24}>24 horas</option>
          <option value={72}>72 horas (3 dias)</option>
          <option value={168}>7 dias</option>
        </select></label>
        <button type="button" className="paridade-btn-soft molde-btn-soft" disabled={createPreview.isPending} onClick={async () => {
          try {
            const result = await createPreview.mutateAsync({ pageId, expiresInHours: previewHours });
            const url = `${window.location.origin}${result.url}`;
            setPreviewUrl(url);
            await utils.presell.preview.list.invalidate({ pageId });
            toast.success("Link de prévia criado.");
          } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível criar a prévia."); }
        }}><Eye size={15} />{createPreview.isPending ? "Criando…" : "Criar link de prévia"}</button>
      </div>
      {previewUrl && <div className="paridade-busca-card molde-path-card" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><div><Link2 size={16} /><span><strong>Link de prévia ativo</strong><small>{previewUrl}</small></span></div><button type="button" className="paridade-secondary-button molde-btn-ghost" onClick={async () => { try { await navigator.clipboard.writeText(previewUrl); toast.success("Link de prévia copiado."); } catch { toast.error("Não foi possível copiar automaticamente."); } }}><Copy size={14} />Copiar link</button></div>}
      {previewTokensQuery.isLoading ? <p className="muted-text">Carregando prévias…</p> : previewTokensQuery.error ? <p role="alert" className="form-error">{previewTokensQuery.error.message}</p> : (previewTokensQuery.data ?? []).length === 0 ? <p className="muted-text">Nenhum link de prévia criado ainda.</p> : <div className="history-list">{(previewTokensQuery.data ?? []).map(item => {
        const expired = new Date(item.expiresAt).getTime() <= Date.now();
        const revoked = Boolean(item.revokedAt);
        return <div className="history-row" key={item.id}><div className="history-icon"><Eye size={16} /></div><div><strong>{revoked ? "Revogado" : expired ? "Expirado" : "Ativo"}</strong><small>Expira em {new Date(item.expiresAt).toLocaleString("pt-BR")}</small></div>{!revoked && !expired && <button type="button" className="paridade-secondary-button molde-btn-ghost" disabled={revokePreview.isPending} onClick={async () => { if (!await confirm("Revogar este link de prévia? Quem tiver o link deixará de abrir o rascunho.", { danger: true })) return; try { await revokePreview.mutateAsync({ pageId, tokenId: item.id }); await utils.presell.preview.list.invalidate({ pageId }); toast.success("Link de prévia revogado."); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível revogar."); } }}>Revogar</button>}</div>;
      })}</div>}
    </Group></details>

    <details className="paridade-avancado molde-avancado"><summary>Avançado — histórico e restauração</summary><Group title="Histórico e restauração" description="Versões anteriores do rascunho. Restaurar não mexe no publicado.">
      {historyQuery.isLoading ? <p className="muted-text">Carregando versões…</p> : historyQuery.error ? <p role="alert" className="form-error">{historyQuery.error.message}</p> : !historyQuery.data?.length ? <div className="empty-state-inline"><History size={17} />As versões aparecem depois de um salvamento manual ou publicação.</div> : <div className="history-list">{historyQuery.data.map(item => <div className="history-row" key={item.id}><div className="history-icon"><Clock3 size={16} /></div><div><strong>{changeLabel(item.changeType)}</strong><small>{new Date(item.createdAt).toLocaleString("pt-BR")}</small></div><button type="button" className="paridade-secondary-button molde-btn-ghost" disabled={restore.isPending} onClick={async () => { if (await confirm(`Restaurar esta versão para o rascunho? A versão pública atual não será alterada.`)) restore.mutate({ pageId, historyId: item.id }); }}><RefreshCw size={13} />Restaurar rascunho</button></div>)}</div>}
    </Group></details>

    <details className="paridade-avancado molde-avancado"><summary>Avançado — exportar e restaurar cópias</summary><Group title="Exportar e restaurar cópias" description="Baixe ou restaure uma cópia desta presell.">
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => void importFile(event.target.files?.[0])} />
      <div className="settings-actions">
        <button type="button" className="setting-action molde-setting-action" style={{color:"var(--orion-ink)",borderColor:"var(--orion-line)"}} disabled={exportPage.isFetching} onClick={() => void downloadBackup()}><FileDown size={17} /><span><strong>Exportar backup completo</strong><small>Rascunho, última publicação e histórico</small></span><Download size={15} /></button>
        <button type="button" className="setting-action molde-setting-action" style={{color:"var(--orion-ink)",borderColor:"var(--orion-line)"}} disabled={importPage.isPending} onClick={() => fileRef.current?.click()}><Upload size={17} /><span><strong>Restaurar backup como nova presell</strong><small>Valida o JSON e não substitui nenhum dado existente</small></span><Plus size={15} /></button>
      </div>
      <p className="field-help">Não é possível importar um arquivo inválido, inserir URLs JavaScript ou gravar fotos Base64 no banco.</p>
    </Group></details>

    {localLegacy && <details className="paridade-avancado molde-avancado"><summary>Avançado — configuração antiga</summary><Group title="Configuração antiga neste navegador" description="Uma versão anterior foi encontrada. Ela está neste navegador; o banco não a substituirá automaticamente.">
      <button type="button" className="paridade-btn-soft molde-btn-soft" disabled={importPage.isPending} onClick={() => void importLegacy()}><Upload size={15} />Migrar como uma nova presell</button>
    </Group></details>}

    {/*
      Exclusão removida daqui: o grupo anterior só tinha um texto e um link
      de volta ao painel — a exclusão de fato já vive no gerenciador (Home),
      com confirmação. Nada muda no comportamento.
    */}
    <details className="paridade-avancado molde-avancado"><summary>Avançado — redefinir conteúdo do rascunho</summary><Group title="Redefinir conteúdo do rascunho" description="Limpa os dados e escolhas desta edição, mas preserva a página publicada e o histórico anterior.">
      <button type="button" className="paridade-secondary-button molde-danger" style={{color:"#e11d48",borderColor:"#e11d4855"}} onClick={onReset}><RefreshCw size={14} />Redefinir rascunho para o padrão</button>
    </Group></details>
  </>;
}
