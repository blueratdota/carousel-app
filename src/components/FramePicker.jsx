import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  BringToFront,
  Copy,
  ClipboardPaste,
  Frame,
  Image as ImageIcon,
  Italic,
  RotateCcw,
  SendToBack,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { bridgeBoxFromFrame } from '../frames/frames-v1.js';
import { CUSTOM_CATEGORY } from '../frames/customLayouts.js';
import { CustomLayoutBar, CustomLayoutActions } from './CustomLayouts.jsx';
import { ASPECT_RATIOS, allFrames, useStore, frameById } from '../store.js';
import {
  DEFAULT_IMAGE_EDIT,
  clampZoom,
  coverZoom,
  slideImageSlots,
  slotBoxAspect,
  slotInnerRect,
  slotLocked,
} from '../lib/imageEdit.js';
import { DEFAULT_TEXT_STYLE, FONTS, textStyle } from '../lib/textBox.js';
import Confirm from './common/Confirm.jsx';
import SliderField from './common/SliderField.jsx';
import UploadButton from './common/UploadButton.jsx';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from 'cn';

const CATEGORY_LABELS = {
  '1-photo': '1 Photo',
  '2-photo': '2 Photos',
  '3-photo': '3 Photos',
  '4-photo': '4+ Photos',
  polaroid: 'Polaroid',
  overlay: 'Photo over photo',
  panorama: 'Panorama (spans 2 slides)',
  text: 'Text',
  // Last, so the built-in presets read as one list and the user's own sit
  // below them with their own controls.
  [CUSTOM_CATEGORY]: 'Custom Layout',
};

const FIT_MODES = [
  { value: 'fill', label: 'Fill', hint: 'Fill the whole layer; anything outside it is hidden, never deleted' },
  { value: 'fit', label: 'Fit', hint: 'Show the whole photo, letterboxed inside the layer' },
];

// Shared by this panel and the bridge editor: the fill/fit choice is one
// either/or, so it's one toggle group — and each option explains its tradeoff
// instead of leaving you to click and see.
export function FitModeToggle({ value, onChange, className }) {
  return (
    <ToggleGroup
      type="single"
      size="sm"
      variant="outline"
      value={value ?? 'fill'}
      onValueChange={(v) => v && onChange(v)}
      aria-label="How the photo fills its layer"
      className={className}
    >
      {FIT_MODES.map((m) => (
        <Tooltip key={m.value}>
          <TooltipTrigger asChild>
            <ToggleGroupItem value={m.value}>{m.label}</ToggleGroupItem>
          </TooltipTrigger>
          <TooltipContent>{m.hint}</TooltipContent>
        </Tooltip>
      ))}
    </ToggleGroup>
  );
}

function ImagePanel({ slide, slotId }) {
  const setImage = useStore((s) => s.setImage);
  const setImageEdit = useStore((s) => s.setImageEdit);
  const resetImageEdit = useStore((s) => s.resetImageEdit);
  const resetFrameOverride = useStore((s) => s.resetFrameOverride);
  const enterCropMode = useStore((s) => s.enterCropMode);
  const exitCropMode = useStore((s) => s.exitCropMode);
  const cropSlotId = useStore((s) => s.cropSlotId);
  const clearSlotSelection = useStore((s) => s.clearSlotSelection);
  const copySlot = useStore((s) => s.copySlot);
  const pasteSlot = useStore((s) => s.pasteSlot);
  const deleteSlot = useStore((s) => s.deleteSlot);
  const slotClipboard = useStore((s) => s.slotClipboard);

  const aspectRatioId = useStore((s) => s.aspectRatio);

  const edit = slide.imageEdits?.[slotId] ?? DEFAULT_IMAGE_EDIT;
  const frame = frameById(slide.frameId);
  const cropping = cropSlotId === slotId;
  const slot = slideImageSlots(frame, slide).find((i) => i.id === slotId);
  const locked = !!slot && slotLocked(frame, slot);

  // Fill is Fit zoomed until an axis fills the box, so both buttons are really
  // just zoom presets — which is why clicking Fill moves the zoom readout.
  const ratio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId);
  const cover =
    slot && edit.naturalAspect
      ? clampZoom(coverZoom(slotBoxAspect(frame, slot, edit, ratio.w / ratio.h), edit.naturalAspect))
      : null;
  const near = (a, b) => Math.abs(a - b) < 0.005;
  // Neither button is lit at an in-between zoom — claiming "Fit" while showing a
  // crop is what made this control untrustworthy in the first place.
  const fitValue = cover && near(edit.zoom, cover) ? 'fill' : near(edit.zoom, 1) ? 'fit' : undefined;
  const setFit = (mode) =>
    setImageEdit(slide.id, slotId, {
      fitMode: 'fit',
      zoom: mode === 'fill' && cover ? cover : 1,
      panX: 0,
      panY: 0,
    });

  return (
    <div className="mb-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Layer</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Deselect photo" onClick={clearSlotSelection}>
          <X />
        </Button>
      </div>

      <UploadButton full onUrl={(url) => setImage(slide.id, slotId, url)}>
        {slide.images?.[slotId] ? 'Replace photo' : 'Add photo'}
      </UploadButton>

      {!cropping && (
        <Button variant="outline" size="sm" className="w-full" onClick={() => enterCropMode(slide.id, slotId)}>
          <Frame />
          Reframe photo
        </Button>
      )}

      {/* Copy/paste duplicates the whole tile — box, photo and crop — as a new
          layer on this slide, so a layout is somewhere to start rather than a
          fixed number of photos. */}
      <div className="flex gap-2">
        <Button variant="outline" size="sm" className="flex-1" onClick={() => copySlot(slide.id, slotId)}>
          <Copy />
          Copy
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="flex-1"
          disabled={!slotClipboard}
          onClick={() => pasteSlot(slide.id)}
        >
          <ClipboardPaste />
          Paste
        </Button>
      </div>

      <Button variant="ghost" size="sm" className="w-full" onClick={() => resetImageEdit(slide.id, slotId)}>
        <RotateCcw />
        Restore original fit
      </Button>

      {slot?.extra && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full text-destructive hover:text-destructive"
          onClick={() => deleteSlot(slide.id, slotId)}
        >
          <Trash2 />
          Delete layer
        </Button>
      )}

      {!locked && (
        <Button variant="ghost" size="sm" className="w-full" onClick={() => resetFrameOverride(slide.id, slotId)}>
          <RotateCcw />
          Reset layer size/position
        </Button>
      )}

      {cropping && (
        <div className="rounded-lg border border-dashed p-3 space-y-3">
          <p className="text-xs text-muted-foreground">
            Reframe — drag the photo to pan, scroll or use the slider to zoom. Nothing is ever
            cut; zoom back out to recover the rest.
          </p>

          <div className="space-y-1.5">
            <Label className="text-xs font-normal text-muted-foreground">Fit</Label>
            <FitModeToggle value={fitValue} onChange={setFit} className="w-full [&>*]:flex-1" />
          </div>

          {/* Max stretches to clear the cover zoom, so a photo whose aspect is
              far from its box can still reach Fill on the slider. */}
          <SliderField
            label="Zoom"
            min={1}
            max={Math.max(5, Math.ceil(cover ?? 1))}
            step={0.01}
            defaultValue={1}
            value={edit.zoom}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => setImageEdit(slide.id, slotId, { zoom: clampZoom(v) })}
          />

          <SliderField
            label="Rotate"
            min={-180}
            max={180}
            step={1}
            defaultValue={0}
            value={edit.rotation}
            format={(v) => `${v}°`}
            onChange={(v) => setImageEdit(slide.id, slotId, { rotation: v })}
          />

          <div className="flex gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="flex-1"
              onClick={() => resetImageEdit(slide.id, slotId)}
            >
              Reset
            </Button>
            <Button variant="outline" size="sm" className="flex-1" onClick={() => exitCropMode(false)}>
              Cancel
            </Button>
            <Button size="sm" className="flex-1" onClick={() => exitCropMode(true)}>
              Done
            </Button>
          </div>
        </div>
      )}

      <Separator />
    </div>
  );
}


// Bridge properties. A bridge is an alternative selection to a photo layer, so
// this replaces the Layer panel rather than sitting alongside it — the same
// "controls follow the selection" rule the rest of the panel already uses.
// These used to live in a modal; the bridge is now dragged directly on the
// canvas, and only its styling needs a home.
function BridgePanel({ bridge }) {
  const updateBridge = useStore((s) => s.updateBridge);
  const aspectRatioId = useStore((s) => s.aspectRatio);
  const setBridgeImage = useStore((s) => s.setBridgeImage);
  const deleteBridge = useStore((s) => s.deleteBridge);
  const resetBridgeFrame = useStore((s) => s.resetBridgeFrame);
  const resetBridgeCrop = useStore((s) => s.resetBridgeCrop);
  const clearSlotSelection = useStore((s) => s.clearSlotSelection);

  // Same model as a photo layer: Fill is Fit zoomed to the cover factor, so the
  // zoom readout moves when you press it.
  const ratio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId);
  const cover = bridge.naturalAspect
    ? clampZoom(coverZoom((bridge.w / bridge.h) * (ratio.w / ratio.h), bridge.naturalAspect))
    : null;
  const nearBridge = (a, b) => Math.abs(a - b) < 0.005;
  const bridgeZoom = bridge.zoom ?? 1;
  const bridgeFitValue =
    cover && nearBridge(bridgeZoom, cover) ? 'fill' : nearBridge(bridgeZoom, 1) ? 'fit' : undefined;

  return (
    <div className="mb-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Bridge</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Deselect bridge" onClick={clearSlotSelection}>
          <X />
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Spans the seam between two slides. Drag it across the seam on the canvas; each slide keeps
        its own half.
      </p>

      <UploadButton full onUrl={(url) => setBridgeImage(bridge.id, url)}>
        {bridge.image ? 'Replace photo' : 'Add photo'}
      </UploadButton>

      {bridge.image && (
        <>
          <div className="space-y-1.5">
            <Label className="text-xs font-normal text-muted-foreground">Fit</Label>
            <FitModeToggle
              value={bridgeFitValue}
              onChange={(mode) =>
                updateBridge(bridge.id, {
                  fitMode: 'fit',
                  zoom: mode === 'fill' && cover ? cover : 1,
                  panX: 0,
                  panY: 0,
                })
              }
              className="w-full [&>*]:flex-1"
            />
          </div>

          <SliderField
            label="Zoom"
            min={1}
            max={Math.max(5, Math.ceil(cover ?? 1))}
            step={0.01}
            defaultValue={1}
            value={bridge.zoom ?? 1}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => updateBridge(bridge.id, { zoom: clampZoom(v) })}
          />
          <SliderField
            label="Corners"
            min={0}
            max={50}
            step={1}
            defaultValue={0}
            value={bridge.cornerRadius ?? 0}
            format={(v) => (v === 0 ? 'Square' : `${v}%`)}
            onChange={(v) => updateBridge(bridge.id, { cornerRadius: v })}
          />
          <SliderField
            label="Padding"
            min={0}
            max={0.1}
            step={0.002}
            defaultValue={0}
            value={bridge.padding ?? 0}
            format={(v) => (v === 0 ? 'None' : `${(v * 100).toFixed(1)}%`)}
            onChange={(v) => updateBridge(bridge.id, { padding: v })}
          />
          <SliderField
            label="Border"
            min={0}
            max={0.08}
            step={0.002}
            defaultValue={0}
            value={bridge.borderWidth ?? 0}
            format={(v) => (v === 0 ? 'None' : `${(v * 100).toFixed(1)}%`)}
            onChange={(v) => updateBridge(bridge.id, { borderWidth: v })}
          />
          <div className="flex items-center gap-2">
            {/* Native colour input on purpose — it opens the OS picker. */}
            <input
              id="border-color"
              type="color"
              value={bridge.borderColor ?? '#ffffff'}
              onChange={(e) => updateBridge(bridge.id, { borderColor: e.target.value })}
              className="size-6 cursor-pointer rounded border bg-transparent p-0"
            />
            <Label htmlFor="border-color" className="text-xs font-normal text-muted-foreground">
              Border colour
            </Label>
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id="lock-aspect"
              checked={!!bridge.lockAspectRatio}
              onCheckedChange={(v) => updateBridge(bridge.id, { lockAspectRatio: v })}
            />
            <Label htmlFor="lock-aspect" className="text-xs font-normal text-muted-foreground">
              Lock aspect ratio
            </Label>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-normal text-muted-foreground">Presets</Label>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => updateBridge(bridge.id, { x: 0, y: 0, w: 2, h: 1, rotation: 0 })}
              >
                Full height
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="flex-1"
                onClick={() => updateBridge(bridge.id, { x: 1 - bridge.w / 2, y: (1 - bridge.h) / 2 })}
              >
                Centre
              </Button>
            </div>
          </div>

          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="flex-1" onClick={() => resetBridgeFrame(bridge.id)}>
              <RotateCcw />
              Reset box
            </Button>
            <Button variant="ghost" size="sm" className="flex-1" onClick={() => resetBridgeCrop(bridge.id)}>
              <RotateCcw />
              Reset zoom/pan
            </Button>
          </div>
        </>
      )}

      <Confirm
        title="Remove this bridge?"
        description="The photo spanning these two slides is deleted. The slides themselves and their own photos are untouched."
        confirmLabel="Remove bridge"
        onConfirm={() => deleteBridge(bridge.id)}
      >
        <Button variant="ghost" size="sm" className="w-full text-destructive hover:text-destructive">
          <Trash2 />
          Remove bridge
        </Button>
      </Confirm>

      <Separator />
    </div>
  );
}

const ALIGNMENTS = [
  { value: 'left', label: 'Left', Icon: AlignLeft },
  { value: 'center', label: 'Centre', Icon: AlignCenter },
  { value: 'right', label: 'Right', Icon: AlignRight },
];

// Properties for a text box. Every write goes through one generic
// updateTextSlot patch, the same shape BridgePanel uses — eight controls would
// otherwise mean eight near-identical store actions.
function TextPanel({ slide, slot }) {
  const updateTextSlot = useStore((s) => s.updateTextSlot);
  const deleteSlot = useStore((s) => s.deleteSlot);
  const enterCropMode = useStore((s) => s.enterCropMode);
  const clearSlotSelection = useStore((s) => s.clearSlotSelection);
  const moveSlotZ = useStore((s) => s.moveSlotZ);
  const exportWidth = useStore((s) => s.exportWidth);

  const s = textStyle(slot);
  const set = (patch) => updateTextSlot(slide.id, slot.id, patch);

  return (
    <div className="mb-4 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Text</h2>
        <Button variant="ghost" size="icon-sm" aria-label="Deselect text" onClick={clearSlotSelection}>
          <X />
        </Button>
      </div>

      <Button variant="outline" size="sm" className="w-full" onClick={() => enterCropMode(slide.id, slot.id)}>
        <Type />
        Edit text
      </Button>

      <div className="space-y-1.5">
        <Label className="text-xs font-normal text-muted-foreground">Font</Label>
        <Select value={s.fontFamily} onValueChange={(v) => set({ fontFamily: v })}>
          <SelectTrigger size="sm" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FONTS.map((f) => (
              <SelectItem key={f.id} value={f.id} style={{ fontFamily: f.stack }}>
                {f.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Size is stored as a fraction of slide width, so the readout shows what
          it actually becomes in the exported file at the chosen resolution. */}
      <SliderField
        label="Size"
        min={0.015}
        max={0.2}
        step={0.005}
        defaultValue={DEFAULT_TEXT_STYLE.fontSize}
        value={s.fontSize}
        format={(v) => `${Math.round(v * exportWidth)}px`}
        onChange={(v) => set({ fontSize: v })}
      />

      <SliderField
        label="Line spacing"
        min={0.8}
        max={2.5}
        step={0.05}
        defaultValue={DEFAULT_TEXT_STYLE.lineHeight}
        value={s.lineHeight}
        format={(v) => `${v.toFixed(2)}×`}
        onChange={(v) => set({ lineHeight: v })}
      />

      <div className="space-y-1.5">
        <Label className="text-xs font-normal text-muted-foreground">Alignment</Label>
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={s.align}
          onValueChange={(v) => v && set({ align: v })}
          className="w-full [&>*]:flex-1"
        >
          {ALIGNMENTS.map(({ value, label, Icon }) => (
            <ToggleGroupItem key={value} value={value} aria-label={label}>
              <Icon />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-normal text-muted-foreground">Style</Label>
        <ToggleGroup
          type="multiple"
          size="sm"
          variant="outline"
          value={[...(s.fontWeight >= 700 ? ['bold'] : []), ...(s.italic ? ['italic'] : [])]}
          onValueChange={(v) => set({ fontWeight: v.includes('bold') ? 700 : 400, italic: v.includes('italic') })}
          className="w-full [&>*]:flex-1"
        >
          <ToggleGroupItem value="bold" aria-label="Bold">
            <Bold />
          </ToggleGroupItem>
          <ToggleGroupItem value="italic" aria-label="Italic">
            <Italic />
          </ToggleGroupItem>
        </ToggleGroup>
      </div>

      <div className="flex items-center gap-2">
        {/* Native colour input on purpose — it opens the OS picker. */}
        <input
          id="text-color"
          type="color"
          value={s.color}
          onChange={(e) => set({ color: e.target.value })}
          className="size-6 cursor-pointer rounded border bg-transparent p-0"
        />
        <Label htmlFor="text-color" className="text-xs font-normal text-muted-foreground">
          Text colour
        </Label>
      </div>

      {/* Transparent is the ABSENCE of a background (stored as null), not a
          colour with zero alpha — the exporter simply skips the fill, so a
          transparent box costs nothing and never tints what is under it. */}
      <div className="flex items-center gap-2">
        <Switch
          id="text-bg-on"
          checked={s.background !== null}
          onCheckedChange={(on) => set({ background: on ? '#ffffff' : null })}
        />
        <Label htmlFor="text-bg-on" className="text-xs font-normal text-muted-foreground">
          Background
        </Label>
      </div>
      {s.background !== null && (
        <div className="flex items-center gap-2">
          <input
            id="text-bg"
            type="color"
            value={s.background}
            onChange={(e) => set({ background: e.target.value })}
            className="size-6 cursor-pointer rounded border bg-transparent p-0"
          />
          <Label htmlFor="text-bg" className="text-xs font-normal text-muted-foreground">
            Background colour
          </Label>
        </div>
      )}

      <div className="space-y-1.5">
        <Label className="text-xs font-normal text-muted-foreground">Stacking</Label>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={() => moveSlotZ(slide.id, slot.id, 'front')}>
            <BringToFront />
            Front
          </Button>
          <Button variant="outline" size="sm" className="flex-1" onClick={() => moveSlotZ(slide.id, slot.id, 'back')}>
            <SendToBack />
            Back
          </Button>
        </div>
      </div>

      <Confirm
        title="Delete this text box?"
        description="The box and its words are removed from this slide. Undo brings them back."
        confirmLabel="Delete text"
        onConfirm={() => deleteSlot(slide.id, slot.id)}
      >
        <Button variant="ghost" size="sm" className="w-full text-destructive hover:text-destructive">
          <Trash2 />
          Delete text box
        </Button>
      </Confirm>

      <Separator />
    </div>
  );
}

// Preset grid entries are pictures of the layout, not its name — fractional
// slot boxes drawn straight from the frame definition, at the project's own
// aspect ratio, so what you see is the arrangement you get. Image slots are
// solid placeholders, text slots a couple of rules.
// Three short rules standing in for words. Used for both kinds of preset
// caption: a `frame.text` slot and a `kind: 'text'` slot in `images`.
function TextRules({ style }) {
  return (
    <div className="absolute flex flex-col justify-center gap-[2px] px-[2px]" style={style}>
      <div className="h-[2px] w-full rounded-full bg-muted-foreground/60" />
      <div className="h-[2px] w-4/5 rounded-full bg-muted-foreground/60" />
      <div className="h-[2px] w-3/5 rounded-full bg-muted-foreground/60" />
    </div>
  );
}

function FrameThumb({ frame, ratio, bridgeBox }) {
  const pct = (b) => ({
    left: `${b.x * 100}%`,
    top: `${b.y * 100}%`,
    width: `${b.w * 100}%`,
    height: `${b.h * 100}%`,
  });

  // Applied to a bridge, a preset contributes one box across the whole spread,
  // so the thumbnail shows that — two slide-widths with the seam marked —
  // rather than the multi-photo arrangement the bridge will not get.
  if (bridgeBox) {
    return (
      <div
        className="relative w-full overflow-hidden rounded-sm bg-background ring-1 ring-border"
        style={{ aspectRatio: `${ratio.w * 2} / ${ratio.h}` }}
      >
        <div className="absolute inset-y-0 left-1/2 w-px bg-border" />
        <div
          className="absolute flex items-center justify-center bg-muted-foreground/35"
          style={{
            left: `${bridgeBox.x * 50}%`,
            top: `${bridgeBox.y * 100}%`,
            width: `${bridgeBox.w * 50}%`,
            height: `${bridgeBox.h * 100}%`,
          }}
        >
          <ImageIcon className="size-1/4 max-h-4 text-background/80" />
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-full overflow-hidden rounded-sm bg-background ring-1 ring-border"
      style={{ aspectRatio: `${ratio.w} / ${ratio.h}` }}
    >
      {frame.images.map((slot) => {
        // A photo-over-photo preset puts its caption in `images` so it joins the
        // one stacking order; draw it as text, not as a grey photo block.
        if (slot.kind === 'text') return <TextRules key={slot.id} style={pct(slot)} />;
        // The mat is what makes an overlapping card read as a card rather than
        // a darker patch, so the thumbnail has to show it — same helper both
        // renderers use, so the picture matches the slide.
        const inner = slotInnerRect((slot.w / slot.h) * (ratio.w / ratio.h), slot.mat);
        return (
          <div
            key={slot.id}
            className="absolute overflow-hidden"
            style={{ ...pct(slot), background: slot.mat ? slot.mat.color ?? '#ffffff' : undefined }}
          >
            <div
              className={cn(
                'absolute flex items-center justify-center bg-muted-foreground/35',
                // The two panorama presets are both full-bleed; only objectPosition
                // tells them apart, so the placeholder sits where the photo will.
                slot.objectPosition?.includes('left') && 'justify-start pl-1',
                slot.objectPosition?.includes('right') && 'justify-end pr-1',
              )}
              style={{
                left: `${inner.x * 100}%`,
                top: `${inner.y * 100}%`,
                width: `${inner.w * 100}%`,
                height: `${inner.h * 100}%`,
              }}
            >
              <ImageIcon className="size-1/3 max-h-4 text-background/80" />
            </div>
          </div>
        );
      })}
      {frame.text.map((slot) => (
        <TextRules key={slot.id} style={pct(slot)} />
      ))}
    </div>
  );
}

// A slide nobody has put anything into yet. Picking a layout for one of these
// is the normal "set this blank slide up" flow, so it applies in place — always
// inserting would leave a trail of untouched blank slides behind you.
const isBlank = (sl) =>
  !Object.values(sl.images ?? {}).some(Boolean) &&
  !Object.values(sl.texts ?? {}).some((t) => t?.trim()) &&
  !sl.extraSlots?.length;

export default function FramePicker({ slide }) {
  const setFrame = useStore((s) => s.setFrame);
  const addSlide = useStore((s) => s.addSlide);
  const updateBridge = useStore((s) => s.updateBridge);
  const selectedSlotId = useStore((s) => s.selectedSlotId);
  const selectedBridgeId = useStore((s) => s.selectedBridgeId);
  const bridges = useStore((s) => s.bridges);
  const customFrames = useStore((s) => s.customFrames);
  const selectedBridge = bridges.find((b) => b.id === selectedBridgeId);
  const aspectRatioId = useStore((s) => s.aspectRatio);
  const ratio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId) ?? ASPECT_RATIOS[0];
  // Which panel a selected slot gets depends on what kind of slot it is, and
  // slideImageSlots is the one list that knows — the same lookup the editor and
  // the exporter make.
  const selectedSlot =
    selectedSlotId && slide
      ? slideImageSlots(frameById(slide.frameId), slide).find((sl) => sl.id === selectedSlotId)
      : null;

  // Clicking a layout used to overwrite the slide you were on, photos and all.
  // Now it only does that when there is nothing to lose (a blank slide) or when
  // you ask for it with Shift; otherwise the layout arrives as a NEW slide
  // right after the current one.
  function chooseLayout(frame, replace) {
    if (replace || isBlank(slide)) setFrame(slide.id, frame.id);
    else addSlide(frame.id, slide.id);
  }

  return (
    <ScrollArea className="w-64 shrink-0 border-l">
      <div className="p-3">
        {selectedBridge ? (
          <BridgePanel bridge={selectedBridge} />
        ) : selectedSlot?.kind === 'text' ? (
          <TextPanel slide={slide} slot={selectedSlot} />
        ) : (
          selectedSlotId && slide && <ImagePanel slide={slide} slotId={selectedSlotId} />
        )}

        <h2 className="text-sm font-semibold mb-2">
          {selectedBridge ? 'Bridge layout' : 'Layout'}
        </h2>
        {selectedBridge && (
          <p className="mb-2 text-xs text-muted-foreground">
            Sizes and positions this bridge across the spread. A bridge holds one photo, so a
            preset contributes its largest box.
          </p>
        )}
        <div className="space-y-3">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => {
            // A bridge can only take a preset that has a photo slot, so the
            // text-only category drops out of the grid entirely rather than
            // sitting there as dead buttons.
            const frames = allFrames(customFrames).filter(
              (f) => f.category === key && (!selectedBridge || f.images.length),
            );
            // Custom Layout always shows: with nothing saved yet it is just the
            // heading and its two buttons, which is where the feature is found.
            const custom = key === CUSTOM_CATEGORY;
            if (!frames.length && !(custom && slide && !selectedBridge)) return null;
            return (
              <div key={key}>
                <div className="text-xs uppercase tracking-wide text-muted-foreground mb-1">{label}</div>
                {custom && slide && !selectedBridge && <CustomLayoutBar slide={slide} />}
                <div className={cn('grid gap-1.5', selectedBridge ? 'grid-cols-2' : 'grid-cols-3')}>
                  {frames.map((frame) => {
                    // A bridge's box is freely dragged afterwards, so no preset
                    // stays "current" for one — only a slide highlights.
                    const active = !selectedBridge && slide.frameId === frame.id;
                    const bridgeBox = selectedBridge ? bridgeBoxFromFrame(frame) : null;
                    return (
                    <div key={frame.id} className="group relative">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          aria-label={frame.name}
                          aria-pressed={active}
                          onClick={(e) =>
                            selectedBridge
                              ? updateBridge(selectedBridge.id, bridgeBox)
                              : chooseLayout(frame, e.shiftKey)
                          }
                          className={cn(
                            'w-full rounded-md p-1 text-center transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            active && 'bg-secondary ring-1 ring-primary',
                          )}
                        >
                          <FrameThumb frame={frame} ratio={ratio} bridgeBox={bridgeBox} />
                          <div className="mt-1 text-[10px] leading-tight text-muted-foreground">
                            {frame.name}
                          </div>
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>
                        {frame.name}
                        {!selectedBridge && slide && !isBlank(slide) && (
                          <span className="block text-muted-foreground">
                            Adds a new slide after this one · Shift-click to change this slide's
                            layout (clears its photos)
                          </span>
                        )}
                      </TooltipContent>
                    </Tooltip>
                    {custom && !selectedBridge && <CustomLayoutActions layout={frame} />}
                    </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ScrollArea>
  );
}
