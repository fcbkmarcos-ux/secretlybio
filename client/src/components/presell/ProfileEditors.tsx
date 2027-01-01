import { useEffect, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { PresellConfig, TextStyle } from "@shared/presell";
import { trpc } from "@/lib/trpc";
import { ColorField, EmojiField, Field, Group, RangeField, SelectField, TextStyleEditor, ToggleControl } from "./EditorControls";
import { MediaPicker } from "./MediaPicker";
import { mediaTransformStyle } from "./media-transform";
import { FALLBACK_SAVED_MESSAGE, uploadImageWithFallback } from "./image-fallback";
import { useConfirm } from "../ui/confirm-dialog";
import type { ConfigSetter } from "./editor-utils";

type ImageRecord = { id: string; imageUrl: string; fileName: string; mimeType: string; fileSize: number };

function unlinkImageReferences(setConfig: ConfigSetter, imageUrl: string) {
  setConfig(current => ({
    ...current,
    profile: { ...current.profile, avatar: { ...current.profile.avatar, url: current.profile.avatar.url === imageUrl ? "" : current.profile.avatar.url } },
    highlights: current.highlights.map(item => item.imageUrl === imageUrl ? { ...item, imageUrl: "" } : item),
    appearance: { ...current.appearance, backgroundImageUrl: current.appearance.backgroundImageUrl === imageUrl ? "" : current.appearance.backgroundImageUrl },
  }));
}

export type PageMeta = { pageId: string; pageName: string; pageSlug: string; customDomain: string | null };

/** Iniciais do molde: maiúsculas, só letras (emoji do nome não entra). */
function initials(name: string) {
  const parts = name.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?";
}

/**
 * Perfil igual ao ZIP aprovado: avatar + Enviar foto, Nome exibido /
 * Nome interno lado a lado, Bio, card do selo. Redes sociais vêm logo
 * depois (SocialsEditor) e os campos extras atuais ficam no avançado
 * fechado (ProfileAdvancedFields), sem apagar função.
 * Nome exibido = profile.name; Nome interno = nome da presell (page.name),
 * salvo de verdade via updateMetadata ao sair do campo.
 */
export function ProfileEditor({ config, setConfig, pageMeta }: { config: PresellConfig; setConfig: ConfigSetter; pageMeta?: PageMeta }) {
  const update = <K extends keyof PresellConfig["profile"]>(key: K, value: PresellConfig["profile"][K]) => {
    setConfig(current => ({ ...current, profile: { ...current.profile, [key]: value } }));
  };
  const [internalName, setInternalName] = useState(pageMeta?.pageName ?? "");
  useEffect(() => { setInternalName(pageMeta?.pageName ?? ""); }, [pageMeta?.pageName]);
  const [uploading, setUploading] = useState(false);
  const upload = trpc.presell.images.upload.useMutation();
  const updateMetadata = trpc.presell.pages.updateMetadata.useMutation();
  const utils = trpc.useUtils();
  const avatarUrl = config.profile.avatar.url;

  const sendPhoto = async (file?: File) => {
    if (!file || !pageMeta) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      toast.error(file.size > 5 * 1024 * 1024 ? "O limite por imagem é 5 MB." : "Escolha um arquivo JPG, PNG ou WebP.");
      return;
    }
    setUploading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let offset = 0; offset < bytes.length; offset += 0x8000) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
      const mimeType = file.type as "image/jpeg" | "image/png" | "image/webp";
      const baseName = file.name.replace(/\.[^.]+$/, "") || "foto";
      const result = await uploadImageWithFallback(file, async () => (await upload.mutateAsync({ pageId: pageMeta.pageId, fileName: `${baseName}.${mimeType === "image/jpeg" ? "jpg" : mimeType === "image/png" ? "png" : "webp"}`, mimeType, dataBase64: window.btoa(binary) })).imageUrl, 800);
      setConfig(current => ({ ...current, profile: { ...current.profile, avatar: { ...current.profile.avatar, url: result.url, zoom: 1, positionX: 50, positionY: 50, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill" } } }));
      await utils.presell.images.list.invalidate({ pageId: pageMeta.pageId });
      toast.success(result.fallback ? FALLBACK_SAVED_MESSAGE : "Foto enviada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar a foto.");
    } finally { setUploading(false); }
  };

  const saveInternalName = async () => {
    if (!pageMeta) return;
    const name = internalName.trim();
    if (!name || name === pageMeta.pageName) { setInternalName(pageMeta.pageName); return; }
    try {
      await updateMetadata.mutateAsync({ pageId: pageMeta.pageId, name, slug: pageMeta.pageSlug, customDomain: pageMeta.customDomain });
      await Promise.all([utils.presell.pages.get.invalidate({ pageId: pageMeta.pageId }), utils.presell.pages.list.invalidate()]);
      toast.success("Nome interno salvo.");
    } catch (error) {
      setInternalName(pageMeta.pageName);
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar o nome interno.");
    }
  };

  return <div className="paridade-profile">
    <div className="paridade-avatar-row">
      <span className="paridade-avatar">{avatarUrl
        ? <img src={avatarUrl} alt="" style={{ ...mediaTransformStyle({ imagePositionX: config.profile.avatar.positionX, imagePositionY: config.profile.avatar.positionY, imageZoom: config.profile.avatar.zoom, imageRotation: config.profile.avatar.imageRotation, imageFlipX: config.profile.avatar.imageFlipX, imageFlipY: config.profile.avatar.imageFlipY, imageFitMode: config.profile.avatar.imageFitMode }), filter: config.profile.avatar.blurred ? `blur(${((config.profile.avatar.blurIntensity ?? 70) / 100) * 8}px)` : undefined, opacity: Math.min(100, Math.max(0, config.profile.avatar.opacity ?? 100)) / 100 }} />
        : <span className="paridade-avatar-initials">{initials(config.profile.name || pageMeta?.pageName || "")}</span>}</span>
      <div className="paridade-avatar-actions">
        <label className="paridade-btn-soft" style={{ display: "inline-flex", alignItems: "center", cursor: uploading || !pageMeta ? "not-allowed" : "pointer" }}>{uploading ? "Enviando…" : "Enviar foto"}
          <input type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" hidden disabled={uploading || !pageMeta}
            aria-label="Enviar foto de perfil" onChange={event => { void sendPhoto(event.target.files?.[0]); event.currentTarget.value = ""; }} />
        </label>
        {avatarUrl && <button type="button" className="paridade-secondary-button" style={{ marginLeft: 8, minHeight: 40 }}
          onClick={() => update("avatar", { ...config.profile.avatar, url: "" })}>Remover</button>}
        <small className="paridade-field-help">JPG, PNG ou WebP. Quadrada fica melhor.</small>
      </div>
    </div>
    <ToggleControl variant="card" label="Borrar foto de perfil" help="A foto de perfil fica borrada na prévia e na página pública"
      checked={config.profile.avatar.blurred === true}
      onChange={blurred => update("avatar", { ...config.profile.avatar, blurred })} />
    {config.profile.avatar.blurred && <RangeField label="Intensidade do borrão" value={config.profile.avatar.blurIntensity ?? 70} min={0} max={100} step={5} unit="%"
      onChange={blurIntensity => update("avatar", { ...config.profile.avatar, blurIntensity })} />}
    <RangeField label="Opacidade da foto" value={config.profile.avatar.opacity ?? 100} min={0} max={100} step={5} unit="%"
      onChange={opacity => update("avatar", { ...config.profile.avatar, opacity })} />
    <div className="paridade-two-cols">
      <EmojiField label="Nome exibido" value={config.profile.name} maxLength={240} onChange={name => update("name", name)} />
      <label className="field paridade-emoji-field">
        <span className="paridade-field-label">Nome interno</span>
        <input value={internalName} maxLength={240} disabled={!pageMeta}
          onChange={event => setInternalName(event.target.value)} onBlur={() => void saveInternalName()} />
        <small className="field-help paridade-field-help">Só aparece na sua lista de páginas</small>
      </label>
    </div>
    <EmojiField label="Bio" value={config.profile.description} maxLength={4000} multiline
      help="Suas quebras de linha aparecem exatamente assim na página."
      onChange={description => update("description", description)} />
    <ToggleControl variant="card" label="Selo de verificado" help="Um selo na cor do seu tema, ao lado do nome"
      checked={config.profile.showVerified}
      onChange={checked => setConfig(current => ({ ...current, profile: { ...current.profile, showVerified: checked, visibility: { ...current.profile.visibility, badge: checked } } }))} />
  </div>;
}

/** Campos extras atuais do perfil, recolhidos no avançado (sem apagar função). */
export function ProfileAdvancedFields({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const update = <K extends keyof PresellConfig["profile"]>(key: K, value: PresellConfig["profile"][K]) => {
    setConfig(current => ({ ...current, profile: { ...current.profile, [key]: value } }));
  };
  return <div className="editor-fields-grid molde-perfil-avancado">
    <Field label="Handle" value={config.profile.handle} maxLength={240} placeholder="@seuusuario" onChange={handle => update("handle", handle)} />
    <Field label="Subtítulo" value={config.profile.subtitle} maxLength={240} placeholder="Uma frase curta sobre você" onChange={subtitle => update("subtitle", subtitle)} />
    <Field label="Status" value={config.profile.status} maxLength={240} placeholder="Disponível para projetos" onChange={status => update("status", status)} />
    <Field label="Selo (texto)" value={config.profile.badge} maxLength={240} placeholder="Ex.: verificado, especialista" onChange={badge => update("badge", badge)} />
    <Field label="Texto auxiliar" value={config.profile.helper} maxLength={240} placeholder="Ex.: respondo em até 24h" onChange={helper => update("helper", helper)} />
    <Field label="Rodapé" value={config.profile.footer} maxLength={240} onChange={footer => update("footer", footer)} />
  </div>;
}

export function PhotosEditor({ pageId, config, setConfig, images }: { pageId: string; config: PresellConfig; setConfig: ConfigSetter; images: ImageRecord[] }) {
  const avatar = config.profile.avatar;
  const updateAvatar = <K extends keyof typeof avatar>(key: K, value: (typeof avatar)[K]) => {
    setConfig(current => ({ ...current, profile: { ...current.profile, avatar: { ...current.profile.avatar, [key]: value } } }));
  };
  // O MediaPicker usa os nomes imagePositionX/imageZoom/...; o avatar usa
  // positionX/positionY/zoom + imageRotation/imageFlipX/imageFlipY/imageFitMode.
  const applyAvatarTransform = (patch: Partial<{ imagePositionX: number; imagePositionY: number; imageZoom: number; imageRotation: number; imageFlipX: boolean; imageFlipY: boolean; imageFitMode: "fill" | "fit" | "free" }>) => {
    setConfig(current => ({
      ...current,
      profile: {
        ...current.profile,
        avatar: {
          ...current.profile.avatar,
          positionX: patch.imagePositionX ?? current.profile.avatar.positionX,
          positionY: patch.imagePositionY ?? current.profile.avatar.positionY,
          zoom: patch.imageZoom ?? current.profile.avatar.zoom,
          imageRotation: patch.imageRotation ?? current.profile.avatar.imageRotation,
          imageFlipX: patch.imageFlipX ?? current.profile.avatar.imageFlipX,
          imageFlipY: patch.imageFlipY ?? current.profile.avatar.imageFlipY,
          imageFitMode: patch.imageFitMode ?? current.profile.avatar.imageFitMode,
        },
      },
    }));
  };
  const resetAvatarTransform = { zoom: 1, positionX: 50, positionY: 50, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill" as const };
  return <>
    <Group title="Foto de perfil" description="Pré-visualize e recorte a imagem antes de enviá-la ao Storage.">
      <MediaPicker
        pageId={pageId}
        label="Foto de perfil"
        currentUrl={avatar.url}
        images={images}
        targetWidth={1200}
        targetHeight={1200}
        imagePositionX={avatar.positionX}
        imagePositionY={avatar.positionY}
        imageZoom={avatar.zoom}
        imageRotation={avatar.imageRotation}
        imageFlipX={avatar.imageFlipX}
        imageFlipY={avatar.imageFlipY}
        imageFitMode={avatar.imageFitMode}
        onTransformChange={applyAvatarTransform}
        onSelect={url => setConfig(current => ({ ...current, profile: { ...current.profile, avatar: { ...current.profile.avatar, url, ...resetAvatarTransform } } }))}
        onSelectExisting={url => setConfig(current => ({ ...current, profile: { ...current.profile, avatar: { ...current.profile.avatar, url, ...resetAvatarTransform } } }))}
        onRemoveImage={image => unlinkImageReferences(setConfig, image.imageUrl)}
      />
      <div className="editor-fields-grid">
        <ColorField label="Cor da borda" value={avatar.borderColor} onChange={borderColor => updateAvatar("borderColor", borderColor)} />
        <RangeField label="Espessura da borda" value={avatar.borderWidth} min={0} max={12} onChange={borderWidth => updateAvatar("borderWidth", borderWidth)} unit="px" />
        {/*
          Zoom e posição da foto não têm mais sliders aqui: o stage do
          MediaPicker acima já oferece zoom (roda/pinça/número), arraste
          para posicionar, rotação e espelho — os mesmos campos.
        */}
        <RangeField label="Brilho externo" value={avatar.glow} min={0} max={60} onChange={glow => updateAvatar("glow", glow)} unit="px" />
        <RangeField label="Sombra" value={avatar.shadow} min={0} max={60} onChange={shadow => updateAvatar("shadow", shadow)} unit="px" />
      </div>
    </Group>
    <MediaLibrary pageId={pageId} config={config} setConfig={setConfig} images={images} />
  </>;
}

/** Rótulo do provedor de armazenamento exibido no acervo — igual ao do dashboard. */
export function storageProviderLabel(provider?: string | null): string {
  return provider === "Cloudinary" ? "Armazenamento Cloudinary" : "Armazenamento local";
}

function MediaLibrary({ pageId, config, setConfig, images }: { pageId: string; config: PresellConfig; setConfig: ConfigSetter; images: ImageRecord[] }) {
  const [newImage, setNewImage] = useState("");
  // O acervo não tem enquadramento próprio persistido: o recorte é aplicado
  // quando a imagem é escolhida em perfil, destaque ou fundo. Este estado
  // local existe para que os controles do stage não sejam inertes aqui —
  // eles movem a prévia da imagem selecionada.
  const [libraryTransform, setLibraryTransform] = useState<{ imagePositionX: number; imagePositionY: number; imageZoom: number; imageRotation: number; imageFlipX: boolean; imageFlipY: boolean; imageFitMode: "fill" | "fit" | "free" }>({ imagePositionX: 50, imagePositionY: 50, imageZoom: 1, imageRotation: 0, imageFlipX: false, imageFlipY: false, imageFitMode: "fill" });
  const utils = trpc.useUtils();
  const confirm = useConfirm();
  const storageQuery = trpc.presell.storage.status.useQuery(undefined, { refetchOnWindowFocus: false });
  const remove = trpc.presell.images.delete.useMutation();
  const addLibraryImage = (url: string) => setNewImage(url);
  const removeImage = async (image: ImageRecord) => {
    if (!await confirm(`Remover “${image.fileName}” do acervo desta presell? O arquivo físico permanecerá no Storage gerenciado.`, { danger: true })) return;
    try {
      await remove.mutateAsync({ pageId, imageId: image.id });
      unlinkImageReferences(setConfig, image.imageUrl);
      await utils.presell.images.list.invalidate({ pageId });
      toast.success("Referência removida do acervo. O objeto permanece no Storage gerenciado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível remover a referência.");
    }
  };
  const usedBytes = images.reduce((sum, image) => sum + image.fileSize, 0);
  return <Group title="Acervo desta presell" description={`${images.length} arquivo(s) indexado(s) · ${(usedBytes / (1024 * 1024)).toFixed(2)} MB · ${storageProviderLabel(storageQuery.data?.provider)}`}>
    <MediaPicker pageId={pageId} label="Enviar ao acervo" currentUrl={newImage} images={images} targetWidth={1400} targetHeight={1000} imagePositionX={libraryTransform.imagePositionX} imagePositionY={libraryTransform.imagePositionY} imageZoom={libraryTransform.imageZoom} imageRotation={libraryTransform.imageRotation} imageFlipX={libraryTransform.imageFlipX} imageFlipY={libraryTransform.imageFlipY} imageFitMode={libraryTransform.imageFitMode} onTransformChange={patch => setLibraryTransform(current => ({ ...current, ...patch }))} onSelect={addLibraryImage} onRemoveImage={image => unlinkImageReferences(setConfig, image.imageUrl)} />
    {images.length === 0 ? <div className="empty-state-inline"><ImagePlus size={18} /><span>As imagens que você enviar para esta presell aparecerão aqui.</span></div> : <div className="asset-list">{images.map(image => <div className="asset-row" key={image.id}>
      <img src={image.imageUrl} alt={image.fileName} loading="lazy" width={54} height={54} />
      <div><strong>{image.fileName}</strong><small>{image.mimeType} · {(image.fileSize / (1024 * 1024)).toFixed(2)} MB</small></div>
      <button type="button" className="delete-btn" disabled={remove.isPending} aria-label={`Remover ${image.fileName} do acervo`} onClick={() => void removeImage(image)}><Trash2 size={15} /></button>
    </div>)}</div>}
  </Group>;
}

function TextEntry({ title, value, onValue, style, onStyle, appearance, multiline = false, help, itemStyleOverrides = false }: {
  title: string;
  value: string;
  onValue: (value: string) => void;
  style: TextStyle;
  onStyle: (value: TextStyle) => void;
  appearance: PresellConfig["appearance"];
  multiline?: boolean;
  help?: string;
  itemStyleOverrides?: boolean;
}) {
  return <Group title={title} description={help} className="text-entry-group">
    <Field label="Conteúdo" value={value} maxLength={multiline ? 4000 : 240} multiline={multiline} onChange={onValue} />
    <TextStyleEditor value={style} onChange={onStyle} appearance={appearance} itemStyleOverrides={itemStyleOverrides} showPreserveLineBreaks={multiline} />
  </Group>;
}

function SharedTextStyle({ title, style, onStyle, appearance, help, itemStyleOverrides = false, showPreserveLineBreaks = false }: { title: string; style: TextStyle; onStyle: (value: TextStyle) => void; appearance: PresellConfig["appearance"]; help: string; itemStyleOverrides?: boolean; showPreserveLineBreaks?: boolean }) {
  return <Group title={title} description={help} className="text-entry-group"><TextStyleEditor value={style} onChange={onStyle} appearance={appearance} itemStyleOverrides={itemStyleOverrides} showPreserveLineBreaks={showPreserveLineBreaks} /></Group>;
}

export function TextsEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const setStyle = (key: keyof PresellConfig["textStyles"], style: TextStyle) => setConfig(current => ({ ...current, textStyles: { ...current.textStyles, [key]: style } }));
  return <>
    {/*
      Os textos do perfil (nome, handle, subtítulo, descrição, status,
      auxiliar e rodapé) já são editados na seção Perfil — aqui eles
      apareciam de novo, com o mesmo campo "Conteúdo". Esta seção agora
      edita só o estilo de cada texto; o conteúdo fica em Perfil. O único
      conteúdo que só existe aqui é o título da seção de destaques.
    */}
    <SharedTextStyle title="Nome principal" style={config.textStyles.name} onStyle={value => setStyle("name", value)} appearance={config.appearance} help="Edite o texto na seção Perfil; aqui fica só o estilo." />
    <SharedTextStyle title="Handle" style={config.textStyles.handle} onStyle={value => setStyle("handle", value)} appearance={config.appearance} help="Edite o texto na seção Perfil; aqui fica só o estilo." />
    <SharedTextStyle title="Subtítulo" style={config.textStyles.subtitle} onStyle={value => setStyle("subtitle", value)} appearance={config.appearance} help="Edite o texto na seção Perfil; aqui fica só o estilo." />
    <SharedTextStyle title="Descrição" style={config.textStyles.description} onStyle={value => setStyle("description", value)} appearance={config.appearance} help="Edite o texto na seção Perfil; aqui fica só o estilo. A quebra de linha da bio aparece como digitada." />
    <SharedTextStyle title="Status" style={config.textStyles.status} onStyle={value => setStyle("status", value)} appearance={config.appearance} help="Edite o texto na seção Perfil; aqui fica só o estilo." />
    <SharedTextStyle title="Frase auxiliar" style={config.textStyles.helper} onStyle={value => setStyle("helper", value)} appearance={config.appearance} help="Edite o texto na seção Perfil; aqui fica só o estilo." />
    <TextEntry title="Título da seção de destaques" value={config.sectionTitles.highlights} onValue={value => setConfig(current => ({ ...current, sectionTitles: { ...current.sectionTitles, highlights: value } }))} style={config.textStyles.sectionTitle} onStyle={value => setStyle("sectionTitle", value)} appearance={config.appearance} />
    <SharedTextStyle title="Título dos botões" style={config.textStyles.buttonTitle} onStyle={value => setStyle("buttonTitle", value)} appearance={config.appearance} itemStyleOverrides help="Edite conteúdo, cor, tamanho e peso em cada botão. Estes controles afetam a família tipográfica e o restante do estilo compartilhado." />
    <SharedTextStyle title="Descrição dos botões" style={config.textStyles.buttonDescription} onStyle={value => setStyle("buttonDescription", value)} appearance={config.appearance} help="O conteúdo fica em cada botão; este estilo é compartilhado." />
    <SharedTextStyle title="Título dos destaques" style={config.textStyles.highlightTitle} onStyle={value => setStyle("highlightTitle", value)} appearance={config.appearance} help="Edite o título no próprio destaque; este estilo visual é compartilhado." />
    <SharedTextStyle title="Categoria dos destaques" style={config.textStyles.highlightCategory} onStyle={value => setStyle("highlightCategory", value)} appearance={config.appearance} help="Edite a categoria no próprio destaque; este estilo visual é compartilhado." />
    <SharedTextStyle title="Descrição dos destaques" style={config.textStyles.highlightDescription} onStyle={value => setStyle("highlightDescription", value)} appearance={config.appearance} help="Edite a descrição no próprio destaque; este estilo visual é compartilhado." showPreserveLineBreaks />
    <SharedTextStyle title="Identificação dos destaques" style={config.textStyles.highlightLabel} onStyle={value => setStyle("highlightLabel", value)} appearance={config.appearance} help="Edite o rótulo no próprio destaque; este estilo visual é compartilhado." />
    <SharedTextStyle title="Rodapé" style={config.textStyles.footer} onStyle={value => setStyle("footer", value)} appearance={config.appearance} help="Edite o texto na seção Perfil; aqui fica só o estilo." />
  </>;
}
