# Requirements Document

## Introduction

On 3 December the drop-in recorder and the capture screen were written from the `drop-in-recorder` spec. That night other agents extended both with no spec and no generated-case checks: the recorder (`tools/poltergeist-recorder/poltergeist-recorder.js`) now reads a WebGL canvas, records video, paints each frame's number into eight rows at the bottom of the picture, saves a stored zip, and lets a game report its camera and named things; the app (`src/capture/`) opens that zip (`readFile.ts`), seeks to an exact frame by reading the number back (`frameSeek.ts`, `videoFigure.ts`), and states what was drawn (`reported.ts`, `reportTable.ts`, `reportFigures.ts`). The tests those agents wrote are examples they chose.

This spec pins that code with properties a reviewer who did not write it can state and a generator can check, in the style already used for the replay engine (`tests/replay/seek-order.property.test.ts`). Each acceptance criterion below is one property expressed over generated inputs. The documents describe only what must always hold; the design says how each property is generated and checked and what it cannot show; the tasks carry it out. This work adds new test files, a second save hook and its launcher script, and changes product code only under the failure policy in the design. It follows `.kiro/steering/replay-evidence.md`: it describes what a capture drew and makes no claim about what a player noticed.

Amended after review-1 (`evidence/kiro-features-20261204/recorder-checks/review-1.md`): Requirement 2.4 is restated, Requirement 9 (archives other zip tools write) and Requirement 10 (indexed-loop CRC-32) are added, and Requirement 8.5 covers the re-run of the hook script.

## Glossary

- **Recorder**: the dependency-free ES module `tools/poltergeist-recorder/poltergeist-recorder.js`, exporting `createRecorder`, `paintFrameCode`, `crc32` and `captureZip`.
- **Capture_Reader**: `readCaptureFile` in `src/capture/readFile.ts`, which opens a `.poltergeist.zip` into a manifest and an in-memory video Blob.
- **Frame_Code**: the twenty-bit frame index painted by `paintFrameCode` into eight rows below the picture and read back by `readFrameCode` in `src/capture/frameSeek.ts`. `LEAD_IN` is the reserved value `0xfffff`.
- **Frame_Seeker**: the controller returned by `createFrameSeeker` in `src/capture/frameSeek.ts`, which seeks a model video by time, reads the Frame_Code, and narrows in on a requested frame.
- **Verdict**: the result of `verdictAt` in `src/capture/reported.ts`: one drawing state, a sentence, and geometry for a tracked rectangle against the camera at a time.
- **Next_Full_Report**: `nextFullReport` in `src/capture/reported.ts`, the delay until a track is next fully drawn or fully inside the view. (The brief names this behaviour "fullyDrawnLater".)
- **Sample_Index**: `afterTime` and `sampleAt` in `src/capture/reported.ts`, the binary search that resolves the sample in force at a time.
- **World_Extent**: `worldExtent` in `src/capture/reported.ts`, the bounding rectangle of every world camera and world track sample.
- **Capture_Check_Hook**: the "Capture check on save" hook and its launcher script that run the capture tests on a save under `src/capture/` or `tools/poltergeist-recorder/`.
- **Generated_Case**: one input drawn by fast-check for a property; each property runs at least 100 Generated_Cases and prints the seed on failure.
- **Test_Zip_Writer**: a zip writer that lives only in the test files and writes a capture archive the way other zip tools do (Windows Explorer, macOS Finder, 7-Zip, Python `zipfile`), deflating entries with Node's `zlib.deflateRawSync`. It is test code, not product code.
- **Original_Content**: for an archive built from a manifest and video bytes, that manifest and those exact video bytes.
- **Data_Descriptor**: the 12-byte record (16 bytes with the optional signature `0x08074b50`) that follows an entry's data when general purpose bit 3 is set; the local header's CRC-32 and both sizes are then 0, and the central header holds the real values.
- **Recorder_Demo_Copy**: `public/recorder-demo/poltergeist-recorder.js` and `public/recorder-demo/poltergeist-recorder.d.ts`, the demo's copies of the Recorder files in `tools/poltergeist-recorder/`.

## Requirements

### Requirement 1: the frame number survives the picture

**User Story:** As a reviewer of the recorder, I want the painted frame number to be read back as itself under video-like noise, so that seeking to an exact frame cannot silently land on the wrong one.

#### Acceptance Criteria

1. WHERE the picture width is any even integer from 160 to 1920 and the index is any integer from 0 to 1048574, WHEN `paintFrameCode` paints the index into a pixel buffer and `readFrameCode` reads it back, THE Recorder and Frame_Code SHALL return the painted index.
2. WHERE the picture width is any even integer from 160 to 1920 and the index is any integer from 0 to 1048574, WHEN each colour channel of the painted buffer is perturbed by any integer amount from -60 to 60 before reading, THE Frame_Code SHALL return the painted index.
3. WHERE the picture width is any even integer from 160 to 1920, WHEN `paintFrameCode` paints `LEAD_IN` and `readFrameCode` reads it back, with or without channel noise from -60 to 60, THE Frame_Code SHALL return a value equal to `LEAD_IN` and not equal to any index from 0 to 1048574.

### Requirement 2: the zip is a zip

**User Story:** As a reviewer of the recorder, I want every archive the recorder writes to re-open byte for byte with correct checksums, and every damaged archive to be declined with a sentence rather than a crash, so that a capture file can be trusted or clearly rejected.

#### Acceptance Criteria

1. WHERE the manifest is any valid version-2 capture manifest and the video is any non-empty byte sequence split into any ordered chunks, WHEN `captureZip` writes the archive and `Capture_Reader` opens it, THE Capture_Reader SHALL return a manifest equal to the written manifest and a video Blob whose bytes equal the concatenated chunk bytes; and WHERE the video byte sequence is empty, THE Capture_Reader SHALL return a refusal whose message is a single sentence. (An empty video entry holds no frames to seek or show, so `readZip` declines it on purpose with "I find no recorded video.* in this zip.")
2. WHERE the manifest and video chunks are any such inputs, WHEN `captureZip` writes the archive, THE Recorder SHALL store, for each entry, a CRC-32 equal to `zlib.crc32` of that entry's bytes computed by Node.
3. WHERE the archive is any archive `captureZip` wrote, WHEN the file is truncated to any length shorter than its full length and `Capture_Reader` opens the truncated file, THE Capture_Reader SHALL return a refusal whose message is a single sentence and SHALL NOT throw.
4. WHERE the archive is any archive `captureZip` or the Test_Zip_Writer wrote, WHEN any one byte of the central directory or end-of-directory record is changed to any other value and `Capture_Reader` opens the altered file, THE Capture_Reader SHALL resolve, without throwing, either to a refusal whose message is a single sentence or to the Original_Content: a manifest equal to the written manifest and a video Blob whose bytes equal the written video bytes. The Capture_Reader's CRC-32 check of each entry it returns, against the CRC-32 in the central header, is what rules out a third outcome.

(Corrected after review-1: 2.4 first said that every such one-byte change SHALL be refused. That wording came from the brief ("flipping any one byte of the directory is refused") and was wrong. To meet it, task 2.3 made the Capture_Reader refuse any directory that differs from what `captureZip` writes: a comment, attributes, a "version made by" that differs between entries, or a local header that is not a byte-for-byte copy of the central one. Those are all legitimate. A capture unzipped to watch the video and zipped again with Windows Explorer, macOS Finder, 7-Zip or Python carries file attributes, often a different "version made by" per entry, may carry comments, and may use Data_Descriptors. The reader supports deflated entries for exactly that case (`tools/poltergeist-recorder/README.md`), and all of those archives were refused. What must hold is that the Capture_Reader never hands back different content without saying so and never throws. The CRC-32 verification added in task 2.3 stays; Requirement 9 states what the reader must accept.)

### Requirement 3: seeking finds the frame it was asked for

**User Story:** As a reviewer of the seeker, I want every kept frame found exactly within the controller's own try budget and every dropped frame resolved to the nearest earlier kept frame, so that the viewer shows the moment the designer asked for.

#### Acceptance Criteria

1. WHERE frame gaps are any values from 10 to 100 ms, the encoder offset is any constant from -2000 to 2000 ms, per-frame jitter is any value up to 40% of the gap, the lead-in is any length up to 3000 ms, and any subset of frames is dropped, WHEN the Frame_Seeker is asked for a kept frame, THE Frame_Seeker SHALL settle with that frame and `exact` true within its own limit of tries.
2. WHERE those same inputs hold, WHEN the Frame_Seeker is asked for a dropped frame, THE Frame_Seeker SHALL settle with the nearest earlier kept frame and `exact` false.
3. WHERE those same inputs hold and several requests overlap one in-flight seek, WHEN the requests are made before the seek settles, THE Frame_Seeker SHALL announce and resolve the newest request as the frame that ends up shown.
4. WHERE the requested index is any value that is not an integer in range of a listed frame, WHEN the Frame_Seeker is asked for it, THE Frame_Seeker SHALL reject the request and SHALL NOT seek the model video.

### Requirement 4: a verdict is a fact about rectangles

**User Story:** As a reviewer of the report, I want each drawing verdict to be a checkable geometric fact in every coordinate world, so that the sentence the screen shows matches the rectangles the game reported.

#### Acceptance Criteria

1. WHERE the tracked rectangle, camera and cover value are any valid values, in a y-down world, a y-up world or screen space, WHEN `verdictAt` is evaluated, THE Verdict SHALL carry exactly one drawing state.
2. WHERE those same inputs hold, WHEN the Verdict state is `outside the view`, THE Verdict SHALL report that state exactly when the tracked rectangle and the camera rectangle do not overlap.
3. WHERE the Verdict state is `outside the view`, WHEN the camera is moved by each reported distance in its reported direction, THE Verdict rectangles SHALL become edge-touching with no overlapping interior.
4. WHERE the tracked rectangle lies wholly inside the camera, WHEN cover is reported and the uncovered share `1 - cover` is at least 0.999 (cover at most 0.001), THE Verdict state SHALL be `fully drawn`, and otherwise the state SHALL NOT be `fully drawn`. In particular, a rectangle that sticks out of the camera by any amount SHALL NOT be `fully drawn`, whatever its cover. (Corrected after review, task 4.3: the brief said "cover is a reported 0", but `tests/replay/capture-reported.test.ts` pins a deliberate 0.1% cover tolerance, cover 0.001 fully drawn and 0.0011 partly drawn. The tolerance applies to cover only.)
5. WHERE cover is not reported, WHEN `verdictAt` is evaluated, THE Verdict text SHALL contain neither the word "drawn" nor the word "covered".
6. WHERE a tracked rectangle is given in screen space, WHEN its Verdict is compared with the Verdict of the same rectangle in a y-down world whose camera is the unit square, THE Verdict state, on-screen share, visible share, cover, screen rectangle and gap directions SHALL be equal; each gap distance SHALL agree after unit conversion (the screen percentage divided by 100 equals the unit-square distance, each rounded to two decimals of its own unit); and for every state other than `outside the view` the text SHALL be equal. (Corrected after review, task 4.3: screen-space gaps are worded as a share of the screen, "below the screen by 12% of its height", and world gaps in world units, "0.12 px below the screen". `tests/replay/capture-reported.test.ts` ("uses screen fractions even when the world uses yUp and has no camera") and the report table and desk tests pin that wording, so equal outside-the-view text was too strict about the unit, not a defect.)

### Requirement 5: "later" is right

**User Story:** As a reviewer of the report, I want the "fully drawn N later" delay to equal an exhaustive search, so that the time the screen promises is the first moment it actually happens.

#### Acceptance Criteria

1. WHERE the camera history and the track sample history are any valid sorted histories and the query time is any sample time, WHEN `nextFullReport` is asked for the delay to `fully drawn`, THE Next_Full_Report SHALL return the same delay as a brute-force walk that evaluates the Verdict at every distinct time strictly after the query at which a sample the Verdict reads changes (a track sample, or a camera sample for a world track).
2. WHERE those same inputs hold, WHEN `nextFullReport` is asked for the delay to `fully inside the view`, THE Next_Full_Report SHALL return the same delay as the brute-force walk over those times for that target.

(Corrected after review, task 5.3: 5.1 and 5.2 first said "every distinct sample time at or after the query". "Later" means strictly after: the brief and the report say "fully drawn N s later", `reportTable.ts` asks for the delay only when the verdict at the query does not already meet the target, and the example test in `tests/replay/capture-reported.test.ts` expects null when the thing meets the target at the query time and at no later sample. A screen track's Verdict is measured against the unit square, so a camera sample is not a time at which it can change; the example test "only checks screen track changes for a projected target" pins that. Both shrunk failures were the oracle's error, not the code's. When the Verdict at the query misses the target, as it always does when the report asks, the first later time that meets it is a change in a stream the Verdict reads, so the two readings agree there.)
3. WHERE no later sample time reaches the target, WHEN `nextFullReport` is asked, THE Next_Full_Report SHALL return null and the brute-force walk SHALL also find none.

### Requirement 6: the recorder writes what it was told

**User Story:** As a reviewer of the recorder, I want every written sample to equal the latest reported value at its frame with no redundant repeats, so that a capture is a faithful, compact record of what the game said.

#### Acceptance Criteria

1. WHERE the session is any interleaving of `camera`, `track`, `untrack` and frame grabs with valid values, WHEN the recording is stopped, THE Recorder SHALL write for the camera and for each track, at each frame time, the latest value reported at or before that frame.
2. WHERE the session is any such interleaving, WHEN the recording is stopped, THE Recorder SHALL write no two equal samples in a row for any track or for the camera.
3. WHERE the session is any such interleaving, WHEN the recording is stopped, THE Recorder SHALL write every camera and track sample time as a listed frame time, in non-decreasing order.
4. WHERE any call to `camera`, `track` or `untrack` carries a malformed value, WHEN that call is made during recording, THE Recorder SHALL leave the last good value in place and SHALL NOT throw.

### Requirement 7: samples resolve to the value in force

**User Story:** As a reviewer of the report, I want the sample lookup and the world bounds to match a plain definition, so that every verdict and map is read from the right sample. (Addition found by reading `src/capture/reported.ts`.)

#### Acceptance Criteria

1. WHERE the sample list is any list sorted by time and the query is any time, WHEN `afterTime` is evaluated, THE Sample_Index SHALL return the count of samples whose time is at or before the query, equal to a linear scan.
2. WHERE the sample list is any list sorted by time, including repeated times and `gone` markers, and the query is any time, WHEN `sampleAt` is evaluated, THE Sample_Index SHALL return the last positioned sample at or before the query and undefined when that sample is a `gone` marker or none precedes the query.
3. WHERE the capture holds any world camera samples and any world and screen track samples, WHEN `worldExtent` is evaluated, THE World_Extent SHALL return the tightest rectangle containing every world camera rectangle and every positioned world track rectangle, excluding screen-space tracks and `gone` markers, and undefined when none exist.

### Requirement 8: capture check on save

**User Story:** As the owner relying on save hooks, I want a second hook that runs the capture tests, the new property tests among them, when I save the recorder or the capture app, so that a change to either is checked the way the replay core already is.

#### Acceptance Criteria

1. THE Capture_Check_Hook SHALL be defined as a `PostFileSave` hook named "Capture check on save" whose matcher fires on a save under `src/capture/` or `tools/poltergeist-recorder/` and does not fire on the paths the replay-check hook already covers.
2. THE Capture_Check_Hook SHALL run a launcher script that is a sibling of `scripts/replay-check-diag.mjs` and SHALL reuse that script's uppercase-drive-letter launch approach rather than editing `scripts/replay-check-diag.mjs`.
3. WHEN the launcher script runs, THE launcher script SHALL run the capture test files, including the new property test files, and SHALL complete in under one minute, with the hook timeout set to match.
4. WHEN the launcher script is run once from the command line, THE launcher script's output SHALL be saved to `evidence/kiro-features-20261204/recorder-checks/capture-check-first-run.txt`, recording that a save inside the Kiro IDE has not been tried.
5. WHEN the launcher script is run again after the review-1 changes, IF its test file or test counts differ from those in `capture-check-first-run.txt`, THEN the output SHALL be saved to a new `evidence/kiro-features-20261204/recorder-checks/capture-check-second-run.txt`; `capture-check-first-run.txt` SHALL stay unchanged in every case. (Added after review-1.)

### Requirement 9: the zip reader accepts what other zip tools write

**User Story:** As a level designer who unzipped a capture to watch the video and zipped it again with another tool, I want the capture screen to open that archive with the same manifest and video, so that a legitimate re-zip is not refused. (Added after review-1.)

#### Acceptance Criteria

1. WHERE the manifest is any valid version-2 capture manifest, the video is any non-empty byte sequence, and the Test_Zip_Writer writes them with any combination of: each entry stored or deflated; any file comment; any entry comment; any internal attributes; any external attributes; any "version made by", chosen per entry; any DOS time and date; extra fields with any header ID other than the ZIP64 ID `0x0001`, in the local header, the central header or both; general purpose bits 1, 2 and 11 set or clear; any entry order; and unrelated entries such as a folder entry or `__MACOSX/._video.webm`, WHEN the Capture_Reader opens the archive, THE Capture_Reader SHALL return the Original_Content.
2. WHERE those same inputs hold and any entry is written with general purpose bit 3 set, a local CRC-32 and local sizes of 0, and a Data_Descriptor with or without its signature, WHEN the Capture_Reader opens the archive, THE Capture_Reader SHALL take that entry's CRC-32 and sizes from the central header and SHALL return the Original_Content.
3. WHEN the Capture_Reader opens a stored archive whose entries carry non-zero internal and external attributes and a different "version made by" each, and whose end record carries a file comment, THE Capture_Reader SHALL return the Original_Content.
4. WHEN the Capture_Reader opens an archive whose capture.json and video entries are both deflated, THE Capture_Reader SHALL return the Original_Content.
5. WHEN the Capture_Reader opens an archive whose capture.json and video entries are both deflated and written with general purpose bit 3 and Data_Descriptors, THE Capture_Reader SHALL return the Original_Content.
6. IF any entry the Capture_Reader would return carries a ZIP64 extra field, or the end record or a size or offset field carries a ZIP64 marker, THEN THE Capture_Reader SHALL refuse the archive with the sentence that it cannot open ZIP64 captures.
7. IF the bytes of an entry the Capture_Reader would return, after inflating when the entry is deflated, do not match the CRC-32 or the size in that entry's central header, THEN THE Capture_Reader SHALL refuse the archive in a single sentence.

### Requirement 10: the checksum walks bytes by index

**User Story:** As someone saving and opening a ten-minute capture of tens of megabytes, I want the CRC-32 to walk the bytes with an indexed loop, so that checking the capture once on save and once on open is not slowed by the iterator protocol. (Added after review-1.)

#### Acceptance Criteria

1. THE Recorder's `crc32` in `tools/poltergeist-recorder/poltergeist-recorder.js` SHALL read the bytes with an indexed loop over `bytes.length`.
2. THE Capture_Reader's `crc32` in `src/capture/readFile.ts` SHALL read the bytes with an indexed loop over `bytes.length`.
3. WHERE the bytes are any byte sequence split at any point, WHEN `crc32` is computed after the change, THE Recorder SHALL return values equal to `zlib.crc32`, as Property 4 already checks.
4. WHEN each `crc32` is timed in Node on one 64 MB buffer before and after the change, THE two timings for each copy SHALL be reported in the final answer for the review-1 changes, together with the Node version.
5. THE Recorder_Demo_Copy SHALL be byte-identical to the Recorder files in `tools/poltergeist-recorder/`, as checked by the existing test in `tests/replay/capture-recorder.test.ts` that compares `poltergeist-recorder.js` and `poltergeist-recorder.d.ts` in both places.
