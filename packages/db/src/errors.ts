export type WriteFailure = 'disk-full' | 'busy' | 'read-only' | 'other';

export function errorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return typeof error === 'string' ? error : JSON.stringify(error);
}

export function classifyWriteError(error: unknown): WriteFailure {
  const text = errorText(error).toLowerCase();
  if (text.includes('sqlite_full') || text.includes('disk is full') || text.includes('no space')) {
    return 'disk-full';
  }
  if (text.includes('sqlite_busy') || text.includes('locked') || text.includes('busy')) {
    return 'busy';
  }
  if (text.includes('readonly') || text.includes('read-only') || text.includes('permission')) {
    return 'read-only';
  }
  return 'other';
}
