import { Download, Loader2 } from 'lucide-react';
import { ASPECT_RATIOS, useStore } from '../store.js';
import { EXPORT_WIDTHS } from '../lib/renderCarousel.js';
import useDownloadSlides from '../lib/useDownloadSlides.js';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

export default function DownloadAllButton() {
  const projectName = useStore((s) => s.projectName);
  const setProjectName = useStore((s) => s.setProjectName);
  const exportFormat = useStore((s) => s.exportFormat);
  const setExportFormat = useStore((s) => s.setExportFormat);
  const exportWidth = useStore((s) => s.exportWidth);
  const setExportWidth = useStore((s) => s.setExportWidth);
  const aspectRatioId = useStore((s) => s.aspectRatio);
  const ratio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId) ?? ASPECT_RATIOS[0];
  // Height is never chosen, only derived — the project's aspect ratio owns it.
  const heightFor = (w) => Math.round(w * (ratio.h / ratio.w));

  const { download, status, busy } = useDownloadSlides();

  // No argument = every slide. A single slide is downloaded from its row in
  // the slide list instead, which is where you are already looking at it.
  const onDownload = () => download();

  return (
    <div className="flex items-center gap-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <div>
            <Label htmlFor="project-name" className="sr-only">
              Project name
            </Label>
            <Input
              id="project-name"
              placeholder="Project name"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              className="h-8 w-32 text-xs"
            />
          </div>
        </TooltipTrigger>
        <TooltipContent>Used to name the downloaded file</TooltipContent>
      </Tooltip>

      <Select value={String(exportWidth)} onValueChange={(v) => setExportWidth(Number(v))}>
        <SelectTrigger size="sm" className="w-32 text-xs" aria-label="Export resolution">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {EXPORT_WIDTHS.map(({ width, label }) => (
            <SelectItem key={width} value={String(width)}>
              {width} × {heightFor(width)} <span className="text-muted-foreground">· {label}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* The old <select> said only "PNG" / "JPG". The tradeoff between them is
          the entire reason to touch this control, so it says it out loud. */}
      <Select value={exportFormat} onValueChange={setExportFormat}>
        <SelectTrigger size="sm" className="w-28 text-xs" aria-label="Export format">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="png">
            PNG <span className="text-muted-foreground">· lossless</span>
          </SelectItem>
          <SelectItem value="jpeg">
            JPG <span className="text-muted-foreground">· smaller</span>
          </SelectItem>
        </SelectContent>
      </Select>

      <Button size="sm" onClick={onDownload} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" /> : <Download />}
        {busy ? 'Exporting…' : 'Download all'}
      </Button>

      {status && (
        <span
          role="status"
          className={`text-xs ${status.error ? 'text-destructive' : 'text-muted-foreground'}`}
        >
          {status.text}
          {status.error && (
            <Button variant="link" size="sm" className="h-auto px-1 py-0" onClick={onDownload}>
              Retry
            </Button>
          )}
        </span>
      )}
    </div>
  );
}
