import { defaultWindowIcon } from '@tauri-apps/api/app';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useEffect } from 'react';

function pngBytes(dataUrl: string): Uint8Array {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function applyWindowIcon(mark: string | null) {
  const icon = mark ? pngBytes(mark) : await defaultWindowIcon();
  if (icon) {
    await getCurrentWindow().setIcon(icon);
  }
}

export function useWindowIcon(mark: string | null) {
  useEffect(() => {
    if (isTauri()) {
      applyWindowIcon(mark).catch((error: unknown) => console.error(error));
    }
  }, [mark]);
}
