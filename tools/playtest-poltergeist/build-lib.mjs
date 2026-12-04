import { mkdir, readFile, writeFile } from 'node:fs/promises';
import module from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Base names of the app modules copied into lib/, in dependency order. */
export const LIB_MODULES = ['format', 'readFile', 'timeline', 'pair', 'reported'];

/** The command that rewrites lib/ from src/capture. */
export const REGENERATE = 'node tools/playtest-poltergeist/build-lib.mjs';

const SOURCE_DIR = new URL('../../src/capture/', import.meta.url);
const LIB_DIR = new URL('./lib/', import.meta.url);

// Relative specifiers in `from '...'` (import and export) and `import('...')`, not already ending in .js.
const RELATIVE_SPECIFIER = /(\bfrom\s*|\bimport\s*\(\s*)(['"])(\.{1,2}\/[^'"]+?)(?<!\.js)\2/g;

/** Appends .js to relative specifiers in from '...' and import('...'); leaves bare and .js specifiers alone. */
export function rewriteSpecifiers(text) {
  return text.replace(RELATIVE_SPECIFIER, (_match, lead, quote, specifier) => `${lead}${quote}${specifier}.js${quote}`);
}

let stripper;

/** Picks typescript.transpileModule when the installed package has it, otherwise Node's built-in stripper. */
async function getStripper() {
  if (stripper) return stripper;
  let ts;
  try {
    const imported = await import('typescript');
    ts = typeof imported.transpileModule === 'function' ? imported : imported.default;
  } catch {
    ts = undefined;
  }
  if (ts && typeof ts.transpileModule === 'function') {
    stripper = (text, fileName) =>
      ts.transpileModule(text, {
        fileName,
        compilerOptions: {
          module: ts.ModuleKind.ESNext,
          target: ts.ScriptTarget.ES2022,
          verbatimModuleSyntax: false,
        },
      }).outputText;
  } else if (typeof module.stripTypeScriptTypes === 'function') {
    stripper = (text) => module.stripTypeScriptTypes(text, { mode: 'strip' });
  } else {
    throw new Error(
      'I need the typescript package with transpileModule, or Node 22.13 or later for module.stripTypeScriptTypes, to build lib/.',
    );
  }
  return stripper;
}

function header(source) {
  return `// Generated from ${source} by tools/playtest-poltergeist/build-lib.mjs. Do not edit. Regenerate with: ${REGENERATE}`;
}

/** Returns [{name: "format.js", source: "src/capture/format.ts", text}] without touching disk. */
export async function generateLib() {
  const strip = await getStripper();
  const files = [];
  for (const base of LIB_MODULES) {
    const source = `src/capture/${base}.ts`;
    const raw = (await readFile(new URL(`${base}.ts`, SOURCE_DIR), 'utf8')).replace(/\r\n?/g, '\n');
    const body = rewriteSpecifiers(strip(raw, `${base}.ts`).replace(/\r\n?/g, '\n'));
    const text = `${header(source)}\n${body.replace(/\n*$/, '')}\n`;
    files.push({ name: `${base}.js`, source, text });
  }
  return files;
}

/** Writes generateLib() output to tools/playtest-poltergeist/lib/. */
export async function writeLib() {
  const files = await generateLib();
  await mkdir(LIB_DIR, { recursive: true });
  const written = [];
  for (const file of files) {
    const target = new URL(file.name, LIB_DIR);
    await writeFile(target, file.text, 'utf8');
    written.push(fileURLToPath(target));
  }
  return written;
}

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  for (const path of await writeLib()) console.log(path);
}
