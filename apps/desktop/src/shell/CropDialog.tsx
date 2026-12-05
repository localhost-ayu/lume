import {
  cropRect,
  initialCropView,
  maxCropZoom,
  panCropView,
  zoomCropView,
  type CropRect,
  type CropView,
} from '@lume/core';
import { useSettings } from '@lume/ui';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { drawCrop } from '../data/cropImage';
import { Overlay } from './Overlay';

export type CropRequest = {
  image: ImageBitmap;
  aspect: number;
  round: boolean;
  title: string;
  onConfirm: (rect: CropRect) => void;
};

const frameArea = 360 * 360;
const maxFrameWidth = 512;
const keyStep = 12;
const zoomStep = 1.1;

function frameSize(aspect: number) {
  const width = Math.min(maxFrameWidth, Math.sqrt(frameArea * aspect));
  return { width: Math.round(width), height: Math.round(width / aspect) };
}

export function CropDialog({
  request,
  onClose,
}: {
  request: CropRequest | null;
  onClose: () => void;
}) {
  return (
    <Overlay open={request !== null} onClose={onClose} label={request?.title ?? ''}>
      {request && <CropBody request={request} onClose={onClose} />}
    </Overlay>
  );
}

function CropBody({ request, onClose }: { request: CropRequest; onClose: () => void }) {
  const { t } = useSettings();
  const { image, aspect, round, title, onConfirm } = request;
  const [view, setView] = useState<CropView>(initialCropView);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const frame = frameSize(aspect);
  const size = { width: image.width, height: image.height };

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) {
      return;
    }
    const scale = window.devicePixelRatio || 1;
    canvas.width = frame.width * scale;
    canvas.height = frame.height * scale;
    drawCrop(context, image, cropRect(size, aspect, view), canvas.width, canvas.height);
  });

  const pan = (dx: number, dy: number) =>
    setView((current) => panCropView(size, aspect, current, frame.width, dx, dy));
  const zoomTo = (zoom: number) => setView((current) => zoomCropView(size, aspect, current, zoom));

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY };
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const last = dragRef.current;
    if (!last) {
      return;
    }
    dragRef.current = { x: event.clientX, y: event.clientY };
    pan(event.clientX - last.x, event.clientY - last.y);
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [keyStep, 0],
      ArrowRight: [-keyStep, 0],
      ArrowUp: [0, keyStep],
      ArrowDown: [0, -keyStep],
    };
    const move = moves[event.key];
    if (move) {
      event.preventDefault();
      pan(move[0], move[1]);
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      zoomTo(view.zoom * zoomStep);
    } else if (event.key === '-') {
      event.preventDefault();
      zoomTo(view.zoom / zoomStep);
    }
  }

  return (
    <form
      className="overlay-body crop"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(cropRect(size, aspect, view));
        onClose();
      }}
    >
      <h2 className="detail-label">{title}</h2>
      <canvas
        ref={canvasRef}
        className="crop-frame"
        data-round={round || undefined}
        style={{ width: frame.width, height: frame.height }}
        tabIndex={0}
        role="img"
        aria-label={t('crop.frame')}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => (dragRef.current = null)}
        onPointerCancel={() => (dragRef.current = null)}
        onWheel={(event) => zoomTo(event.deltaY < 0 ? view.zoom * zoomStep : view.zoom / zoomStep)}
        onKeyDown={onKeyDown}
      />
      <label className="crop-zoom">
        <span className="profile-row-title">{t('crop.zoom')}</span>
        <input
          type="range"
          min={1}
          max={maxCropZoom}
          step={0.01}
          value={view.zoom}
          aria-valuetext={`${Math.round(view.zoom * 100)}%`}
          onChange={(event) => zoomTo(Number(event.target.value))}
        />
      </label>
      <p className="muted crop-hint">{t('crop.hint')}</p>
      <div className="dialog-actions">
        <button className="button" data-variant="ghost-border" type="button" onClick={onClose}>
          {t('crop.cancel')}
        </button>
        <button className="button" data-variant="primary" type="submit" autoFocus>
          {t('crop.confirm')}
        </button>
      </div>
    </form>
  );
}
