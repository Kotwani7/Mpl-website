import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import photos from '../lib/match-photos.json';

function Photo({ photo, full = false }) {
  return <img src={full ? photo.src : photo.thumbnail || photo.src} alt={photo.alt}
    srcSet={photo.srcSet} sizes={full ? '100vw' : '(max-width: 720px) 90vw, (max-width: 1100px) 43vw, 424px'}
    width={photo.width} height={photo.height} loading={full ? 'eager' : 'lazy'} decoding="async" />;
}

function Lightbox({ start, close }) {
  const dialog = useRef(null);
  const touch = useRef(null);
  const [index, setIndex] = useState(start);
  const step = (by) => setIndex((current) => (current + by + photos.length) % photos.length);
  const photo = photos[index];
  useEffect(() => {
    const viewer = dialog.current;
    viewer.showModal();
    return () => viewer.close();
  }, []);
  return <dialog className="photo-viewer" aria-label="Match photography" ref={dialog}
    onCancel={close} onClick={(event) => { if (event.target === dialog.current) close(); }}
    onKeyDown={(event) => {
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    }}
    onTouchStart={(event) => { touch.current = event.changedTouches[0]?.clientX ?? null; }}
    onTouchCancel={() => { touch.current = null; }}
    onTouchEnd={(event) => {
      if (touch.current === null || !event.changedTouches.length) return;
      const delta = event.changedTouches[0].clientX - touch.current;
      touch.current = null;
      if (Math.abs(delta) > 45) step(delta > 0 ? -1 : 1);
    }}>
    <button className="action photo-viewer__close" aria-label="Close photograph" onClick={close}><X /></button>
    <figure>
      <Photo photo={photo} full />
      <figcaption aria-live="polite">{index + 1} / {photos.length} {photo.caption}</figcaption>
    </figure>
    {photos.length > 1 && <div className="photo-viewer__controls">
      <button className="action" aria-label="Previous photograph" onClick={() => step(-1)}><ChevronLeft /></button>
      <button className="action" aria-label="Next photograph" onClick={() => step(1)}><ChevronRight /></button>
    </div>}
  </dialog>;
}

export default function MatchGallery() {
  const [index, setIndex] = useState(null);
  return <section className="match-gallery" aria-labelledby="gallery-heading">
    <header className="pavilion-heading"><h2 id="gallery-heading">Match gallery</h2></header>
    {photos.length ? <div className="match-gallery__grid">
      {photos.map((photo, i) => <button key={photo.src} onClick={() => setIndex(i)}>
        <Photo photo={photo} />{photo.caption && <span>{photo.caption}</span>}
      </button>)}
    </div> : <p>Official match photos will appear here after the league publishes them.</p>}
    {index !== null && <Lightbox start={index} close={() => setIndex(null)} />}
  </section>;
}
