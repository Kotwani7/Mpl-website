import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Handshake, Pause, Play } from 'lucide-react';
import SponsorArtwork from './SponsorArtwork';
import { isDemoSponsor, sortSponsors } from '../lib/sponsors';

const SLIDE_DURATION = 4000;

export default function SponsorCarousel({ sponsors = [], compact = false }) {
  const orderedSponsors = useMemo(() => sortSponsors(sponsors.filter((sponsor) => sponsor.active !== false)), [sponsors]);
  const [active, setActive] = useState(0);
  const [cycleKey, setCycleKey] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [motionOverride, setMotionOverride] = useState(false);
  const remainingRef = useRef(SLIDE_DURATION);
  const startedAtRef = useRef(null);
  const touchStartRef = useRef(null);
  const count = orderedSponsors.length;
  const sponsor = orderedSponsors[active] || null;
  const onlyDemo = count > 0 && orderedSponsors.every(isDemoSponsor);
  const isPaused = userPaused || hovered || focused || interacting || (reducedMotion && !motionOverride);
  const playButtonShowsPlay = userPaused || (reducedMotion && !motionOverride);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    if (active >= count) setActive(0);
  }, [active, count]);

  useEffect(() => {
    if (count < 2 || isPaused) return undefined;
    startedAtRef.current = performance.now();
    const timer = window.setTimeout(() => {
      remainingRef.current = SLIDE_DURATION;
      startedAtRef.current = null;
      setActive((current) => (current + 1) % count);
      setCycleKey((value) => value + 1);
    }, Math.max(0, remainingRef.current));
    return () => {
      window.clearTimeout(timer);
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(0, remainingRef.current - (performance.now() - startedAtRef.current));
        startedAtRef.current = null;
      }
    };
  }, [active, count, cycleKey, isPaused]);

  const goTo = (index) => {
    if (count < 2) return;
    remainingRef.current = SLIDE_DURATION;
    startedAtRef.current = null;
    setActive((index + count) % count);
    setCycleKey((value) => value + 1);
  };
  const handleKeyDown = (event) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); goTo(active - 1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); goTo(active + 1); }
  };
  const handleTouchStart = (event) => {
    touchStartRef.current = event.changedTouches[0]?.clientX ?? null;
    setInteracting(true);
  };
  const handleTouchEnd = (event) => {
    const start = touchStartRef.current;
    const end = event.changedTouches[0]?.clientX;
    if (start !== null && end !== undefined && Math.abs(end - start) > 42) goTo(active + (end < start ? 1 : -1));
    touchStartRef.current = null;
    setInteracting(false);
  };

  const sectionClass = 'sponsor-strip sponsor-strip--gallery' + (compact ? ' sponsor-strip--compact' : '');
  const label = onlyDemo ? 'SPONSOR PREVIEW' : 'OFFICIAL SPONSORS';
  if (!sponsor) return <section className={sectionClass + ' sponsor-strip--empty'} aria-label="MPL sponsors">
    <div className="sponsor-strip__label"><Handshake size={16} aria-hidden="true" /> SPONSORS</div>
    <div className="sponsor-empty-state"><strong>SPONSOR DETAILS PENDING</strong><span>Approved sponsor names and artwork will appear here.</span></div>
    {compact && <a className="sponsor-view-all" href="/sponsors">VIEW ALL SPONSORS <ChevronRight size={15} aria-hidden="true" /></a>}
  </section>;

  return <section className={sectionClass} aria-label="MPL sponsors"
    onMouseEnter={() => setHovered(true)}
    onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)}
    onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onPointerDown={() => setInteracting(true)}
    onPointerUp={() => setInteracting(false)}
    onPointerCancel={() => setInteracting(false)}
    onTouchStart={handleTouchStart}
    onTouchEnd={handleTouchEnd}
    onTouchCancel={() => { touchStartRef.current = null; setInteracting(false); }}
    onKeyDown={handleKeyDown}>
    <div className="sponsor-strip__label"><Handshake size={16} aria-hidden="true" /> {label}</div>
    {onlyDemo && <p className="sponsor-preview-note">Temporary artwork · replace with approved sponsor details</p>}
    <div className="sponsor-carousel" aria-live={isPaused ? 'polite' : 'off'}>
      <button type="button" className="sponsor-control" onClick={() => goTo(active - 1)} aria-label="Previous sponsor" disabled={count < 2}><ChevronLeft size={21} aria-hidden="true" /></button>
      <article className={'sponsor-slide sponsor-slide--' + (sponsor.slideKind === 'banner' ? 'banner' : 'logo')} key={sponsor.id + '-' + cycleKey}>
        <SponsorArtwork sponsor={sponsor} className="sponsor-slide__image" />
        <div className="sponsor-slide__copy">
          {!isDemoSponsor(sponsor) && sponsor.tier && <span className="sponsor-tier">{sponsor.tier}</span>}
          <strong>{sponsor.name}</strong>
          {!isDemoSponsor(sponsor) && sponsor.tag && <span>{sponsor.tag}</span>}
          {sponsor.linkUrl && <a className="sponsor-website" href={sponsor.linkUrl} target="_blank" rel="noreferrer">VISIT WEBSITE <ChevronRight size={14} aria-hidden="true" /></a>}
        </div>
      </article>
      <button type="button" className="sponsor-control" onClick={() => goTo(active + 1)} aria-label="Next sponsor" disabled={count < 2}><ChevronRight size={21} aria-hidden="true" /></button>
    </div>
    <div className="sponsor-carousel__footer">
      <div className="sponsor-dots" aria-label={'Sponsor ' + (active + 1) + ' of ' + count}>
        {orderedSponsors.map((item, index) => <button key={item.id} type="button" className={active === index ? 'is-active' : ''} onClick={() => goTo(index)} aria-label={'Show ' + item.name} aria-pressed={active === index} />)}
      </div>
      {count > 1 && <button className="sponsor-motion-control" type="button" aria-pressed={playButtonShowsPlay} onClick={() => {
        if (reducedMotion && !motionOverride) { setMotionOverride(true); setUserPaused(false); }
        else setUserPaused((value) => !value);
      }} aria-label={playButtonShowsPlay ? 'Play sponsor slideshow' : 'Pause sponsor slideshow'}>
        {playButtonShowsPlay ? <Play size={15} fill="currentColor" aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
        <span>{playButtonShowsPlay ? 'PLAY' : 'PAUSE'}</span>
      </button>}
    </div>
    {count > 1 && <div className={'sponsor-progress' + (isPaused ? ' is-paused' : '')} aria-hidden="true"><span key={active + '-' + cycleKey} /></div>}
    {compact && <a className="sponsor-view-all" href="/sponsors">VIEW ALL SPONSORS <ChevronRight size={15} aria-hidden="true" /></a>}
  </section>;
}
