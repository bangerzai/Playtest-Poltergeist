# Review of your checks, from reading the changes

Your properties found three real faults in code written without you, and you were right in the two places where you judged the property wrong and not the code. Two things need correcting. The first is my mistake in the brief, not yours.

## 1. The zip reader is now too strict, because the brief asked for the wrong property

The brief said: "flipping any one byte of the directory is refused". You made that hold by refusing any archive whose directory differs from what the recorder writes: a file comment, file attributes, a different "version made by", or a local header that is not a byte-for-byte copy of the central one.

That breaks something the reader is meant to do. A person may unzip a capture to watch the video and zip it again, and the reader supports deflated entries for exactly that case (see `tools/poltergeist-recorder/README.md`). Zips written by Windows Explorer, macOS Finder, 7-Zip or Python set file attributes, often write a different "version made by" per entry, and may use a data descriptor (general purpose bit 3), in which case the local header's checksum and sizes are zero and the central header holds the real ones. All of those are valid zips with the right bytes, and all are refused now.

What must actually hold is this: **the reader never hands back different content without saying so, and never throws.** State the property that way:

- For any single-byte change anywhere in the directory or the end record, `readCaptureFile` either refuses in a sentence, or returns exactly the original manifest and exactly the original video bytes.
- Keep the checksum verification you added. It is what makes the property true, and it was a real gap.
- Accept what other zip tools legitimately write: file and entry comments, internal and external attributes, any "version made by", extra fields (already skipped, except ZIP64 which stays refused), and data descriptors (take sizes and checksum from the central directory when bit 3 is set).
- Add tests with archives a different tool would write. Node's `zlib` can deflate an entry for you; build at least: one stored archive with attributes and a comment, one deflated archive, and one deflated archive that uses data descriptors. Each must open and give back the same manifest and bytes.
- Correct the requirement and the design note, saying that the first wording came from the brief and why it was wrong.

## 2. The checksum loop is slow, in both places

`crc32` in `src/capture/readFile.ts` and in `tools/poltergeist-recorder/poltergeist-recorder.js` walks the bytes with `for (const byte of bytes)`. On a typed array that goes through the iterator protocol for every byte. A ten-minute capture is tens of megabytes, checked once when saved and now once when opened.

Use an indexed loop in both. Measure both versions on a 64 MB buffer in Node, put the two timings in your final answer, and keep the recorder's copy in `public/recorder-demo/` byte-identical to the one in `tools/poltergeist-recorder/` (an existing test compares them, or should: add one if none does).

## Still to check after that

Run the whole verification again, and the hook script, and replace `capture-check-first-run.txt` only if its numbers changed; keep the first one as it is and add a second file if so.
