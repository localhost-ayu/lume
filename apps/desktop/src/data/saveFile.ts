import type { ExportedFile } from '@lume/ui';
import { invoke, isTauri } from '@tauri-apps/api/core';

export type SavedFile = { where: 'path'; path: string } | { where: 'download'; name: string };

function download(file: ExportedFile): SavedFile {
  const url = URL.createObjectURL(new Blob([file.contents], { type: file.mimeType }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return { where: 'download', name: file.fileName };
}

export async function saveFile(file: ExportedFile): Promise<SavedFile> {
  if (!isTauri()) {
    return download(file);
  }
  const path =
    typeof file.contents === 'string'
      ? await invoke<string>('save_export', { fileName: file.fileName, contents: file.contents })
      : await invoke<string>('save_export_bytes', {
          fileName: file.fileName,
          contents: Array.from(file.contents),
        });
  return { where: 'path', path };
}
