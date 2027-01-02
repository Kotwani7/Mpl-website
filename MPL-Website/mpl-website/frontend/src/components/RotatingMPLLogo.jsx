import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';

const CrestCanvas = lazy(() => import('./CrestCanvas'));
const motionQuery = '(prefers-reduced-motion: reduce)';

// Account for display scaling, e.g. a 4K monitor at 150% reports 2560 CSS pixels.
function crestSource() {
  return innerWidth * devicePixelRatio >= 3840 ? '/assets/mpl-hero-4096.webp' : '/assets/mpl-hero-1024.webp';
}

class CrestBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export default function RotatingMPLLogo({ angleAtTime, paused = false }) {
  const holder = useRef(null);
  const artwork = useRef(null);
  const drag = useRef(null);
  const [source, setSource] = useState(crestSource);
  const [image, setImage] = useState(null);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const [reduced, setReduced] = useState(() => matchMedia(motionQuery).matches);
  const [dragging, setDragging] = useState(false);
  const rotation = useRef({ angle: 0 });

  useEffect(() => {
    const motion = matchMedia(motionQuery);
    const changeMotion = () => setReduced(motion.matches);
    const resize = () => setSource(crestSource());
    let inView = true;
    const sync = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
    observer.observe(holder.current);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', changeMotion);
    sync();
    const img = artwork.current;
    if (img.complete && img.naturalWidth) setImage(img);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', changeMotion);
    };
  }, []);

  function start(event) {
    if (angleAtTime || !ready || !event.isPrimary || event.button !== 0) return;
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
  const fallback = useCallback(() => { setReady(false); setImage(null); }, []);

  return <div className="season__seal" ref={holder}>
    <div className="crest-model" data-ready={ready} data-visible={visible && !paused} onPointerDown={start} onPointerMove={move}
      onLostPointerCapture={stop} onPointerUp={stop} onPointerCancel={stop}>
      <img key={source} ref={artwork} src={source} fetchpriority="high" width="1024" height="990"
        draggable="false" alt="Mahakal Premier League, Season 2"
        onError={() => setSource('/assets/mpl-crest.webp')}
        onLoad={(event) => {
          if (image !== event.currentTarget) {
            setReady(false);
            setImage(event.currentTarget);
          }
        }} />
      {image && <CrestBoundary onFail={fallback}>
        <Suspense fallback={null}>
          <CrestCanvas key={image.src} image={image} rotation={rotation} angleAtTime={angleAtTime} running={visible && !paused && !reduced && !dragging}
            onReady={setReady} onFail={fallback} />
        </Suspense>
      </CrestBoundary>}
    </div>
  </div>;
}
