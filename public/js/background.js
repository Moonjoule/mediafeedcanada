// Optional page background chosen by the visitor. The image never leaves this browser:
// it is checked, shrunk and re-encoded on a canvas, kept in IndexedDB (localStorage is too small),
// and shown through a blob: URL. Every storage touch is wrapped so the page works with storage blocked.

import { OPACITY } from './prefs.js';

const DB_NAME = 'startpage';
const STORE = 'images';
const KEY = 'background';
const TYPES = ['image/png', 'image/jpeg', 'image/webp']; // never SVG
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_SIDE = 2560;

export const isAcceptableImage = (file) => TYPES.includes(file?.type) && file.size > 0 && file.size <= MAX_FILE_BYTES;

// Scale down (never up) so the longest side is at most `max`
export const fitWithin = (width, height, max = MAX_SIDE) => {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
};

const openDb = () =>
  new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const withStore = async (mode, action) => {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
};

const loadImage = async () => {
  try {
    const blob = await withStore('readonly', (store) => store.get(KEY));
    return blob instanceof Blob && TYPES.includes(blob.type) ? blob : null;
  } catch {
    return null;
  }
};

// Returns true if kept, false if storage is unavailable
const saveImage = async (blob) => {
  try {
    await withStore('readwrite', (store) => store.put(blob, KEY));
    return true;
  } catch {
    return false;
  }
};

const deleteImage = async () => {
  try {
    await withStore('readwrite', (store) => store.delete(KEY));
  } catch {
    // nothing stored, or storage blocked: either way there is nothing to remove
  }
};

// Decoding proves the file is a real image. Re-encoding as JPEG caps the size and drops metadata such as GPS location.
const shrinkImage = async (file) => {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = 'white'; // transparent PNGs get a plain backdrop
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return await new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))), 'image/jpeg', 0.82);
    });
  } finally {
    bitmap.close();
  }
};

let currentUrl = null;
const show = (blob) => {
  const root = document.documentElement;
  if (currentUrl) URL.revokeObjectURL(currentUrl);
  currentUrl = blob ? URL.createObjectURL(blob) : null;
  if (currentUrl) {
    root.style.setProperty('--bg-image', `url("${currentUrl}")`);
    root.dataset.bg = '';
  } else {
    root.style.removeProperty('--bg-image');
    delete root.dataset.bg;
  }
};

// getOpacity / setOpacity read and save the panel opacity (percent) in the visitor's prefs.
// getMinOpacity is the floor set by the chosen colour scheme; the saved preference is left as it was.
export const initBackground = ({ getOpacity, setOpacity, getMinOpacity }) => {
  const $ = (id) => document.getElementById(id);
  const fileInput = $('bg-file');
  const controls = $('bg-controls');
  const slider = $('bg-opacity');
  const readout = $('bg-opacity-value');
  const note = $('bg-note');

  const applyOpacity = (value) => {
    const min = getMinOpacity();
    const percent = Math.max(value, min);
    slider.min = String(min);
    $('bg-floor-note').hidden = min === OPACITY.min;
    document.documentElement.style.setProperty('--surface-opacity', `${percent}%`);
    slider.value = String(percent);
    readout.textContent = `${percent}%`;
  };
  applyOpacity(getOpacity());

  loadImage().then((blob) => {
    if (!blob) return;
    show(blob);
    controls.hidden = false;
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (!isAcceptableImage(file)) {
      note.textContent = 'Choose a PNG, JPEG or WebP image under 15 MB.';
      fileInput.value = '';
      return;
    }
    note.textContent = 'Preparing image…';
    try {
      const blob = await shrinkImage(file);
      show(blob);
      controls.hidden = false;
      note.textContent = (await saveImage(blob))
        ? 'Background set. It stays on this device.'
        : "Background set, but your browser is blocking storage, so it won't be remembered after you leave.";
    } catch {
      note.textContent = 'That image could not be read. Try a different file.';
    } finally {
      fileInput.value = '';
    }
  });

  // Live preview while dragging; saved once the slider is released
  slider.addEventListener('input', () => applyOpacity(Number(slider.value)));
  slider.addEventListener('change', () => setOpacity(Number(slider.value)));

  const clear = async () => {
    show(null);
    controls.hidden = true;
    await deleteImage();
  };
  $('bg-remove').addEventListener('click', async () => {
    await clear();
    note.textContent = 'Background removed.';
    fileInput.focus(); // the Remove button is gone; keep focus in the panel
  });

  // "Reset to defaults": no image, default opacity
  return {
    refresh: () => applyOpacity(getOpacity()),
    reset: async () => {
      await clear();
      applyOpacity(getOpacity());
      note.textContent = '';
    },
  };
};
