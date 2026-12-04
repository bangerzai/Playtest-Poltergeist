# Design Document

## Overview

This spec adds property-based checks over code two other agents wrote without a spec: the video recorder (`tools/poltergeist-recorder/poltergeist-recorder.js`) and the capture app under `src/capture/`. The existing tests for these modules are chosen examples; this design states what must hold for every input and checks it with fast-check, in the house style of `tests/replay/seek-order.property.test.ts` (100+ runs, the seed printed on failure).

The work is almost entirely new test files plus a save hook and its launcher script. Product code is changed only when a property fails and the failure is a real defect, under the failure policy below. Nothing here claims what a player noticed; the checks are about what the recorder wrote and what the report computes (`.kiro/steering/replay-evidence.md`).

Seven new test files pin twenty-four properties; review-1 added an eighth file with three more properties and three examples:

| File | Properties | Code under test |
| --- | --- | --- |
| `tests/capture/frame-code.property.test.ts` | P1, P2 | `paintFrameCode` (recorder), `readFrameCode` (`frameSeek.ts`) |
| `tests/capture/zip-archive.property.test.ts` | P3, P4, P5, P6 (P6 restated after review-1) | `captureZip`, `crc32` (recorder), `readCaptureFile` (`readFile.ts`) |
| `tests/capture/frame-seeker.property.test.ts` | P7, P8, P9, P10 | `createFrameSeeker` (`frameSeek.ts`) |
| `tests/capture/verdict.property.test.ts` | P11–P16 | `verdictAt` (`reported.ts`) |
| `tests/capture/next-full-report.property.test.ts` | P17 | `nextFullReport` (`reported.ts`) |
| `tests/capture/recorder-samples.property.test.ts` | P18–P21 | `createRecorder` reporting (recorder) |
| `tests/capture/sample-index.property.test.ts` | P22, P23, P24 | `afterTime`, `sampleAt`, `worldExtent` (`reported.ts`) |
| `tests/capture/zip-interop.property.test.ts` (review-1) | P25, P26, P27, examples E1–E3 | `readCaptureFile` (`readFile.ts`) against archives written as other zip tools write them |

Review-1 also changes product code directly, not through a failing property: `crc32` in `src/capture/readFile.ts` and in `tools/poltergeist-recorder/poltergeist-recorder.js` moves from `for (const byte of bytes)` to an indexed loop (Requirement 10), and the recorder file is copied to `public/recorder-demo/` so the demo copy stays byte-identical.

## Architecture

```mermaid
flowchart LR
  subgraph recorder[tools/poltergeist-recorder]
    paint[paintFrameCode]
    crc[crc32]
    zip[captureZip]
    rec[createRecorder reporting]
  end
  subgraph app[src/capture]
    read[readFrameCode]
    file[readCaptureFile]
    seek[createFrameSeeker]
    verdict[verdictAt]
    nfr[nextFullReport]
    idx[afterTime / sampleAt / worldExtent]
  end
  paint --> read
  zip --> file
  crc -. compared to .-> zlib[(node:zlib crc32)]
  writer[Test_Zip_Writer, test side, node:zlib deflateRawSync] --> file
  rec --> verdict
  verdict --> nfr
  idx --> verdict
```

The tests run under Vitest with the default jsdom environment (`vitest.config.ts` sets `environment: 'jsdom'` and `include: ['tests/**/*.test.ts', 'src/**/*.test.ts']`, so `tests/capture/*.property.test.ts` is collected without config change). fast-check (`^4.11.0`) and jsdom (`^31`) are already installed; nothing is added.

### How the recorder JS is loaded in Node/jsdom

The recorder is a browser ES module. The existing capture tests import it directly: `import { captureZip, crc32, createRecorder, paintFrameCode } from '../../tools/poltergeist-recorder/poltergeist-recorder.js'`. The new files do the same. Its typings come from the sibling `poltergeist-recorder.d.ts`.

Three loading facts shape the generators:

- **`paintFrameCode` needs only a 2D context with `fillStyle`/`fillRect`.** jsdom draws nothing useful, so, as `capture-video.test.ts` already does, the tests pass a hand-written mock `ctx` that writes into a plain `Uint8ClampedArray` strip of `width × 8`, lit cells at value 230 and dark at 15 (the levels the real round-trip test uses). `readFrameCode` reads that same buffer. This keeps the property on the paint/read logic, not on a real canvas.
- **`captureZip` uses `Blob`/`TextEncoder`; `readCaptureFile` uses `Blob.slice`, `arrayBuffer`, and for deflated entries `DecompressionStream`.** The recorder writes only *stored* (method 0) entries, so `readZip` takes the stored path and needs no `DecompressionStream`. jsdom's `Blob` is adequate for stored reads (the example round-trip test uses jsdom's Blob for stored webm/mp4). The CRC comparison uses `crc32` from `node:zlib` via `vi.importActual` or a top-level `import { crc32 as zlibCrc32 } from 'node:zlib'` (Node 24).
- **Deflated archives (review-1) need a streaming `Blob`.** jsdom's `Blob` has no `stream()`, so `tests/replay/capture-video.test.ts` ("reads a re-zipped archive using raw deflate") wraps the archive in `Blob` from `node:buffer` and deflates with `deflateRawSync` from `node:zlib`. `zip-interop.property.test.ts` does the same. Task 11.1 first confirms that `DecompressionStream` is defined in this Vitest jsdom environment, as that example test already relies on; if it is not, the file uses `// @vitest-environment node` rather than a polyfill.
- **`createRecorder` in frames mode needs fake timers and a stubbed 2D context and `toDataURL`.** `tests/replay/capture-report-recorder.test.ts` shows the exact setup: `vi.useFakeTimers()`, `vi.stubGlobal('ResizeObserver', undefined)` to force the `setInterval` scheduler, `toDataURL` mocked to the fixture JPEG, and `getContext` mocked to a no-op 2D context. The property file reuses that harness so frames land at `1000/fps` ms steps and `advanceTimersByTime` drives frame grabs deterministically.

## Components and Interfaces

The tests are read-only consumers of these existing signatures (no new product interfaces are introduced unless a fix requires one):

- `paintFrameCode(ctx, width, height, index): void` and `readFrameCode(rgba: Uint8ClampedArray, width: number): number`, with `LEAD_IN = 0xfffff`.
- `crc32(bytes: Uint8Array, previous?: number): number` and `captureZip(manifest, chunks: readonly Blob[]): Promise<Blob>`.
- `readCaptureFile(file: Blob): Promise<{ ok: true; capture } | { ok: false; message: string }>`.
- `createFrameSeeker(frames, seekTo, readCode, shown?)` returning `show(k): Promise<SeekResult>` where `SeekResult = { frame: number; exact: boolean }`; `MAX_TRIES = 16` internally. (Corrected after review, task 3.3: this said `MAX_TRIES = 8`; the seeker fix raised it to 16. The worst case observed was 15 seeks over about 620k stress requests: on the first request a 2 ms frame anywhere in a window of about 7 s needs about 12 halvings plus 3 aims.)
- `verdictAt(capture, track, t): Verdict` with one `state` of a closed set and a `text` sentence.
- `nextFullReport(capture, track, t, target, before?): number | null`.
- `afterTime(samples, t): number`, `sampleAt(samples, t): PositionSample | undefined`, `worldExtent(capture): ReportRect | undefined`.
- `createRecorder(canvas, options)` reporting surface: `world`, `camera`, `track`, `untrack`, `frame`, `start`, `stop`, `capture`.

### Shared test helpers (local to `tests/capture/`, new files only)

- A `paintStrip(width, index, noise?)` helper building the mock ctx + buffer for P1/P2.
- A `storedZipBytes(blob)` helper reading the central directory to pull each entry's stored CRC/offset for P4/P6.
- A `modelVideo({ gaps, offset, jitter, leadIn, dropped })` builder returning `{ frames, seekTo, readCode, state }` for P7–P10: `frames[k].t` are the nominal recorded times; the model's real presentation time for kept frame `k` is `nominal + offset + jitter[k]`, shifted by `leadIn`; `readCode(time)` returns the code of the latest kept presentation start at or before `time`, or `LEAD_IN` while inside the lead-in, mirroring a decoder.
- A `referenceRecorder()` for P18–P21: a plain object that keeps the latest `camera`/track value and, on each frame time, appends it when it differs from the last appended (the brute-force definition of the recorder's own contract).
- A `bruteNextFull(capture, track, t, target)` for P17: walk every distinct sample time `> t` (corrected after review from `>= t`; camera times only for a world track; see Property 17), call `verdictAt`, return the first delay whose state meets the target, else null.
- A Test_Zip_Writer `writeZip(entries, options)` for P6 and P25–P27 (review-1), in a new helper module `tests/capture/zip-writer.ts`. The name does not match `*.test.ts`, so Vitest does not collect it, and both `zip-archive.property.test.ts` and `zip-interop.property.test.ts` import it without pulling each other's tests in. It writes local headers, entry data, optional Data_Descriptors, central headers and the end record by hand with `DataView`, and deflates with `deflateRawSync` from `node:zlib`. Its CRC-32 comes from `zlib.crc32`, so it shares no code with the reader. It also returns the offsets of each entry's data and of the directory, so P26 and P27 can place a change.

### Reader checks after review-1 (task 11.2)

Task 2.3 made `readZip` require what `captureZip` writes. Task 11.2 relaxes `directory()` and `entryBlob()` in `src/capture/readFile.ts` to the checks a valid zip from any tool passes:

| Check | After review-1 |
| --- | --- |
| End record found by signature and comment length; disk fields 0; count, size and start consistent; directory ends where the end record starts | kept |
| ZIP64: end-record markers, ZIP64 locator, `0xffffffff` sizes or offsets, disk 65535, extra field ID `0x0001` in any header | kept, refused with "I cannot open ZIP64 captures." |
| Encryption flags `0x41`; method other than 0 or 8 | kept |
| Central signature; name, extra and comment lengths inside the directory; extra fields well formed | kept |
| Stored entry: central compressed size equals size | kept |
| Same "version made by" in every entry; comment length 0; internal and external attributes 0 | removed |
| Local header bytes 4–29 a byte-for-byte copy of the central header | removed |
| Local signature, local method equals central method, local name equals central name, entry data ends before the directory | kept |
| Local CRC-32 and sizes equal the central ones | kept only when general purpose bit 3 is clear in the local header; when it is set, CRC-32 and sizes come from the central header and the local ones are not compared |
| Bytes of each returned entry, after inflating, match the central CRC-32 and size | kept; this is what makes P6, P25 and P27 hold |

A Data_Descriptor needs no parsing: the central header gives the compressed size, so the reader slices exactly the entry data and never reads the descriptor that follows it.

## Data Models

Generators (ranges taken from the brief) produce ordinary capture structures from `src/capture/format.ts` (`ReportRect`, `CameraSample`, `TrackSample`, `ReportTrack`, `VideoManifest`):

- **Frame code (P1, P2):** `width = fc.integer({ min: 80, max: 960 }).map(n => n * 2)` (even, 160..1920); `index = fc.integer({ min: 0, max: 0xffffe })`; `noise = fc.integer({ min: -60, max: 60 })` per channel.
- **Zip (P3–P6):** a valid v2 manifest arbitrary (game/build text, even width >= 160, even height, frame times non-decreasing and <= 0xfffff, `video.file` webm/mp4 with matching mimeType, optional world/camera/tracks that pass `parseCapture`); `videoBytes = fc.uint8Array({ maxLength: 4096 })`; `chunkBoundaries` a sorted subset of `0..len` splitting the bytes into Blobs; `cutLength = fc.nat(size-1)` for truncation; `flip = { offset in directory region, xorMask 1..255 }`.
- **Seeker (P7–P10):** `frameCount = fc.integer({ min: 1, max: 60 })`; `gaps = fc.array(fc.integer({ min: 10, max: 100 }), ...)` ms; `offset = fc.integer({ min: -2000, max: 2000 })` ms; `jitterFraction = fc.double({ min: -0.4, max: 0.4 })` per frame times its gap; `leadIn = fc.integer({ min: 0, max: 3000 })` ms; `dropped = fc.subarray(indices)`. P9 also generates a batch of 1..6 request indices fired against one held seek.
- **Verdict (P11–P16):** `rect` with finite x/y and positive width/height at modest magnitude; `camera` likewise; `cover = fc.option(fc.double({ min: 0, max: 1 }))`; `world ∈ { yDown, yUp, screen }`. Coordinates kept within roughly `[-1000, 1000]` and sizes `[0.01, 2000]` so rounding in `reported.ts` (2 or 4 places) does not dominate; P13's touch check uses a tolerance matched to that rounding.
- **nextFullReport (P17):** a camera history (sorted sample times, moving rectangle) and a track history (positions, `gone` markers, optional cover), query time drawn from the union of sample times.
- **Recorder samples (P18–P21):** a script: `fc.array` of ops `{camera}`, `{track name,value}`, `{untrack name}`, `{frame}` with a small name pool (<= 8) and valid rectangles; P21 interleaves malformed ops (empty name, NaN/Infinity coords, zero width, cover out of range, non-boolean trail, null value).
- **Sample index (P22–P24):** sorted `{t}` lists with repeats and `gone` markers; captures mixing world and screen tracks.
- **Zip interop (P6, P25–P27, review-1):** the same v2 manifest arbitrary and non-empty `fc.uint8Array({ minLength: 1, maxLength: 4096 })` video bytes; per entry: `method ∈ {0, 8}`, `bit3: boolean`, `descriptorSignature: boolean`, `madeBy = fc.integer({ min: 0, max: 0xffff })`, `internal = fc.integer({ min: 0, max: 0xffff })`, `external = fc.integer({ min: 0, max: 0xffffffff })`, `dosTime`/`dosDate` any u16, `flagBits ⊆ {1, 2, 11}`, `comment = fc.uint8Array({ maxLength: 64 })`, `localExtra` and `centralExtra` as arrays of `{ id: u16 other than 0x0001, data: fc.uint8Array({ maxLength: 32 }) }`; per archive: `fileComment = fc.uint8Array({ maxLength: 64 })`, an entry order, and 0–2 unrelated entries (a folder entry `capture/`, `__MACOSX/._video.webm`). P26 adds a ZIP64 placement (local extra, central extra, a `0xffffffff` size or offset, end-record count 65535); P27 adds an offset inside a returned entry's data and a non-zero XOR mask.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

Each property runs `fc.assert(fc.property(...), { numRuns })` with a reporter that surfaces the seed, as `seek-order.property.test.ts` does. `numRuns` is 100 by default and higher where a case is cheap (noted per property). Each test is tagged `// Feature: recorder-checks, Property N: <text>`.

### Property 1: the frame number survives the picture under noise

*For any* even width in [160, 1920] and index in [0, 1048574], painting the index with `paintFrameCode` and reading it back with `readFrameCode` returns the index, including when every colour channel is perturbed by any integer in [-60, 60]. Runs: 300 (cheap, pure).

**Validates: Requirements 1.1, 1.2**

### Property 2: the lead-in is never a frame index

*For any* even width in [160, 1920], painting `LEAD_IN` and reading it back, with or without channel noise in [-60, 60], returns a value equal to `LEAD_IN` and outside [0, 1048574]. Runs: 200.

**Validates: Requirements 1.3**

### Property 3: the archive round-trips

*For any* valid v2 manifest and any non-empty video byte sequence split into any ordered chunks, `readCaptureFile(captureZip(manifest, chunks))` returns a manifest deep-equal to the input and a video Blob whose bytes equal the concatenated chunk bytes; an empty video is refused in a sentence, because `readZip` declines an empty video entry on purpose (it holds no frame to seek or show). Runs: 150.

**Validates: Requirements 2.1**

### Property 4: the stored CRC-32 is Node's CRC-32

*For any* manifest and chunks, each entry's CRC-32 stored in the archive equals `zlib.crc32` of that entry's bytes, and `crc32(rest, crc32(head)) === crc32(whole)` for any split. Runs: 150.

**Validates: Requirements 2.2**

### Property 5: truncation is refused in a sentence and never throws

*For any* archive `captureZip` wrote and any cut length shorter than the full length, `readCaptureFile` of the truncated file resolves to `{ ok: false }` with a single-sentence message and does not throw. Runs: 150.

**Validates: Requirements 2.3**

### Property 6: a one-byte directory change is refused in a sentence or gives back the original content, never a throw

*For any* archive written by `captureZip` or by the Test_Zip_Writer, and any single byte anywhere in the central directory or the end record changed to any other value, `readCaptureFile` resolves, without throwing, either to `{ ok: false }` with a single-sentence message or to `{ ok: true }` with a manifest deep-equal to the written manifest and a video Blob whose bytes equal the written video bytes. No third outcome is allowed. The CRC-32 check of each returned entry against its central CRC-32 is the mechanism that makes this hold: a change to a name, size, offset, method or checksum either breaks the structure, misses an entry, or produces bytes that fail the check. Runs: 200 per writer.

*Corrected after review-1.* The first wording, "every one-byte directory change is refused", came from the brief ("flipping any one byte of the directory is refused") and was wrong. To make it hold, task 2.3 made `readZip` refuse any directory that differs from what `captureZip` writes. That refused legitimate archives: a capture unzipped and zipped again with Windows Explorer, macOS Finder, 7-Zip or Python carries attributes, may carry file or entry comments, often has a different "version made by" per entry, and may use Data_Descriptors (bit 3, local CRC-32 and sizes 0). A one-byte change to a field the reader does not use, such as "version made by" or the DOS date, leaves the content exactly right, so accepting it is correct. The weaker "refused or harmless" test that the file already kept becomes the single P6 test, with "harmless" made exact (Original_Content), and the strict test is removed. The CRC-32 verification task 2.3 added stays.

**Validates: Requirements 2.4**

### Property 7: every kept frame is shown exactly within the try budget

*For any* frame gaps in [10, 100] ms, constant offset in [-2000, 2000] ms, per-frame jitter up to 40% of the gap, lead-in up to 3000 ms, and any dropped set, asking the seeker for a kept frame settles with that frame and `exact: true`, having called `seekTo` at most `MAX_TRIES` (now 16) times for that request. Runs: 200. (Corrected after review, task 3.3: the budget was 8; see Interfaces.)

**Validates: Requirements 3.1**

### Property 8: a dropped frame resolves to the nearest earlier kept frame

*For any* of those same inputs, asking for a dropped frame settles with the greatest kept index less than it and `exact: false` (or, when no kept frame precedes it within the video, the video's earliest kept frame rule the controller applies). Runs: 150.

**Validates: Requirements 3.2**

### Property 9: the newest overlapping request wins

*For any* batch of requests fired against a single in-flight seek, every returned promise resolves to the result for the last requested frame, and that frame is the one announced through `shown`. Runs: 100.

**Validates: Requirements 3.3**

### Property 10: a bad index is rejected without seeking

*For any* value that is not an integer indexing a listed frame, `show` rejects with a `RangeError` and `seekTo` is never called. Runs: 100.

**Validates: Requirements 3.4**

### Property 11: exactly one drawing state

*For any* rectangle, camera and cover in a y-down world, a y-up world or screen space, `verdictAt` returns a `state` drawn from the closed set and a non-empty `text`. Runs: 200.

**Validates: Requirements 4.1**

### Property 12: outside the view exactly when the rectangles do not overlap

*For any* such inputs, `state === 'outside the view'` holds exactly when an independent axis-aligned overlap test of the tracked rectangle and the camera finds zero overlapping area. Runs: 200.

**Validates: Requirements 4.2**

### Property 13: the reported gaps close the view to touching

*For any* case whose state is `outside the view`, translating the camera by each reported distance in its reported direction leaves the rectangles edge-touching with no overlapping interior, within the rounding tolerance of the reported figures. Runs: 150.

**Validates: Requirements 4.3**

### Property 14: fully drawn exactly when inside the camera with cover reported at most 0.1%

*For any* such inputs, `state === 'fully drawn'` holds exactly when the tracked rectangle lies wholly inside the camera (edges included), cover is reported, and `1 - cover >= 0.999` (cover at most 0.001, up to one rounding of the subtraction). Runs: 200. The generator includes a "sliver" shape added in task 4.3: a rectangle nearly the camera's size that sticks out by 0 to 2 steps of 1/8 world unit or 1/4096 of the screen, so its on-screen share falls between 0.999 and 1.

*Corrected after review (task 4.3).* The first statement, "cover reported 0", failed on cover 5e-324 and 0.001 inside the camera. That tolerance is deliberate: `tests/replay/capture-reported.test.ts` pins cover 0.001 as fully drawn and 0.0011 as partly drawn. The property was restated for cover only. The inside-the-camera half was not loosened; reviewing it found a real defect (see Code concerns).

**Validates: Requirements 4.4**

### Property 15: cover omitted hides the words "drawn" and "covered"

*For any* inputs with cover not reported, the `text` of the verdict contains neither "drawn" nor "covered". Runs: 150.

**Validates: Requirements 4.5**

### Property 16: screen space equals a world with the unit-square camera

*For any* rectangle and cover, the verdict of a screen-space track and the verdict of the same rectangle as a y-down world track against a camera equal to the unit square have equal `state`, `onScreen`, `visible`, `covered`, `screen` rectangle and gap directions; each gap distance agrees after unit conversion (screen percent / 100 against unit-square units, within the two-decimal rounding of each: 0.005 + 0.00005); and the `text` is equal for every state other than `outside the view`. Runs: 150.

*Corrected after review (task 4.3).* The first statement required equal text in every state and failed on every outside-the-view case: screen space says "below the screen by 0% of its height", the unit-square world says "0 px below the screen". The screen wording is intended and pinned by `tests/replay/capture-reported.test.ts` ("uses screen fractions even when the world uses yUp and has no camera") and the report table and desk tests, so the property was too strict about the unit. The restated form was run before being adopted and holds.

**Validates: Requirements 4.6**

### Property 17: the next-full-report delay equals an exhaustive walk

*For any* camera and track histories and any query time, `nextFullReport` returns, for both `fully drawn` and `fully inside the view`, the same delay as a brute-force walk that evaluates `verdictAt` at every distinct time strictly after the query at which a stream the verdict reads has a sample (track samples, plus camera samples for a world track), and returns null exactly when that walk finds none. Runs: 200.

*Corrected after review (task 5.3):* this first said "every distinct sample time at or after the query". Seeds 527357970, -1354544341 and -1670075166 shrank to a screen track with one sample `{t:0,x:0,y:0,w:0.125,h:0.125}`, no cover, no camera, query t=0, target `fully inside the view`: the walk gave 0 and `nextFullReport` gave null. After walking strictly after t, seed -1691258273 shrank to the same track with camera samples at t=0 and t=0.25: the walk gave 0.25 and `nextFullReport` gave null. The code is right in both. "Later" is strictly after the query: the UI says "N s later", `reportTable.ts` asks only when the current verdict misses the target, and `tests/replay/capture-reported.test.ts` expects null at t=84 and t=38.2, where the thing already meets the target. A screen verdict ignores the camera, and that same test file pins that only screen track changes are checked for it. Both cases are kept in `tests/capture/next-full-report.regression.test.ts`.

**Validates: Requirements 5.1, 5.2, 5.3**

### Property 18: each written sample is the latest value at its frame

*For any* interleaving of `camera`, `track`, `untrack` and frame grabs, the stopped capture's camera and track samples equal, at each frame time, the latest value reported at or before that frame, as computed by a reference recorder. Runs: 150.

**Validates: Requirements 6.1**

### Property 19: no two equal samples in a row

*For any* such interleaving, no track stream and no camera stream contains two consecutive equal samples (comparing `gone`, `x`, `y`, `width`, `height`, `covered`). Runs: 150.

**Validates: Requirements 6.2**

### Property 20: sample times are listed frame times in order

*For any* such interleaving, every written camera and track sample time is one of the frame grab times and each stream is non-decreasing in time. Runs: 150.

**Validates: Requirements 6.3**

### Property 21: bad values never throw and the last good value survives

*For any* interleaving of malformed and valid reports, no call throws and the stopped capture retains the last good value for each stream. Runs: 150.

**Validates: Requirements 6.4**

### Property 22: afterTime equals a linear scan

*For any* list sorted by time and any query, `afterTime` equals the count of samples whose time is at or before the query. Runs: 300 (cheap, pure).

**Validates: Requirements 7.1**

### Property 23: sampleAt returns the in-force positioned sample

*For any* list sorted by time, including repeats and `gone` markers, and any query, `sampleAt` returns the last positioned sample at or before the query and undefined when that sample is a `gone` marker or none precedes the query. Runs: 200.

**Validates: Requirements 7.2**

### Property 24: worldExtent is the tightest world bounds

*For any* capture, `worldExtent` equals the rectangle spanning the minimum and maximum edges of every world camera rectangle and every positioned world track rectangle, excluding screen-space tracks and `gone` markers, and is undefined when none exist. Runs: 200.

**Validates: Requirements 7.3**

### Property 25: archives written as other zip tools write them give back the original content

*For any* valid v2 manifest, any non-empty video bytes, and any Test_Zip_Writer options (each entry stored or deflated with `zlib.deflateRawSync`; any file comment and entry comments; any internal and external attributes; any "version made by" per entry; any DOS time and date; non-ZIP64 extra fields in the local header, the central header or both; general purpose bits 1, 2 and 11; general purpose bit 3 with local CRC-32 and sizes 0 and a Data_Descriptor with or without its signature; any entry order; unrelated folder and `__MACOSX/` entries), `readCaptureFile` returns `{ ok: true }` with a manifest deep-equal to the written manifest and video bytes equal to the written bytes. Runs: 200.

**Validates: Requirements 9.1, 9.2**

### Property 26: ZIP64 stays refused

*For any* archive the Test_Zip_Writer wrote and any ZIP64 placement on an entry the reader would return (a `0x0001` extra field in its local or central header, or a `0xffffffff` size or offset in its central header) or on the end record (count 65535), `readCaptureFile` resolves to `{ ok: false }` with the message "I cannot open ZIP64 captures. Choose a .poltergeist.zip saved by the recorder." and does not throw. Runs: 150.

**Validates: Requirements 9.6**

### Property 27: changed entry data is refused or gives back the original content, never a throw

*For any* archive the Test_Zip_Writer wrote and any single byte inside the data of the capture.json or video entry changed by any non-zero XOR mask, `readCaptureFile` resolves, without throwing, either to `{ ok: false }` with a single-sentence message or to the Original_Content. For a stored entry the outcome is always a refusal, since its bytes are the content; for a deflated entry a changed padding bit can inflate to the same bytes, which is why the original content is allowed. Runs: 200.

**Validates: Requirements 9.7**

### Examples E1–E3 (review-1, in `zip-interop.property.test.ts`)

Each builds one fixed archive with the Test_Zip_Writer from the manifest used in `tests/capture/zip-archive.regression.test.ts` and a short video byte string, and expects `readCaptureFile` to return that manifest and those bytes.

- **E1, stored with attributes and a comment:** both entries stored; external attributes `0x81a40000` (Unix mode 0644, as Python and Finder write) on one entry and `0x20` (DOS archive bit, as Explorer writes) on the other; internal attribute 1 on capture.json; "version made by" `0x031e` and `0x0014`; file comment "re-zipped". **Validates: Requirements 9.3**
- **E2, deflated:** both entries deflated with `deflateRawSync`, no Data_Descriptor. **Validates: Requirements 9.4**
- **E3, deflated with Data_Descriptors:** both entries deflated with bit 3 set, local CRC-32 and sizes 0, the video entry's Data_Descriptor with its signature and capture.json's without. **Validates: Requirements 9.5**

### Checksum speed (Requirement 10, no new property)

Requirement 10 changes how `crc32` walks the bytes, not what it returns. Property 4 already checks the recorder's exported `crc32` against `zlib.crc32` for any bytes and any split, and stays as it is. `crc32` in `readFile.ts` is not exported; P3, P6, P25 and P27 exercise it, because a wrong checksum would refuse every good archive. The timing is a measurement, not a test: task 12.1 times each copy on one 64 MB buffer in Node before and after the change, and the numbers go in the final answer. The byte-identity of `public/recorder-demo/` with `tools/poltergeist-recorder/` is already checked by `tests/replay/capture-recorder.test.ts` (it reads both `poltergeist-recorder.js` and `poltergeist-recorder.d.ts` in each place as UTF-8 and requires equal text, which for these ASCII files means equal bytes), so no new test file is needed.

### What these properties cannot show

- **Frame code (P1, P2):** nothing about a real browser canvas, JPEG/VP9 encoding, chroma subsampling or video decode. They check the paint/read arithmetic and the 384 threshold against synthetic noise only; the real lossy path is covered elsewhere by the browser evidence runs, not here.
- **Zip (P3–P6):** P3–P5 cover only the *stored* entries the recorder writes, read through jsdom's `Blob`. P6 also covers Test_Zip_Writer archives, deflated ones among them, read through `node:buffer`'s `Blob`. Neither covers a real file system or ZIP64 archives that are actually large. Before review-1, P6 held only because task 2.3 made `readZip` require exactly what `captureZip` writes, and that refused zips re-saved by other tools; review-1 replaces that with P6 as restated plus P25–P27.
- **Zip interop (P25–P27, E1–E3):** archives written by a test-side writer *as* Explorer, Finder, 7-Zip and Python write them, built from the zip format, not files produced by those tools. A quirk of one real tool that the generator does not model, such as an unusual extra-field layout, is not covered. The deflate streams come from Node's zlib, so a different encoder's stream is not covered, though any valid raw deflate stream inflates the same way. P27 changes one byte, which CRC-32 always detects (it detects every burst of up to 32 changed bits); a longer change can collide, and no property here shows otherwise.
- **Checksum speed (Requirement 10):** a timing on one machine and one Node version, not a benchmark suite; it shows the change is faster there, not by how much in a browser.
- **Seeker (P7–P10):** a deterministic model video, not a decoder. They cannot show that a real `<video>` presents the frame the model assumes, nor timing/perf. They do check that `MAX_TRIES` (now 16) tries suffice for the generated regime; a regime that needs more would fail here first. (Corrected after review, task 3.3: this said 8 tries, which the generated regime exceeded.)
- **Verdict (P11–P16):** rectangles only, within a bounded magnitude so rounding does not dominate; nothing about 3D, occlusion truth, or wording outside the generated range. P16's equivalence is specifically to a y-down unit-square camera, since screen space is always y-down.
- **nextFullReport (P17):** agreement with the brute force over the sampled times only; both share `verdictAt`, so a bug inside `verdictAt` common to both would not be caught here (P11–P16 guard that).
- **Recorder samples (P18–P21):** frames mode under fake timers, not the video/encoder path and not real rAF scheduling. They check the reporting contract, not pixel capture.
- **Sample index (P22–P24):** pure arithmetic over already-sorted inputs; they assume import-time sorting done by `format.ts`, which they do not re-test.

## Error Handling

The properties themselves exercise the error paths of the product code (P5, P6, P10, P21, P26, P27): the contract under test is that malformed input is refused with a ghost-voice sentence or ignored, never thrown out of `readCaptureFile`, the seeker, or the recorder. Test-side, each property uses a seed-printing reporter so a failure names the counterexample and seed.

### Failure policy

A failing property is never weakened to pass. When a property fails:

1. Keep the shrunk counterexample as a named, non-random regression test in a new `tests/capture/*.regression.test.ts` file (existing test files are not edited).
2. Make the smallest product-code change that makes the property and the regression hold.
3. Record in the final answer which file changed and why.

If, instead, the code is judged correct and the property wrong, that is stated in the final answer with the reasoning, and the property is corrected rather than the code.

### Review-1 corrections to this spec's own test files

`tests/capture/zip-archive.property.test.ts` and `tests/capture/zip-archive.regression.test.ts` were written under this spec, so correcting them is not editing an existing test file. Task 11.2 decides which of their tests encoded the over-strict rule and corrects each one with a comment that cites review-1:

- In the property file, the strict P6 test ("refused in a sentence") is removed and the "refused or harmless" test becomes P6 as restated, with archives from both writers.
- In the regression file, "refuses capture.json 'version made by' 0x14 -> 0x15" and "refuses a changed central DOS date of capture.json" encode the over-strict rule; each becomes an expectation that the archive opens with the Original_Content. "refuses a changed central CRC-32 of capture.json" and "refuses video bytes that no longer match the stored CRC-32" encode the CRC-32 check and stay as they are. The header comment says which cases changed and why.

Example tests in `tests/replay/` are existing files and are not edited. If one of them expects a refusal that the relaxed reader no longer gives, that conflict is reported to the user, not resolved by editing the test.

### Files that must not be touched

- Every existing test file (add new files only).
- `src/capture/captureDesk.ts` and `src/capture/captureDesk.css`, and the not-yet-present `src/capture/manyRuns.ts` (another branch's view-many work).
- `tools/playtest-poltergeist/` (another branch's agent tools).
- `package.json`, `package-lock.json` (no dependency changes), and `.kiro/steering/`.
- `src/ui/ghostVoiceLines.ts`, `public/captures/`.
- `HANDOFF.md`, `SUBMISSION.md`, `LICENSE`.
- Anything under `evidence/` except this spec's own folder `evidence/kiro-features-20261204/recorder-checks/`.
- `scripts/replay-check-diag.mjs` and `.kiro/hooks/replay-check.json` (the new hook is a sibling; reuse, do not edit).

Product code under `src/capture/` and `tools/poltergeist-recorder/poltergeist-recorder.js` may change, but only under the failure policy above, except for the review-1 changes the user asked for directly: the relaxed reader checks in `src/capture/readFile.ts` (task 11.2) and the indexed-loop `crc32` in both copies (task 12.1). `public/recorder-demo/poltergeist-recorder.js` changes only by being copied from `tools/poltergeist-recorder/poltergeist-recorder.js`. `evidence/kiro-features-20261204/recorder-checks/capture-check-first-run.txt` is not changed.

## Code concerns noticed while reading

- **Directory-flip claim (Requirement 2 / P6):** before task 2.3, `readZip` did not compare the central header's version fields, DOS time/date, CRC-32 or attributes with anything, so a one-byte flip there was accepted (shrunk case: "version made by" 0x14 → 0x15, seeds 1230680851 and -365713366). Task 2.3 made the reader require what `captureZip` writes; the cases are kept in `tests/capture/zip-archive.regression.test.ts`. *Corrected after review-1:* of those, only the unchecked CRC-32 was a defect. A flip of "version made by" or the DOS date leaves the content exactly right, and refusing it made the reader refuse archives other zip tools write. Task 11.2 keeps the CRC-32 check and removes the rest (see "Reader checks after review-1").
- **Trailing bytes after a deflate stream (P6, P27, review-1):** when a change makes the central compressed size of a deflated entry larger, the slice includes bytes after the end of the deflate stream, such as a Data_Descriptor. `DecompressionStream` may then error with trailing data rather than stop. `readCaptureFile` must turn that error into a sentence through its `catch`, which P6 and P27 check; if the error escapes the `Response(...).blob()` await, P6 will find it.
- **Iterator-protocol CRC-32 (Requirement 10):** both `crc32` copies use `for (const byte of bytes)`, which goes through the iterator protocol for every byte of a typed array. A ten-minute capture is tens of megabytes, checked once on save and, since task 2.3, once on open.
- **Empty video (Requirement 2.1 / P3):** `readZip` refuses an archive whose video entry has zero bytes. That is deliberate (nothing to seek or show), so Requirement 2.1 covers non-empty video and expects a refusal for empty video.
- **Seeker try budget (Requirement 3 / P7):** `MAX_TRIES = 8` with halving plus offset learning should converge for the generated regime, but an adversarial mix of large offset, full 40% jitter and a long lead-in is exactly what P7 will stress; if 8 is ever insufficient the property will surface it as a real defect.
- **Single-frame / sparse videos:** `gapAfter` extrapolates a trailing gap (`2*t - frames[k-1].t`, or `t + 33` for one frame). Generators include a 1-frame video to exercise this edge.
- **Fully drawn while sticking out (Requirement 4.4 / P14), fixed in task 4.3:** `verdictAt` said `fully drawn` whenever `onScreen × (1 − cover) >= 0.999`, so a rectangle with cover 0 that stuck out of the camera by up to 0.1% of its area was called fully drawn, while the same rectangle without cover was "partly inside the view". Scripted case: camera 1000×1000 at the origin, rectangle x −0.5, width 1000, cover 0, onScreen 0.9995. The fix requires `onScreen === 1` as well; the cases are kept in `tests/capture/verdict.regression.test.ts`. `nextFullReport` still applies the old `share × (1 − cover) >= 0.999` test for `fully drawn`, so it can promise "fully drawn N later" at a time `verdictAt` calls partly drawn; P17 passed only because its histories do not reach that 0.999–1 window. That belongs to task 5.3, which owns `nextFullReport`.
- **Screen-space y-up:** `verdictAt` always treats screen space as y-down and ignores `world.yUp` for screen tracks; P16 encodes that intentional choice rather than flagging it as a bug.

## Testing Strategy

**Dual approach.** The existing example-based tests in `tests/replay/capture-*.test.ts` stay as they are and cover concrete scenarios and integration. The new property files add universal coverage. Both are needed.

**Property-based testing is appropriate here.** The code under test is pure or near-pure with clear input/output behaviour (a serializer/round-trip in the zip, a decoder round-trip in the frame code, invariants in the verdict and sample index, a model-based oracle for the seeker and the recorder). The input spaces are large (bytes, rectangles, histories, seek regimes), which is where generation beats examples.

**Library and configuration.** fast-check `^4.11.0`, already installed. No property is implemented from scratch. Each `fc.assert` uses `numRuns` >= 100 (higher where noted) and a reporter that prints the seed and the shrunk case, matching `tests/replay/seek-order.property.test.ts`. Every property test carries a tag comment `// Feature: recorder-checks, Property N: <property text>` and each property is one test. Async properties (zip, seeker) use `fc.asyncProperty`.

**Unit/integration left to the examples.** The hook (Requirement 8) is verified by running its launcher once and saving the output, not by a property — it is configuration and an external test-runner process, where 100 iterations add nothing. No standalone test tasks are created; every property is a sub-task under the file that owns it.

**Review-1 additions.** P25–P27 are generated properties over a test-side zip writer built on `node:zlib` (`deflateRawSync`, `crc32`), so no zip library is added. E1–E3 are the fixed archives the review asked for. Requirement 10 is checked by the existing P4 and the existing byte-identity test in `tests/replay/capture-recorder.test.ts`, plus a timing that goes in the final answer. Requirement 8.5 is a verification step in task 13.
