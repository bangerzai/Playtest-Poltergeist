// @vitest-environment node
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  LIB_MODULES,
  REGENERATE,
  generateLib,
  rewriteSpecifiers,
} from '../../tools/playtest-poltergeist/build-lib.mjs';

/** The two node:fs/promises calls this test uses; the project has no Node type definitions. */
interface LibFs {
  readFile(path: URL, encoding: 'utf8'): Promise<string>;
  stat(path: URL): Promise<{ mtimeMs: number }>;
}

const FS_MODULE: string = 'node:fs/promises';
const fs = (await import(/* @vite-ignore */ FS_MODULE)) as LibFs;

const LIB_DIR = new URL('../../tools/playtest-poltergeist/lib/', import.meta.url);
const EXPECTED_NAMES = ['format.js', 'readFile.js', 'timeline.js', 'pair.js', 'reported.js'];

/** Reads a lib/ file as text with LF line endings, or undefined when it is missing. */
async function readOnDisk(name: string): Promise<string | undefined> {
  try {
    return (await fs.readFile(new URL(name, LIB_DIR), 'utf8')).replace(/\r\n?/g, '\n');
  } catch (error) {
    if ((error as { code?: unknown }).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** Content and modification time of every lib/ file, to show the test wrote nothing. */
async function snapshotLib(): Promise<Record<string, { text: string | undefined; mtimeMs: number | undefined }>> {
  const snapshot: Record<string, { text: string | undefined; mtimeMs: number | undefined }> = {};
  for (const name of EXPECTED_NAMES) {
    const text = await readOnDisk(name);
    const mtimeMs = text === undefined ? undefined : (await fs.stat(new URL(name, LIB_DIR))).mtimeMs;
    snapshot[name] = { text, mtimeMs };
  }
  return snapshot;
}

describe('tools/playtest-poltergeist/lib is generated from src/capture', () => {
  it('generates the five modules in order, each from the source with the same base name', async () => {
    const files = await generateLib();
    expect(LIB_MODULES).toEqual(['format', 'readFile', 'timeline', 'pair', 'reported']);
    expect(files.map((file) => file.name)).toEqual(EXPECTED_NAMES);
    expect(files.map((file) => file.source)).toEqual(LIB_MODULES.map((base) => `src/capture/${base}.ts`));
  });

  it('starts each file with a header naming its source and the regenerate command', async () => {
    expect(REGENERATE).toBe('node tools/playtest-poltergeist/build-lib.mjs');
    for (const file of await generateLib()) {
      const [first] = file.text.split('\n');
      expect(first).toBe(
        `// Generated from ${file.source} by tools/playtest-poltergeist/build-lib.mjs. Do not edit. ` +
          'Regenerate with: node tools/playtest-poltergeist/build-lib.mjs',
      );
    }
  });

  it('generates identical output on repeated runs', async () => {
    expect(await generateLib()).toEqual(await generateLib());
  });

  it('matches the files on disk and writes nothing', async () => {
    const before = await snapshotLib();
    const files = await generateLib();
    const stale: string[] = [];
    for (const file of files) {
      if (before[file.name]?.text !== file.text) {
        stale.push(`${file.name} is stale. Run: ${REGENERATE}`);
      }
    }
    expect(stale.join('\n'), stale.join('\n')).toBe('');
    expect(await snapshotLib()).toEqual(before);
  });

  it('imports each generated module under the node environment', async () => {
    for (const name of EXPECTED_NAMES) {
      const href = new URL(name, LIB_DIR).href;
      const loaded = (await import(/* @vite-ignore */ href)) as Record<string, unknown>;
      expect(Object.keys(loaded).length, `${name} exports nothing`).toBeGreaterThan(0);
    }
  });
});

/** One specifier: the text in the source and the text expected after rewriting. */
interface SpecifierCase {
  input: string;
  expected: string;
  relative: boolean;
}

const segment = fc.stringMatching(/^[a-zA-Z0-9_-]{1,8}$/);
const relativePrefix = fc.constantFrom('./', '../', '../../');
const relativePath = fc
  .tuple(relativePrefix, fc.array(segment, { minLength: 1, maxLength: 3 }))
  .map(([prefix, parts]) => `${prefix}${parts.join('/')}`);

const specifierCase: fc.Arbitrary<SpecifierCase> = fc.oneof(
  relativePath.map((path) => ({ input: path, expected: `${path}.js`, relative: true })),
  relativePath.map((path) => ({ input: `${path}.js`, expected: `${path}.js`, relative: true })),
  fc
    .oneof(
      segment,
      fc.tuple(segment, segment).map(([scope, name]) => `@${scope}/${name}`),
      segment.map((name) => `node:${name}`),
      fc.tuple(segment, segment).map(([name, file]) => `${name}/${file}.js`),
    )
    .map((bare) => ({ input: bare, expected: bare, relative: false })),
);

/** Builds one statement around a specifier, so input and expected differ only inside the quotes. */
const statement = fc
  .tuple(
    fc.constantFrom(
      (s: string) => `import { a, b } from ${s};`,
      (s: string) => `import type { T } from${s};`,
      (s: string) => `import * as ns from ${s};`,
      (s: string) => `export { x } from ${s};`,
      (s: string) => `export * from  ${s};`,
      (s: string) => `const m = await import(${s});`,
      (s: string) => `const n = import( ${s} );`,
    ),
    fc.constantFrom("'", '"'),
    specifierCase,
  )
  .map(([wrap, quote, spec]) => ({
    input: wrap(`${quote}${spec.input}${quote}`),
    expected: wrap(`${quote}${spec.expected}${quote}`),
    spec,
  }));

describe('rewriteSpecifiers', () => {
  // Feature: agent-reads-captures, Property 1: Relative specifiers gain .js exactly once
  // **Validates: Requirements 1.3**
  it('adds .js to every relative specifier exactly once, leaves bare ones alone and is idempotent', () => {
    fc.assert(
      fc.property(
        fc.array(statement, { minLength: 1, maxLength: 8 }),
        fc.constantFrom('\n', '\n\n', '\n// note\n'),
        (statements, separator) => {
          const input = statements.map((s) => s.input).join(separator);
          const expected = statements.map((s) => s.expected).join(separator);
          const once = rewriteSpecifiers(input);

          // Only the specifiers change, each in the expected way.
          expect(once).toBe(expected);
          for (const { spec } of statements) {
            if (spec.relative) {
              expect(spec.expected.endsWith('.js')).toBe(true);
              expect(spec.expected.endsWith('.js.js')).toBe(false);
            }
          }
          // Rewriting again changes nothing.
          expect(rewriteSpecifiers(once)).toBe(once);
        },
      ),
      { numRuns: 100 },
    );
  });
});
