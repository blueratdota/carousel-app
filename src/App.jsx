import { ASPECT_RATIOS, useStore } from './store.js';
import Toolbar from './components/Toolbar.jsx';
import SlideList from './components/SlideList.jsx';
import Canvas from './components/Canvas.jsx';
import FramePicker from './components/FramePicker.jsx';
import CarouselPreview from './components/CarouselPreview.jsx';
import { TooltipProvider } from '@/components/ui/tooltip';
import useShortcuts from './lib/useShortcuts.js';

export default function App() {
  const slides = useStore((s) => s.slides);
  const selectedSlideId = useStore((s) => s.selectedSlideId);
  const aspectRatioId = useStore((s) => s.aspectRatio);
  const aspectRatio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId);
  const selectSlide = useStore((s) => s.selectSlide);
  const slide = slides.find((s) => s.id === selectedSlideId) ?? slides[0];

  useShortcuts();

  return (
    <TooltipProvider delayDuration={300}>
      <div className="h-screen flex flex-col">
        <Toolbar />
        <div className="flex-1 flex min-h-0">
          <SlideList />
          {/* Layers live inside the selected slide's card in the slide list, so
              the canvas column is nothing but canvas. */}
          <Canvas
            slides={slides}
            selectedSlideId={slide?.id}
            aspectRatio={aspectRatio}
            onSelect={selectSlide}
          />
          <FramePicker slide={slide} />
        </div>
        <CarouselPreview />
      </div>
    </TooltipProvider>
  );
}
