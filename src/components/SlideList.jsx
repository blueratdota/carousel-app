import { useStore, frameById } from '../store.js';

export default function SlideList() {
  const slides = useStore((s) => s.slides);
  const selectedSlideId = useStore((s) => s.selectedSlideId);
  const selectSlide = useStore((s) => s.selectSlide);
  const addSlide = useStore((s) => s.addSlide);
  const duplicateSlide = useStore((s) => s.duplicateSlide);
  const deleteSlide = useStore((s) => s.deleteSlide);
  const moveSlide = useStore((s) => s.moveSlide);
  const bridges = useStore((s) => s.bridges);
  const addOrOpenBridge = useStore((s) => s.addOrOpenBridge);

  return (
    <div className="w-56 shrink-0 border-r border-neutral-200 flex flex-col">
      <div className="flex-1 overflow-y-auto p-2 space-y-2">
        {slides.map((slide, i) => {
          const frame = frameById(slide.frameId);
          const selected = slide.id === selectedSlideId;
          const next = slides[i + 1];
          const bridge = next && bridges.find((b) => b.leftSlideId === slide.id && b.rightSlideId === next.id);
          return (
            <div key={slide.id}>
              <div
                onClick={() => selectSlide(slide.id)}
                className={`border rounded p-2 cursor-pointer text-sm ${
                  selected ? 'border-blue-500 bg-blue-50' : 'border-neutral-200'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span>
                    {i + 1}. {frame.name}
                  </span>
                </div>
                <div className="flex gap-1 mt-1 text-xs text-neutral-500">
                  <button onClick={(e) => { e.stopPropagation(); moveSlide(slide.id, -1); }}>↑</button>
                  <button onClick={(e) => { e.stopPropagation(); moveSlide(slide.id, 1); }}>↓</button>
                  <button onClick={(e) => { e.stopPropagation(); duplicateSlide(slide.id); }}>Duplicate</button>
                  <button onClick={(e) => { e.stopPropagation(); deleteSlide(slide.id); }}>Delete</button>
                </div>
              </div>
              {next && (
                <button
                  className={`w-full mt-1 text-[11px] py-0.5 rounded border border-dashed ${
                    bridge ? 'border-blue-400 text-blue-600 bg-blue-50' : 'border-neutral-300 text-neutral-400 hover:text-neutral-600'
                  }`}
                  onClick={() => addOrOpenBridge(slide.id, next.id)}
                >
                  {bridge ? '🔗 Edit bridge photo' : '+ Bridge photo across seam'}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <button
        className="m-2 py-2 border border-dashed border-neutral-300 rounded text-sm text-neutral-600 hover:bg-neutral-50"
        onClick={() => addSlide()}
      >
        + Add slide
      </button>
    </div>
  );
}
