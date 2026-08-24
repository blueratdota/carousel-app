import { useState } from 'react';
import { frameById, useStore } from '../store.js';
import { ASPECT_RATIOS } from '../store.js';
import { downloadAllSlides } from '../lib/exportZip.js';

export default function DownloadAllButton() {
  const slides = useStore((s) => s.slides);
  const bridges = useStore((s) => s.bridges);
  const aspectRatioId = useStore((s) => s.aspectRatio);
  const projectName = useStore((s) => s.projectName);
  const setProjectName = useStore((s) => s.setProjectName);
  const exportFormat = useStore((s) => s.exportFormat);
  const setExportFormat = useStore((s) => s.setExportFormat);

  const [status, setStatus] = useState(null); // null | { text, error }
  const busy = !!status && !status.error;

  async function onDownloadAll() {
    if (busy) return;
    setStatus({ text: 'Preparing images…' });
    try {
      const aspectRatio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId);
      await downloadAllSlides({
        slides,
        bridges,
        aspectRatio,
        frameById,
        format: exportFormat,
        projectName,
        onProgress: (text) => setStatus({ text }),
      });
      setTimeout(() => setStatus(null), 1500);
    } catch (err) {
      setStatus({ text: err.message || 'Export failed.', error: true });
    }
  }

  return (
    <div className="flex items-center gap-2">
      <input
        type="text"
        placeholder="Project name"
        value={projectName}
        onChange={(e) => setProjectName(e.target.value)}
        className="text-xs px-2 py-1 border rounded border-neutral-200 w-28"
      />
      <select
        value={exportFormat}
        onChange={(e) => setExportFormat(e.target.value)}
        className="text-xs px-1 py-1 border rounded border-neutral-200"
      >
        <option value="jpeg">JPG</option>
        <option value="png">PNG</option>
      </select>
      <button
        onClick={onDownloadAll}
        disabled={busy}
        className="text-xs px-2 py-1 rounded border border-blue-500 bg-blue-50 text-blue-700 hover:bg-blue-100 disabled:opacity-50"
      >
        {busy ? 'Exporting…' : 'Download all'}
      </button>
      {status && (
        <span className={`text-xs ${status.error ? 'text-red-600' : 'text-neutral-500'}`}>
          {status.text}
          {status.error && (
            <button className="ml-1 underline" onClick={onDownloadAll}>
              Retry
            </button>
          )}
        </span>
      )}
    </div>
  );
}
