import { useState } from 'react';
import { Check, Copy, Download, Plus, Share2, Trash2 } from 'lucide-react';
import { useStore } from '../store.js';
import { encodeLayout } from '../frames/customLayouts.js';
import Confirm from './common/Confirm.jsx';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

// navigator.clipboard is unavailable outside a secure context, so every code is
// also shown in a selectable field — copying is the convenience, not the only
// way out.
function CopyField({ value }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex gap-2">
      <Input readOnly value={value} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
      <Button
        variant="outline"
        size="icon"
        aria-label="Copy code"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            /* no clipboard permission — the field above is still selectable */
          }
        }}
      >
        {copied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

// "Save as new layout" and "Add from code", the two ways a Custom Layout gets
// into the picker. Sits under the Custom Layout heading and shows even when
// nothing is saved yet, so the feature is findable from an empty list.
export function CustomLayoutBar({ slide }) {
  const saveCustomLayout = useStore((s) => s.saveCustomLayout);
  const importCustomLayout = useStore((s) => s.importCustomLayout);

  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);

  const save = () => {
    saveCustomLayout(slide.id, name);
    setSaveOpen(false);
    setName('');
  };

  const load = () => {
    try {
      importCustomLayout(code);
      setImportOpen(false);
      setCode('');
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <>
      <div className="mb-1.5 flex gap-1.5">
        <Button variant="outline" size="sm" className="flex-1" onClick={() => setSaveOpen(true)}>
          <Plus />
          Save as new layout
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="icon-sm" aria-label="Add a layout from a code" onClick={() => setImportOpen(true)}>
              <Download />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Add a layout from a code</TooltipContent>
        </Tooltip>
      </div>

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save as new layout</DialogTitle>
            <DialogDescription>
              Saves this slide's arrangement — every layer's size and position, pasted ones
              included — as a reusable layout. The photos themselves are not saved.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="layout-name">Name</Label>
            <Input
              id="layout-name"
              autoFocus
              value={name}
              placeholder="My layout"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && save()}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save}>Save layout</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add a layout from a code</DialogTitle>
            <DialogDescription>
              Paste a layout code someone shared with you. The code contains the whole layout, so
              nothing is downloaded and it keeps working offline.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="layout-code">Layout code</Label>
            <Input
              id="layout-code"
              autoFocus
              value={code}
              placeholder="CL1-…"
              className="font-mono text-xs"
              onChange={(e) => {
                setCode(e.target.value);
                setError(null);
              }}
              onKeyDown={(e) => e.key === 'Enter' && load()}
            />
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)}>
              Cancel
            </Button>
            <Button onClick={load}>Add layout</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// Share and delete for one saved layout. Rendered as a SIBLING of the layout's
// picker button, never inside it — a button cannot contain a button.
export function CustomLayoutActions({ layout }) {
  const deleteCustomLayout = useStore((s) => s.deleteCustomLayout);
  const [shareOpen, setShareOpen] = useState(false);

  return (
    <>
      <div className="absolute right-0.5 top-0.5 flex gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        <Button
          variant="secondary"
          size="icon-sm"
          aria-label={`Share "${layout.name}"`}
          className="size-5 shadow-sm"
          onClick={() => setShareOpen(true)}
        >
          <Share2 className="size-3" />
        </Button>
        <Confirm
          title={`Delete "${layout.name}"?`}
          description="The layout is removed from this browser. Slides already using it fall back to Full bleed. Anyone you shared the code with keeps their own copy."
          confirmLabel="Delete layout"
          onConfirm={() => deleteCustomLayout(layout.id)}
        >
          <Button
            variant="secondary"
            size="icon-sm"
            aria-label={`Delete "${layout.name}"`}
            className="size-5 shadow-sm hover:text-destructive"
          >
            <Trash2 className="size-3" />
          </Button>
        </Confirm>
      </div>

      <Dialog open={shareOpen} onOpenChange={setShareOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share "{layout.name}"</DialogTitle>
            <DialogDescription>
              This code is the layout. Send it to someone and they can paste it into "Add a layout
              from a code" to get their own copy — there is no account or server involved.
            </DialogDescription>
          </DialogHeader>
          <CopyField value={encodeLayout(layout)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
