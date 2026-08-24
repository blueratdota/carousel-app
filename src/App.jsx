import { ASPECT_RATIOS, useStore } from './store.js';
import Toolbar from './components/Toolbar.jsx';
import SlideList from './components/SlideList.jsx';
import Canvas from './components/Canvas.jsx';
import FramePicker from './components/FramePicker.jsx';
import BridgeEditor from './components/BridgeEditor.jsx';
import CarouselPreview from './components/CarouselPreview.jsx';

export default function App() {
  const slides = useStore((s) => s.slides);
  const selectedSlideId = useStore((s) => s.selectedSlideId);
  const aspectRatioId = useStore((s) => s.aspectRatio);
  const aspectRatio = ASPECT_RATIOS.find((r) => r.id === aspectRatioId);
  const selectSlide = useStore((s) => s.selectSlide);
  const slide = slides.find((s) => s.id === selectedSlideId) ?? slides[0];

  return (
    <div className="h-screen flex flex-col">
      <Toolbar />
      <div className="flex-1 flex min-h-0">
        <SlideList />
        <Canvas
          slides={slides}
          selectedSlideId={slide?.id}
          aspectRatio={aspectRatio}
          onSelect={selectSlide}
        />
        <FramePicker slide={slide} />
      </div>
      <BridgeEditor />
      <CarouselPreview />
    </div>
  );
}
