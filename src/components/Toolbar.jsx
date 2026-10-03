import { Eye, Lock, Magnet, Minus, Plus, Redo2, Trash2, Type, Undo2 } from 'lucide-react';
import { ASPECT_RATIOS, CANVAS_ZOOM_STEP, MAX_CANVAS_ZOOM, MIN_CANVAS_ZOOM, useStore } from '../store.js';
import DownloadAllButton from './DownloadAllButton.jsx';
import TemplatesMenu from './TemplatesMenu.jsx';
import Confirm from './common/Confirm.jsx';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export default function Toolbar() {
  const aspectRatio = useStore((s) => s.aspectRatio);
  const setAspectRatio = useStore((s) => s.setAspectRatio);
  const snappingEnabled = useStore((s) => s.snappingEnabled);
  const toggleSnapping = useStore((s) => s.toggleSnapping);
  const lockAspect = useStore((s) => s.lockAspect);
  const toggleLockAspect = useStore((s) => s.toggleLockAspect);
  const canvasZoom = useStore((s) => s.canvasZoom);
  const zoomCanvasBy = useStore((s) => s.zoomCanvasBy);
  const setCanvasZoom = useStore((s) => s.setCanvasZoom);
  const openPreview = useStore((s) => s.openPreview);
  const resetProject = useStore((s) => s.resetProject);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const addTextSlot = useStore((s) => s.addTextSlot);
  // Matches App's own fallback, so the button works on a cold load before
  // anything has been clicked.
  const selectedSlideId = useStore((s) => s.selectedSlideId ?? s.slides[0]?.id);

  return (
    <div className="h-14 shrink-0 border-b flex items-center px-3 gap-3">
      <span className="text-sm font-semibold">Carousel Maker</span>

      <Separator orientation="vertical" className="h-6" />

      <div className="flex items-center">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Undo" disabled={!canUndo} onClick={undo}>
              <Undo2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Undo ⌘Z — brings back photos a layout change removed</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Redo" disabled={!canRedo} onClick={redo}>
              <Redo2 />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Redo ⇧⌘Z</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Add text box"
              disabled={!selectedSlideId}
              onClick={() => addTextSlot(selectedSlideId)}
            >
              <Type />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add a text box (T) — drag, restack and style it like a photo</TooltipContent>
        </Tooltip>
      </div>

      <Separator orientation="vertical" className="h-6" />

      {/* A toggle group instead of four independent buttons: only one ratio can
          ever be active, and the group makes that a single roving-focus control
          you can arrow through rather than four separate tab stops. */}
      <ToggleGroup
        type="single"
        size="sm"
        variant="outline"
        value={aspectRatio}
        onValueChange={(v) => v && setAspectRatio(v)}
        aria-label="Project aspect ratio"
      >
        {ASPECT_RATIOS.map((r) => (
          <ToggleGroupItem key={r.id} value={r.id} aria-label={r.label}>
            {r.id}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center gap-2">
            <Magnet className="size-4 text-muted-foreground" />
            <Switch id="snapping" checked={snappingEnabled} onCheckedChange={toggleSnapping} />
            <Label htmlFor="snapping" className="text-xs text-muted-foreground">
              Snap
            </Label>
          </div>
        </TooltipTrigger>
        <TooltipContent>Hold Alt/Option while dragging to disable temporarily</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex items-center gap-2">
            <Lock className="size-4 text-muted-foreground" />
            <Switch id="lock-aspect" checked={lockAspect} onCheckedChange={toggleLockAspect} />
            <Label htmlFor="lock-aspect" className="text-xs text-muted-foreground">
              Lock ratio
            </Label>
          </div>
        </TooltipTrigger>
        <TooltipContent>
          Resize handles keep a layer or bridge's shape — hold Shift while dragging for the same
          thing one drag at a time
        </TooltipContent>
      </Tooltip>

      {/* View zoom. The readout doubles as "back to 100%", which is the only
          other thing anyone ever wants from a zoom control. */}
      <div className="flex items-center">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Zoom out"
              disabled={canvasZoom <= MIN_CANVAS_ZOOM}
              onClick={() => zoomCanvasBy(1 / CANVAS_ZOOM_STEP)}
            >
              <Minus />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Zoom out ⌘−</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="w-14 px-0 text-xs tabular-nums"
              onClick={() => setCanvasZoom(1)}
            >
              {Math.round(canvasZoom * 100)}%
            </Button>
          </TooltipTrigger>
          <TooltipContent>Reset to 100% ⌘0</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Zoom in"
              disabled={canvasZoom >= MAX_CANVAS_ZOOM}
              onClick={() => zoomCanvasBy(CANVAS_ZOOM_STEP)}
            >
              <Plus />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Zoom in ⌘+</TooltipContent>
        </Tooltip>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={openPreview} title="Preview (⌘P)">
          <Eye />
          Preview
        </Button>
        <DownloadAllButton />
        <TemplatesMenu />
        <Confirm
          title="Clear the whole project?"
          description="This deletes every slide, photo, and bridge. It cannot be undone — save the layout as a template first if you want to keep it."
          confirmLabel="Clear everything"
          onConfirm={resetProject}
        >
          <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive">
            <Trash2 />
            Clear
          </Button>
        </Confirm>
      </div>
    </div>
  );
}
