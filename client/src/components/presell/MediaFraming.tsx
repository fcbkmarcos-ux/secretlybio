import { useEffect, useMemo, useRef, useState } from "react";
import { Grid3x3, Minus, Plus, Redo2, RotateCcw, Scan, Undo2 } from "lucide-react";
import {
  ASPECT_PRESETS, DEFAULT_TRANSFORM, POSITION_PRESETS, arrowPatch, clampMedia,
  qualityEstimate, roundStep, sameTransform, steppedValue, wheelZoomPatch,
  type MediaTransform,
} from "./media-transform";

/** Número legível pt-BR, sem cauda de float (0,699999… vira 0,70). */
export function formatMediaNumber(value: number, step: number): string {
  const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
  return value.toFixed(decimals).replace(".", ",");
}

function NumericRange({ label, value, min, max, step, unit, onChange }: {
  label: string; value: number; min: number; max: number; step: number; unit: string;
  onChange: (value: number) => void;
}) {
  const rounded = roundStep(value, step);
  const setValue = (next: number) =>
    onChange(clampMedia(roundStep(Number.isFinite(next) ? next : min, step), min, max));
  const bump = (direction: 1 | -1) => (event: React.MouseEvent) =>
    setValue(steppedValue(value, step, direction, event.shiftKey, min, max));
  return (
    <label className="range-field">
      <span>{label}<output>{formatMediaNumber(value, step)}{unit}</output></span>
      <div className="numeric-range-controls">
        <button type="button" className="media-bump" aria-label={`Diminuir ${label} (Shift = passo maior)`} title="Passo fino · Shift = passo maior" onClick={bump(-1)}><Minus size={12} /></button>
        <input type="range" min={min} max={max} step={step} value={rounded}
          onChange={event => setValue(Number(event.target.value))} />
        <button type="button" className="media-bump" aria-label={`Aumentar ${label} (Shift = passo maior)`} title="Passo fino · Shift = passo maior" onClick={bump(1)}><Plus size={12} /></button>
        <input aria-label={`${label} numérico`} type="number" min={min} max={max} step={step} value={rounded}
          onChange={event => setValue(Number(event.target.value))} />
      </div>
    </label>
  );
}

/**
 * Sistema único de enquadramento preciso do painel: palco arrastável
 * (mouse/toque/pinça), grade, proporções, presets, passos finos −/+ com
 * Shift, setas 0,1%, roda zoom no cursor, qualidade estimada e
 * desfazer/refazer. Serve para foto e vídeo (vídeo toca mudo em loop
 * enquanto edita) — usado em perfil, destaque, carrossel, fundo, capa,
 * botão card, blocos e compartilhamento.
 */
export function MediaFraming({ url, kind = "image", label, targetWidth, targetHeight, transform, onTransformChange }: {
  url: string;
  kind?: "image" | "video";
  label: string;
  targetWidth: number;
  targetHeight: number;
  transform: MediaTransform;
  onTransformChange: (patch: Partial<MediaTransform>) => void;
}) {
  const { imagePositionX, imagePositionY, imageZoom, imageRotation, imageFlipX, imageFlipY, imageFitMode } = transform;
  const [showGuides, setShowGuides] = useState(true);
  const [aspectId, setAspectId] = useState<string>("livre");
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchStart = useRef<{ distance: number; zoom: number } | null>(null);
  const dragStart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  // Desfazer/refazer do enquadramento: pilha local de retratos, com
  // agrupamento de arrastes (só guarda um retrato a cada pausa de 700ms).
  const history = useRef<{ past: MediaTransform[]; future: MediaTransform[]; lastPush: number }>(
    { past: [], future: [], lastPush: 0 });
  const [, setHistoryTick] = useState(0);
  const applyingHistory = useRef(false);
  const patch = (next: Partial<MediaTransform>) => {
    if (!applyingHistory.current) {
      const now = Date.now();
      if (now - history.current.lastPush > 700) {
        history.current.past.push(transform);
        if (history.current.past.length > 50) history.current.past.shift();
        history.current.future = [];
        history.current.lastPush = now;
        setHistoryTick(tick => tick + 1);
      }
    }
    onTransformChange(next);
  };
  const undo = () => {
    const previous = history.current.past.pop();
    if (!previous) return;
    history.current.future.push(transform);
    applyingHistory.current = true;
    onTransformChange(previous);
    applyingHistory.current = false;
    history.current.lastPush = 0;
    setHistoryTick(tick => tick + 1);
  };
  const redo = () => {
    const next = history.current.future.pop();
    if (!next) return;
    history.current.past.push(transform);
    applyingHistory.current = true;
    onTransformChange(next);
    applyingHistory.current = false;
    history.current.lastPush = 0;
    setHistoryTick(tick => tick + 1);
  };

  useEffect(() => { setNatural(null); }, [url]);

  const style = useMemo(() => ({
    objectFit: imageFitMode === "fit" ? "contain" as const : "cover" as const,
    objectPosition: `${imagePositionX}% ${imagePositionY}%`,
    transform: `translate(${(imagePositionX - 50) / 2}%, ${(imagePositionY - 50) / 2}%) scale(${imageZoom}) rotate(${imageRotation}deg) scaleX(${imageFlipX ? -1 : 1}) scaleY(${imageFlipY ? -1 : 1})`,
    transformOrigin: `${imagePositionX}% ${imagePositionY}%`,
  }), [imageFitMode, imagePositionX, imagePositionY, imageZoom, imageRotation, imageFlipX, imageFlipY]);

  const aspectRatio = ASPECT_PRESETS.find(preset => preset.id === aspectId)?.ratio ?? null;
  const stageRatio = aspectRatio ?? targetWidth / targetHeight;
  const quality = natural ? qualityEstimate(natural.width, natural.height, targetWidth, targetHeight, imageZoom) : null;
  const updateZoom = (value: number) => patch({ imageZoom: roundStep(clampMedia(value, 0.1, 5), 0.01) });

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1)
      dragStart.current = { x: event.clientX, y: event.clientY, px: imagePositionX, py: imagePositionY };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchStart.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), zoom: imageZoom };
    }
  };
  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinchStart.current) {
      const [a, b] = [...pointers.current.values()];
      updateZoom(pinchStart.current.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinchStart.current.distance);
    } else if (dragStart.current && pointers.current.size === 1) {
      // Arraste preciso: 1px de mouse ≈ 0,33% (Shift = ajuste bem fino, 0,05%).
      const divisor = event.shiftKey ? 20 : 3;
      patch({
        imagePositionX: roundStep(clampMedia(dragStart.current.px - (event.clientX - dragStart.current.x) / divisor, 0, 100), 0.1),
        imagePositionY: roundStep(clampMedia(dragStart.current.py - (event.clientY - dragStart.current.y) / divisor, 0, 100), 0.1),
      });
    }
  };
  const onPointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinchStart.current = null;
    if (!pointers.current.size) dragStart.current = null;
  };
  const onWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const cursorX = clampMedia((event.clientX - rect.left) / rect.width, 0, 1);
    const cursorY = clampMedia((event.clientY - rect.top) / rect.height, 0, 1);
    patch(wheelZoomPatch(imageZoom, imagePositionX, imagePositionY, cursorX, cursorY, event.deltaY < 0, event.shiftKey));
  };
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) redo(); else undo();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "y") {
      event.preventDefault(); redo(); return;
    }
    const arrow = arrowPatch(event.key, event.shiftKey, imagePositionX, imagePositionY);
    if (arrow) { event.preventDefault(); patch(arrow); }
  };
  const reset = () => patch({ ...DEFAULT_TRANSFORM });
  const isDefault = sameTransform(transform, DEFAULT_TRANSFORM);
  const mediaLabel = kind === "video" ? "Vídeo" : "Foto";

  return <>
    <div className="media-editor-stage" tabIndex={0} role="application"
      aria-label={`Enquadrar ${label}: arraste, setas do teclado movem 0,1% (Shift 1%), roda do mouse dá zoom no cursor`}
      style={{ aspectRatio: `${stageRatio}` }}
      onWheel={onWheel} onKeyDown={onKeyDown}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove}
      onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
      {kind === "video"
        ? <video src={url} autoPlay muted loop playsInline preload="metadata" draggable={false} style={style}
            aria-label={`Prévia: ${label}`}
            onLoadedMetadata={event => setNatural({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight })} />
        : <img src={url} alt={`Prévia: ${label}`} draggable={false} style={style}
            onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} />}
      {showGuides && <>
        <div className="media-guides media-guides-grid" aria-hidden="true"><i /><i /><i /><i /></div>
        <div className="media-guides media-guides-center" aria-hidden="true" />
      </>}
      <span className="media-preview-tag">Arraste · setas 0,1% · roda = zoom no cursor</span>
    </div>

    <div className="media-transform-controls">
      <NumericRange label={`Zoom · ${Math.round(imageZoom * 100)}%`} value={imageZoom}
        min={0.1} max={5} step={0.01} onChange={updateZoom} unit="×" />
      <div className="media-step-row">
        <button type="button" onClick={() => patch({ imageFitMode: "fit" })}>Ajustar</button>
        <button type="button" onClick={() => patch({ imageFitMode: "fill" })}>Preencher</button>
        <button type="button" onClick={() => patch({ imageFitMode: "free" })}><Scan size={14} />Livre</button>
        <button type="button" aria-pressed={showGuides} className={showGuides ? "media-toggle-on" : ""}
          title="Grade de terços e linhas de centro" onClick={() => setShowGuides(current => !current)}>
          <Grid3x3 size={14} />Grade
        </button>
        <button type="button" disabled={!history.current.past.length} title="Desfazer enquadramento (Ctrl+Z)" onClick={undo}><Undo2 size={14} />Desfazer</button>
        <button type="button" disabled={!history.current.future.length} title="Refazer enquadramento (Ctrl+Y)" onClick={redo}><Redo2 size={14} />Refazer</button>
        <button type="button" disabled={isDefault} onClick={reset}><RotateCcw size={14} />Restaurar</button>
      </div>

      <div className="media-step-row" role="group" aria-label="Proporção do enquadramento">
        <span className="media-row-label">Proporção</span>
        {ASPECT_PRESETS.map(preset => (
          <button key={preset.id} type="button" aria-pressed={aspectId === preset.id}
            className={aspectId === preset.id ? "media-toggle-on" : ""}
            title={preset.ratio ? `Ver o enquadramento em ${preset.label}` : "Proporção do bloco"}
            onClick={() => setAspectId(preset.id)}>{preset.label}</button>
        ))}
      </div>

      <div className="media-step-row media-range-row">
        <NumericRange label="Posição X" value={imagePositionX - 50} min={-50} max={50} step={0.1}
          onChange={value => patch({ imagePositionX: clampMedia(value + 50, 0, 100) })} unit="%" />
        <NumericRange label="Posição Y" value={imagePositionY - 50} min={-50} max={50} step={0.1}
          onChange={value => patch({ imagePositionY: clampMedia(value + 50, 0, 100) })} unit="%" />
        <NumericRange label="Rotação" value={imageRotation} min={-180} max={180} step={0.1}
          onChange={value => patch({ imageRotation: value })} unit="°" />
      </div>

      <div className="media-step-row">
        <span className="media-row-label">{mediaLabel}</span>
        <button type="button" onClick={() => patch({ imagePositionX: 50, imagePositionY: 50 })}>Centralizar</button>
        {POSITION_PRESETS.map(preset => (
          <button key={preset.id} type="button"
            onClick={() => patch({ imagePositionY: preset.imagePositionY })}>{preset.label}</button>
        ))}
        <button type="button" onClick={() => patch({ imageRotation: clampMedia(roundStep(imageRotation - 90, 0.1), -180, 180) })}>−90°</button>
        <button type="button" onClick={() => patch({ imageRotation: clampMedia(roundStep(imageRotation + 90, 0.1), -180, 180) })}>+90°</button>
        <button type="button" aria-pressed={imageFlipX} className={imageFlipX ? "media-toggle-on" : ""}
          onClick={() => patch({ imageFlipX: !imageFlipX })}>Espelhar H</button>
        <button type="button" aria-pressed={imageFlipY} className={imageFlipY ? "media-toggle-on" : ""}
          onClick={() => patch({ imageFlipY: !imageFlipY })}>Espelhar V</button>
      </div>

      <p className="media-quality">
        {natural
          ? <>Original {natural.width} × {natural.height} · alvo {targetWidth} × {targetHeight}
              {quality && <> · qualidade estimada <strong>{quality.label}</strong> ({quality.percent}%)</>}</>
          : <>Alvo {targetWidth} × {targetHeight}</>}
        {" "}· passo fino nos −/+ e nas setas, Shift = passo maior
      </p>
    </div>
  </>;
}
