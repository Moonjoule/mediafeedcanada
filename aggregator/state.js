import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

// Write to a temp file in the same directory, then rename: readers never see a half-written file.
export const writeJsonAtomic = async (path, data) => {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(tmp, path);
};

// State is private (never published). Per source it holds:
// etag, lastModified, failures, nextTry, lastFetched, lastFetchOk, items (last good).
// A missing or corrupt file just means a cold start.
export const loadState = async (path) => {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'));
    return parsed && typeof parsed.sources === 'object' ? parsed : { sources: {} };
  } catch {
    return { sources: {} };
  }
};

export const saveState = (path, state) => writeJsonAtomic(path, state);
