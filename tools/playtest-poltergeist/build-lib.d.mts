export const LIB_MODULES: readonly string[];
export const REGENERATE: string;
export function rewriteSpecifiers(text: string): string;
export interface GeneratedLibFile {
  name: string;
  source: string;
  text: string;
}
export function generateLib(): Promise<GeneratedLibFile[]>;
export function writeLib(): Promise<string[]>;
