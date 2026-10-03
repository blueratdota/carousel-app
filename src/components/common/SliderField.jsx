import { cn } from 'cn';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';

// Every numeric control in this app is the same thing: a labelled slider that
// shows its live value and snaps back to its default on double-click. A bare
// <input type="range"> gave none of that — no readout, so you dragged blind,
// and no way back to the default short of eyeballing it.
export default function SliderField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  defaultValue = min,
  format = (v) => v,
  className,
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-xs font-normal text-muted-foreground">{label}</Label>
        <span className="text-xs tabular-nums text-muted-foreground">{format(value)}</span>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={([v]) => onChange(v)}
        onDoubleClick={() => onChange(defaultValue)}
        title="Double-click to reset"
      />
    </div>
  );
}
