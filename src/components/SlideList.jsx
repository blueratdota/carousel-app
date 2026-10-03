import { ChevronDown, ChevronUp, Copy, Download, Link2, Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useStore, frameById } from '../store.js';
import Confirm from './common/Confirm.jsx';
import SlideLayers from './SlideLayers.jsx';
import useDownloadSlides from '../lib/useDownloadSlides.js';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from 'cn';

// Terse icon buttons need names. Each row action is a tooltip'd icon button
// with an aria-label, rather than the bare "↑ ↓ Duplicate Delete" text run.
function RowAction({ label, onClick, children, className }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          className={className}
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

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

  // One slide comes down as a plain image (no ZIP) — see downloadSlides. The
  // id is tracked only so the spinner lands on the row you clicked; the
  // hook's own `busy` is what actually blocks a second export.
  const { download, status, busy } = useDownloadSlides();
  const [exportingId, setExportingId] = useState(null);
  function downloadSlide(slide, i) {
    setExportingId(slide.id);
    download([i]);
  }

  return (
    <div className="w-60 shrink-0 border-r flex flex-col">
      <ScrollArea className="flex-1">
        <div className="p-2 space-y-2">
          {slides.map((slide, i) => {
            const frame = frameById(slide.frameId);
            // App falls back to the first slide when nothing has been clicked
            // yet, so the list has to agree — otherwise slide 1 is the one the
            // properties panel is editing while its card looks unselected and
            // shows no layers.
            const selected = slide.id === (selectedSlideId ?? slides[0]?.id);
            const next = slides[i + 1];
            const bridge = next && bridges.find((b) => b.leftSlideId === slide.id && b.rightSlideId === next.id);
            const hasPhotos = Object.values(slide.images).some(Boolean);
            return (
              <div key={slide.id}>
                <div
                  onClick={() => selectSlide(slide.id)}
                  className={cn(
                    'rounded-lg border p-2 cursor-pointer text-sm transition-colors',
                    selected ? 'border-primary bg-muted' : 'hover:bg-muted/50',
                  )}
                >
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    {/* The name is truncated in a 240px rail, so the full one
                        has to stay reachable somewhere. */}
                    <span className="min-w-0 truncate" title={frame.name}>
                      <span className="text-muted-foreground tabular-nums">{i + 1}.</span> {frame.name}
                    </span>
                  </div>
                  <div className="flex gap-0.5 mt-1">
                    <RowAction label="Move up" onClick={() => moveSlide(slide.id, -1)}>
                      <ChevronUp />
                    </RowAction>
                    <RowAction label="Move down" onClick={() => moveSlide(slide.id, 1)}>
                      <ChevronDown />
                    </RowAction>
                    <RowAction label="Duplicate slide (⌘J)" onClick={() => duplicateSlide(slide.id)}>
                      <Copy />
                    </RowAction>
                    <RowAction
                      label={`Download slide ${i + 1}`}
                      onClick={() => downloadSlide(slide, i)}
                    >
                      {busy && exportingId === slide.id ? <Loader2 className="animate-spin" /> : <Download />}
                    </RowAction>
                    {/* Deleting a slide is unrecoverable and there is no undo,
                        so it asks — but only once there's something to lose. */}
                    {hasPhotos ? (
                      <Confirm
                        title={`Delete slide ${i + 1}?`}
                        description="Its photos and any bridge attached to it are removed too. This cannot be undone."
                        confirmLabel="Delete slide"
                        onConfirm={() => deleteSlide(slide.id)}
                      >
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete slide ${i + 1}`}
                          className="text-muted-foreground hover:text-destructive"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Trash2 />
                        </Button>
                      </Confirm>
                    ) : (
                      <RowAction
                        label="Delete slide"
                        onClick={() => deleteSlide(slide.id)}
                        className="text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 />
                      </RowAction>
                    )}
                  </div>
                  {/* Selecting a slide expands its card to show what is in it. */}
                  {selected && <SlideLayers slide={slide} />}
                </div>
                {next && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className={cn(
                      'w-full mt-1 h-7 text-[11px] border border-dashed',
                      bridge ? 'border-primary text-foreground' : 'text-muted-foreground',
                    )}
                    onClick={() => addOrOpenBridge(slide.id, next.id)}
                  >
                    <Link2 />
                    {bridge ? 'Select bridge' : 'Bridge across seam'}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </ScrollArea>
      {/* Export feedback for the row actions. The toolbar button shows its own;
          this one exists so a failed single-slide export isn't silent. */}
      {status && (
        <p
          role="status"
          className={cn('px-3 pb-1 text-[11px]', status.error ? 'text-destructive' : 'text-muted-foreground')}
        >
          {status.text}
        </p>
      )}
      <Button variant="outline" className="m-2 border-dashed" onClick={() => addSlide()}>
        <Plus />
        Add slide
      </Button>
    </div>
  );
}
