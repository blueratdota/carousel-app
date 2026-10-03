import { useState } from 'react';
import { ASPECT_RATIOS, frameById, useStore } from '../store.js';
import { downloadSlides } from './exportZip.js';

// Both download entry points — the toolbar button and the per-slide row action
// — need the same store reads, the same progress text and the same error
// handling, so they share this instead of each keeping a copy.
//
// The store is read with getState() at click time rather than subscribed to:
// an export is a one-shot snapshot of the project, and subscribing would
// re-render every slide row on every keystroke in the project-name field.
export default function useDownloadSlides() {
  const [status, setStatus] = useState(null); // null | { text, error }
  const busy = !!status && !status.error;

  // indices: 0-based slide positions, or omitted for the whole carousel.
  async function download(indices) {
    if (busy) return;
    const s = useStore.getState();
    setStatus({ text: 'Preparing images…' });
    try {
      await downloadSlides({
        slides: s.slides,
        bridges: s.bridges,
        aspectRatio: ASPECT_RATIOS.find((r) => r.id === s.aspectRatio),
        frameById,
        format: s.exportFormat,
        projectName: s.projectName,
        slideWidth: s.exportWidth,
        indices,
        onProgress: (text) => setStatus({ text }),
      });
      setTimeout(() => setStatus(null), 1500);
    } catch (err) {
      setStatus({ text: err.message || 'Export failed.', error: true });
    }
  }

  return { download, status, busy };
}
