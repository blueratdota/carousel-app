import { useState } from 'react';
import { ImagePlus, Loader2 } from 'lucide-react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import { ACCEPTED_IMAGE_TYPES, readImageFile } from '@/lib/imageUpload.js';

// One upload control for every "pick a photo" spot. Wraps the shared
// readImageFile() so HEIC conversion, its progress state, and its failure
// message are handled identically everywhere — the failure used to be a
// window.alert() that blocked the page and vanished before you could act on it.
export default function UploadButton({ onUrl, children, className, variant = 'outline', size = 'sm', full = false }) {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(null);

  async function onChange(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      const { url } = await readImageFile(file);
      onUrl(url);
    } catch (err) {
      setError(err.message);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className={cn(full && 'w-full', 'space-y-1')}>
      <Button
        asChild
        variant={variant}
        size={size}
        aria-disabled={processing}
        className={cn(full && 'w-full', processing && 'pointer-events-none opacity-60', className)}
      >
        <label className="cursor-pointer">
          {processing ? <Loader2 className="animate-spin" /> : <ImagePlus />}
          {processing ? 'Converting HEIC…' : children}
          <input
            type="file"
            accept={ACCEPTED_IMAGE_TYPES}
            className="sr-only"
            onChange={onChange}
            disabled={processing}
          />
        </label>
      </Button>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
