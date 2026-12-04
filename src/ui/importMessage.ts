import type { ImportError } from '../recording';

export const emptyRecordingFile = 'Empty file. Bring me a saved JSON run.';

export function unreadableRecordingFile(cause: unknown): string {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return `I can’t read that file (${reason}). Pick another.`;
}

export function rejectedRecording(error: ImportError): string {
  switch (error.kind) {
    case 'invalid-json':
    case 'invalid-field':
    case 'unsupported-version':
      return `Bring me a valid JSON run (${error.message}).`;
    default:
      return `I can’t store this run (${error.message}). Try a fresh browser profile.`;
  }
}
