import { BringToFront, SendToBack, Type } from 'lucide-react';
import { ASPECT_RATIOS, useStore, frameById } from '../store.js';
import { effectiveSlotBox, slotLocked, stackedImageSlots } from '../lib/imageEdit.js';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from 'cn';

// Slot ids in frames-v1.js are already positional; this is only the presentation
// spelling of them, so it lives here rather than in the frame definitions.
const LAYER_NAMES = {
  image: 'Photo',
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
  middle: 'Middle',
  midLeft: 'Mid left',
  midRight: 'Mid right',
  midTop: 'Mid top',
  midBottom: 'Mid bottom',
  large: 'Large',
  small: 'Small',
  topLeft: 'Top left',
  topRight: 'Top right',
  bottomLeft: 'Bottom left',
  bottomRight: 'Bottom right',
};

function ZButton({ label, icon: Icon, disabled, onClick }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
        >
          <Icon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function LayerCard({ slide, slot, index, count, slideAspect, locked }) {
  const selectedSlotId = useStore((s) => s.selectedSlotId);
  const cropSlotId = useStore((s) => s.cropSlotId);
  const selectSlot = useStore((s) => s.selectSlot);
  const enterCropMode = useStore((s) => s.enterCropMode);
  const moveSlotZ = useStore((s) => s.moveSlotZ);

  const isText = slot.kind === 'text';
  const url = slide.images[slot.id];
  const text = slide.texts?.[slot.id] ?? '';
  const box = locked ? slot : effectiveSlotBox(slot, slide.imageEdits?.[slot.id]);
  const selected = selectedSlotId === slot.id;
  // cropSlotId means "this slot's content is being edited" — reframing a photo,
  // typing in a text box.
  const reframing = cropSlotId === slot.id;

  return (
    <div
      onClick={() => selectSlot(slot.id)}
      onDoubleClick={() => (isText || url) && enterCropMode(slide.id, slot.id)}
      title={
        isText
          ? 'Double-click to edit the text'
          : url
            ? 'Double-click to reframe'
            : 'Click to select, then add a photo'
      }
      className={cn(
        'flex w-full shrink-0 cursor-pointer items-center gap-2 rounded-lg border p-1.5 pr-2 transition-colors',
        // Same colour language as the canvas: violet selected, amber reframing.
        reframing
          ? 'border-amber-500 ring-2 ring-amber-500'
          : selected
            ? 'border-selection ring-2 ring-selection'
            : 'hover:bg-muted/50',
      )}
    >
      {/* Thumbnail keeps the layer's real aspect, so a wide banner reads as wide.
          In a fixed-width rail the WIDTH is the constant and the height follows
          — the other way round and a panorama layer would push the rail open. */}
      <div
        className="w-12 shrink-0 overflow-hidden rounded bg-muted"
        style={{ aspectRatio: (box.w / box.h) * slideAspect, minHeight: '1.5rem', maxHeight: '4rem' }}
      >
        {isText ? (
          <div className="flex h-full w-full items-center justify-center">
            <Type className="size-4 text-muted-foreground" />
          </div>
        ) : (
          url && <img src={url} alt="" draggable={false} className="h-full w-full object-cover" />
        )}
      </div>
      <div className="min-w-0">
        <div className="truncate text-xs">
          <span className="text-muted-foreground tabular-nums">{index + 1}</span>{' '}
          {isText ? 'Text' : (LAYER_NAMES[slot.id] ?? (slot.extra ? 'Pasted' : slot.id))}
        </div>
        {isText ? (
          <div className="truncate text-[11px] text-muted-foreground">{text.trim() || 'Empty'}</div>
        ) : (
          !url && <div className="text-[11px] text-muted-foreground">Empty</div>
        )}
        {count > 1 && (
          <div className="-ml-1 flex">
            <ZButton
              label="Bring to front (⌘])"
              icon={BringToFront}
              disabled={index === 0}
              onClick={() => moveSlotZ(slide.id, slot.id, 'front')}
            />
            <ZButton
              label="Send to back (⌘[)"
              icon={SendToBack}
              disabled={index === count - 1}
              onClick={() => moveSlotZ(slide.id, slot.id, 'back')}
            />
          </div>
        )}
      </div>
    </div>
  );
}

// The photo layers of one slide, shown inside that slide's card in the slide
// list — selecting a slide is what reveals them, so there is no separate
// toggle. Nothing here is new state: it is a read of stackedImageSlots plus the
// same selectSlot / enterCropMode / moveSlotZ actions the canvas uses, so the
// two always agree.
export default function SlideLayers({ slide }) {
  const aspectId = useStore((s) => s.aspectRatio);
  const selectedSlotId = useStore((s) => s.selectedSlotId);
  const cropSlotId = useStore((s) => s.cropSlotId);
  const ratio = ASPECT_RATIOS.find((a) => a.id === aspectId);

  const frame = frameById(slide.frameId);
  // stackedImageSlots sorts back-to-front for painting; the list reads the other
  // way round, front first, like every layers panel.
  const layers = [...stackedImageSlots(frame, slide)].reverse();

  // The editor never said what mode you were in. It does now.
  const hint = cropSlotId
    ? 'Editing — drag to pan a photo or type in a text box. Enter applies, Esc cancels.'
    : selectedSlotId
      ? 'Drag or arrows to move, handles to resize, double-click to edit. ⌘C/⌘V duplicates, ⌫ clears the photo.'
      : 'Click a layer to select it. T adds a text box, ⌘V pastes a copied layer.';

  return (
    // Selecting a LAYER must not bubble up to the card's "select this slide"
    // handler — selectSlide clears the slot selection, so the click would undo
    // itself the moment it landed.
    <div className="mt-2 border-t pt-2" onClick={(e) => e.stopPropagation()}>
      <div className="mb-1.5 px-0.5 text-[11px] font-medium text-muted-foreground">
        Layers <span className="tabular-nums">({layers.length})</span>
      </div>
      {layers.length === 0 ? (
        <p className="px-0.5 text-[11px] text-muted-foreground">This layout has no layers yet.</p>
      ) : (
        // Capped so a six-photo slide cannot push the rest of the list off
        // screen; the card grows to fit anything smaller. Tall enough for four
        // layers, which is where the built-in layouts mostly stop.
        <div className="flex max-h-80 flex-col gap-1.5 overflow-y-auto">
          {layers.map((slot, i) => (
            <LayerCard
              key={slot.id}
              slide={slide}
              slot={slot}
              index={i}
              count={layers.length}
              slideAspect={ratio.w / ratio.h}
              locked={slotLocked(frame, slot)}
            />
          ))}
        </div>
      )}
      <p className="mt-1.5 px-0.5 text-[10px] leading-snug text-muted-foreground">{hint}</p>
    </div>
  );
}
