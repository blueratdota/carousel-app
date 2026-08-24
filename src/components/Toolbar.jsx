import { ASPECT_RATIOS, useStore } from '../store.js';
import DownloadAllButton from './DownloadAllButton.jsx';
import TemplatesMenu from './TemplatesMenu.jsx';

export default function Toolbar() {
  const aspectRatio = useStore((s) => s.aspectRatio);
  const setAspectRatio = useStore((s) => s.setAspectRatio);
  const snappingEnabled = useStore((s) => s.snappingEnabled);
  const toggleSnapping = useStore((s) => s.toggleSnapping);
  const openPreview = useStore((s) => s.openPreview);
  const resetProject = useStore((s) => s.resetProject);

  function onClear() {
    if (window.confirm('Clear the whole project? This deletes every slide, photo, and bridge — it cannot be undone.')) {
      resetProject();
    }
  }

  return (
    <div className="h-12 shrink-0 border-b border-neutral-200 flex items-center px-3 gap-2">
      <span className="text-sm font-semibold mr-2">Carousel Maker</span>
      {ASPECT_RATIOS.map((r) => (
        <button
          key={r.id}
          onClick={() => setAspectRatio(r.id)}
          className={`text-xs px-2 py-1 rounded border ${
            aspectRatio === r.id ? 'border-blue-500 bg-blue-50' : 'border-neutral-200'
          }`}
        >
          {r.label}
        </button>
      ))}
      <button
        onClick={openPreview}
        className="ml-auto text-xs px-2 py-1 rounded border border-neutral-200 hover:bg-neutral-50"
      >
        Preview carousel
      </button>
      <DownloadAllButton />
      <TemplatesMenu />
      <button
        onClick={toggleSnapping}
        title="Hold Alt/Option while dragging to disable temporarily"
        className={`text-xs px-2 py-1 rounded border ${
          snappingEnabled ? 'border-blue-500 bg-blue-50' : 'border-neutral-200 text-neutral-500'
        }`}
      >
        Snapping: {snappingEnabled ? 'On' : 'Off'}
      </button>
      <button
        onClick={onClear}
        className="text-xs px-2 py-1 rounded border border-neutral-200 text-red-600 hover:bg-red-50"
      >
        Clear
      </button>
    </div>
  );
}
