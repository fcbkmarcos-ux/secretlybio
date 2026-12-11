import { useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { PresellConfig, TextStyle } from "@shared/presell";
import { trpc } from "@/lib/trpc";
import { ColorField, Field, Group, RangeField, SelectField, TextStyleEditor, Toggle } from "./EditorControls";
import { MediaPicker } from "./MediaPicker";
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

export function ProfileEditor({ config, setConfig }: { config: PresellConfig; setConfig: ConfigSetter }) {
  const update = <K extends keyof PresellConfig["profile"]>(key: K, value: PresellConfig["profile"][K]) => {
    setConfig(current => ({ ...current, profile: { ...current.profile, [key]: value } }));
  };
  return <>
    <Group title="Perfil público" description="Esses dados aparecem somente na presell que você está editando.">
      <div className="editor-fields-grid">
        <Field label="Nome" value={config.profile.name} maxLength={240} placeholder="Seu nome ou marca" onChange={name => update("name", name)} />
        <Field label="Handle" value={config.profile.handle} maxLength={240} placeholder="@seuusuario" onChange={handle => update("handle", handle)} />
        <Field label="Subtítulo" value={config.profile.subtitle} maxLength={240} placeholder="Uma frase curta sobre você" onChange={subtitle => update("subtitle", subtitle)} />
        <Field label="Status" value={config.profile.status} maxLength={240} placeholder="Disponível para projetos" onChange={status => update("status", status)} />
        <Field label="Selo" value={config.profile.badge} maxLength={240} placeholder="Ex.: verificado, especialista" onChange={badge => update("badge", badge)} />
        <Field label="Texto auxiliar" value={config.profile.helper} maxLength={240} placeholder="Ex.: respondo em até 24h" onChange={helper => update("helper", helper)} />
        <Field label="Descrição" value={config.profile.description} maxLength={4000} multiline placeholder="Conte o que você faz, em suas palavras." onChange={description => update("description", description)} />
        <Field label="Rodapé" value={config.profile.footer} maxLength={240} onChange={footer => update("footer", footer)} />
      </div>
      {/*
        Visibilidade: antes havia aqui um segundo conjunto de 12 interruptores
        ("Visibilidade por campo") duplicando os de Layout ("Visibilidade das
        seções") — a página pública exige os dois ligados, então eram dois
        controles para o mesmo efeito. Agora a visibilidade das seções vive
        só em Layout; aqui fica apenas o selo, que não existe em Layout.
        Os campos antigos de profile.visibility continuam no schema por
        compatibilidade e são sincronizados pelo controle de Layout.
      */}
      <Toggle label="Exibir selo" checked={config.profile.visibility.badge} onChange={checked => update("visibility", { ...config.profile.visibility, badge: checked })} />
    </Group>
  </>;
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
        <SelectField label="Formato" value={avatar.shape} options={[
          { value: "circle", label: "Circular" }, { value: "rounded", label: "Cantos arredondados" }, { value: "square", label: "Quadrado" },
        ]} onChange={shape => updateAvatar("shape", shape)} />
        <ColorField label="Cor da borda" value={avatar.borderColor} onChange={borderColor => updateAvatar("borderColor", borderColor)} />
        <RangeField label="Tamanho" value={avatar.size} min={48} max={220} onChange={size => updateAvatar("size", size)} unit="px" />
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
    <SharedTextStyle title="Descrição" style={config.textStyles.description} onStyle={value => setStyle("description", value)} appearance={config.appearance} help="Edite o texto na seção Perfil; aqui fica só o estilo." showPreserveLineBreaks />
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
