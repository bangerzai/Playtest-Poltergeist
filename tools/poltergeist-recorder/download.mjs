import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

// Call with a fresh download directory. Chromium renames .crdownload only on completion.
export async function downloadCapture(page, directory, filename) {
  const session = await page.createCDPSession();
  try {
    await session.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: directory });
    await page.click('#save');
    const path = join(directory, filename);
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
      try {
        const { size } = await stat(path);
        if (size) return { path, size };
      } catch (err) { if (err.code !== 'ENOENT') throw err; }
      await delay(200);
    }
    throw new Error('No completed download of ' + filename);
  } finally { await session.detach(); }
}
