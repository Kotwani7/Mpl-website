import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';

const CrestCanvas = lazy(() => import('./CrestCanvas'));
const motionQuery = '(prefers-reduced-motion: reduce)';

class CrestBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function RotatingMPLLogo() {
  const holder = useRef(null);
  const artwork = useRef(null);
  const supported = useRef(null);
  const load = (img) => {
    if (supported.current === null) {
      const context = document.createElement('canvas').getContext('webgl2');
      supported.current = Boolean(context);
      context?.getExtension('WEBGL_lose_context')?.loseContext();
    }
    if (supported.current) setImage(img);
  };
  const drag = useRef(null);
  const [image, setImage] = useState(null);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const [paused, setPaused] = useState(() => matchMedia(motionQuery).matches);
  const [dragging, setDragging] = useState(false);
  const rotation = useRef({ angle: 0 });

  useEffect(() => {
    const motion = matchMedia(motionQuery);
    const changeMotion = () => setPaused(motion.matches);
    let inView = true;
    const sync = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
    observer.observe(holder.current);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', changeMotion);
    sync();
    const img = artwork.current;
    if (img.complete && img.naturalWidth) load(img);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', changeMotion);
    };
  }, []);

  function start(event) {
    if (!ready || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, angle: rotation.current.angle };
    setDragging(true);
  }
  function move(event) {
    if (!drag.current || !event.isPrimary) return;
    const offset = (event.clientX - drag.current.x) / holder.current.clientWidth;
    rotation.current.angle = drag.current.angle + offset * Math.PI;
    rotation.current.invalidate?.();
  }
  function stop() { drag.current = null; setDragging(false); }
  function fallback() { setReady(false); setImage(null); }

  return <div className="season__seal" ref={holder}>
    <div className="crest-model" data-ready={ready} onPointerDown={start} onPointerMove={move}
      onLostPointerCapture={stop} onPointerUp={stop} onPointerCancel={stop}>
      <img ref={artwork} src="/assets/mpl-season-2-transparent.png" width="640" height="619"
        draggable="false" alt="Mahakal Premier League, Season 2" onLoad={(event) => load(event.currentTarget)} />
      {image && <CrestBoundary onFail={fallback}>
        <Suspense fallback={null}>
          <CrestCanvas image={image} rotation={rotation} running={visible && !paused && !dragging}
            onReady={setReady} onFail={fallback} />
        </Suspense>
      </CrestBoundary>}
    </div>
    {ready && <button type="button" className="crest-motion" aria-label={paused ? 'Resume crest rotation' : 'Pause crest rotation'}
      onClick={() => setPaused(!paused)}>{paused ? <Play size={13} fill="currentColor" /> : <Pause size={14} />}</button>}
  </div>;
}
