import { useState } from 'react';
import { useStore } from '../store.js';

// Templates hold only the frame/layout setup (no photos) — save the current
// project's structure under a name, or load one back in later.
export default function TemplatesMenu() {
  const saveAsTemplate = useStore((s) => s.saveAsTemplate);
  const loadTemplateAction = useStore((s) => s.loadTemplate);
  const deleteTemplateAction = useStore((s) => s.deleteTemplate);

  const [open, setOpen] = useState(false);
  const [templates, setTemplates] = useState(() => useStore.getState().listTemplates());

  function refresh() {
    setTemplates(useStore.getState().listTemplates());
  }

  function onSave() {
    const name = window.prompt('Save this layout as a template named:');
    if (!name) return;
    saveAsTemplate(name);
    refresh();
  }

  function onLoad(id) {
    if (!window.confirm('Load this template? It replaces the current slides and bridges (photos are not affected by templates either way).')) {
      return;
    }
    loadTemplateAction(id);
    setOpen(false);
  }

  function onDelete(id, e) {
    e.stopPropagation();
    if (!window.confirm('Delete this template?')) return;
    deleteTemplateAction(id);
    refresh();
  }

  return (
    <div className="relative">
      <button
        onClick={() => {
          refresh();
          setOpen((o) => !o);
        }}
        className="text-xs px-2 py-1 rounded border border-neutral-200 hover:bg-neutral-50"
      >
        Templates
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-1 w-56 bg-white border border-neutral-200 rounded shadow-lg z-50 p-2">
          <button
            onClick={onSave}
            className="w-full text-xs px-2 py-1.5 border rounded hover:bg-neutral-50 mb-2"
          >
            Save current layout as template
          </button>
          {templates.length === 0 ? (
            <div className="text-xs text-neutral-400 px-1 py-1">No saved templates yet.</div>
          ) : (
            <div className="space-y-1 max-h-56 overflow-y-auto">
              {templates.map((t) => (
                <div
                  key={t.id}
                  onClick={() => onLoad(t.id)}
                  className="flex justify-between items-center gap-2 text-xs px-2 py-1.5 rounded hover:bg-neutral-50 cursor-pointer"
                >
                  <span className="truncate">{t.name}</span>
                  <button onClick={(e) => onDelete(t.id, e)} className="text-red-500 hover:text-red-700 shrink-0">
                    Delete
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
