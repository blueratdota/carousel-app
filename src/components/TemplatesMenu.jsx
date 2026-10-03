import { useState } from 'react';
import { LayoutTemplate, Save, Trash2 } from 'lucide-react';
import { useStore } from '../store.js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

// Templates hold only the frame/layout setup (no photos) — save the current
// project's structure under a name, or load one back in later.
export default function TemplatesMenu() {
  const saveAsTemplate = useStore((s) => s.saveAsTemplate);
  const loadTemplateAction = useStore((s) => s.loadTemplate);
  const deleteTemplateAction = useStore((s) => s.deleteTemplate);

  const [templates, setTemplates] = useState(() => useStore.getState().listTemplates());
  const [saveOpen, setSaveOpen] = useState(false);
  const [name, setName] = useState('');
  // One AlertDialog serves both confirmable actions; `pending` says which.
  const [pending, setPending] = useState(null); // null | { action: 'load' | 'delete', template }

  const refresh = () => setTemplates(useStore.getState().listTemplates());

  function onSave(e) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    saveAsTemplate(trimmed);
    refresh();
    setSaveOpen(false);
    setName('');
  }

  function onConfirmPending() {
    if (pending.action === 'load') loadTemplateAction(pending.template.id);
    else deleteTemplateAction(pending.template.id);
    refresh();
    setPending(null);
  }

  return (
    <>
      <DropdownMenu onOpenChange={(open) => open && refresh()}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            <LayoutTemplate />
            Templates
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuItem onSelect={() => setSaveOpen(true)}>
            <Save />
            Save current layout…
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-muted-foreground">Saved templates</DropdownMenuLabel>
          {templates.length === 0 ? (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              None yet. Saving one keeps the layouts and bridge geometry without the photos.
            </p>
          ) : (
            templates.map((t) => (
              <DropdownMenuItem
                key={t.id}
                onSelect={() => setPending({ action: 'load', template: t })}
                className="justify-between gap-2"
              >
                <span className="truncate">{t.name}</span>
                <Button
                  asChild
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete template ${t.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    setPending({ action: 'delete', template: t });
                  }}
                >
                  <span className="text-muted-foreground hover:text-destructive">
                    <Trash2 />
                  </span>
                </Button>
              </DropdownMenuItem>
            ))
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Replaces window.prompt(): the name can be typed, corrected, and
          cancelled, and Enter submits — prompt() gave no validation and no
          hint about what a template actually stores. */}
      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={onSave}>
            <DialogHeader>
              <DialogTitle>Save layout as template</DialogTitle>
              <DialogDescription>
                Saves the layouts, layer sizes, captions and bridge geometry — never the photos
                themselves.
              </DialogDescription>
            </DialogHeader>
            <div className="my-4 space-y-2">
              <Label htmlFor="template-name">Template name</Label>
              <Input
                id="template-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. 3-up product grid"
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSaveOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim()}>
                Save template
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!pending} onOpenChange={(open) => !open && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.action === 'load' ? `Load "${pending.template.name}"?` : `Delete "${pending?.template.name}"?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending?.action === 'load'
                ? 'This replaces the current slides and bridges. Your photos are not stored in templates, so any photos in the current project are discarded along with their slides.'
                : 'The template is removed permanently. Your current project is not affected.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={onConfirmPending}
              className={
                pending?.action === 'delete'
                  ? 'bg-destructive text-destructive-foreground hover:bg-destructive/90'
                  : undefined
              }
            >
              {pending?.action === 'load' ? 'Load template' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
