import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, ChevronLeft, ChevronRight, Handshake, Pause, Play } from 'lucide-react';
import RotatingMPLLogo from './RotatingMPLLogo';
import SponsorArtwork from './SponsorArtwork';
import { officialSponsors } from '../lib/sponsors';

const GALLERY_DURATION = 2000;
const COMPACT_DURATION = 4000;

function SponsorSlide({ sponsor, compact, visible }) {
  return <article className={'sponsor-slide sponsor-slide--' + (sponsor.slideKind === 'banner' ? 'banner' : 'logo')}
    aria-hidden={!visible} inert={visible ? undefined : ''}>
    <SponsorArtwork sponsor={sponsor} className="sponsor-slide__image" />
    <div className="sponsor-slide__copy">
      <strong>{sponsor.name}</strong>
      {sponsor.tier && <span className="sponsor-tier">{sponsor.tier}</span>}
      {!compact && sponsor.tag && <span>{sponsor.tag}</span>}
      {sponsor.linkUrl && <a className="sponsor-website" href={sponsor.linkUrl} target="_blank" rel="noreferrer">Visit website <ArrowUpRight size={16} aria-hidden="true" /></a>}
    </div>
  </article>;
}

export default function SponsorCarousel({ sponsors = [], loading, compact = false, onNavigate }) {
  const orderedSponsors = useMemo(() => officialSponsors(sponsors), [sponsors]);
  const [active, setActive] = useState(0);
  const [cycleKey, setCycleKey] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [motionOverride, setMotionOverride] = useState(false);
  const [showCrest, setShowCrest] = useState(() => !compact && !reducedMotion);
  const [inView, setInView] = useState(true);
  const [hidden, setHidden] = useState(document.hidden);
  const gallery = useRef(null);
  const duration = compact ? COMPACT_DURATION : GALLERY_DURATION;
  const remainingRef = useRef(duration);
  const startedAtRef = useRef(null);
  const touchStartRef = useRef(null);
  const count = orderedSponsors.length;
  const canPlay = compact ? count > 1 : count > 0;
  const sponsor = orderedSponsors[active] || null;
  const nextLabel = count > 1 ? 'Next sponsor' : (showCrest ? 'Show ' + sponsor?.name : 'Show MPL logo');

  useEffect(() => {
    const visibility = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, []);
  const isPaused = hidden || !inView || userPaused || hovered || focused || interacting || (reducedMotion && !motionOverride);
  const playButtonShowsPlay = userPaused || (reducedMotion && !motionOverride);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      setReducedMotion(query.matches);
      setMotionOverride(false);
      if (query.matches) setShowCrest(false);
    };
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    if (!gallery.current) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting));
    observer.observe(gallery.current);
    return () => observer.disconnect();
  }, [canPlay]);

  useEffect(() => {
    if (!count || active >= count) {
      setActive(0);
      setShowCrest(!compact && !reducedMotion);
      remainingRef.current = duration;
    }
  }, [active, count, compact, duration, reducedMotion]);

  // A half turn reveals the upright reverse of the two-sided crest. Hold it
  // face-on for the last 30% of its slot, even if WebGL finished loading late.
  const crestAngle = useCallback(() => {
    const elapsed = startedAtRef.current === null ? 0 : performance.now() - startedAtRef.current;
    const progress = Math.min(1, (duration - remainingRef.current + elapsed) / (duration * .7));
    return Math.PI * (1 - Math.cos(progress * Math.PI)) / 2;
  }, [duration]);

  useEffect(() => {
    if (!canPlay || isPaused) return undefined;
    startedAtRef.current = performance.now();
    const timer = window.setTimeout(() => {
      remainingRef.current = duration;
      startedAtRef.current = null;
      // During the crest, active identifies the sponsor coming up next.
      if (!showCrest) setActive((current) => (current + 1) % count);
      if (!compact) setShowCrest(!showCrest);
      setCycleKey((value) => value + 1);
    }, Math.max(0, remainingRef.current));
    return () => {
      window.clearTimeout(timer);
      if (startedAtRef.current !== null) {
        remainingRef.current = Math.max(0, remainingRef.current - (performance.now() - startedAtRef.current));
        startedAtRef.current = null;
      }
    };
  }, [canPlay, compact, count, cycleKey, duration, isPaused, showCrest]);

  const goTo = (index, crest = false) => {
    if (!canPlay) return;
    remainingRef.current = duration;
    startedAtRef.current = null;
    setShowCrest(crest);
    setActive((index + count) % count);
    setCycleKey((value) => value + 1);
  };
  const step = (direction) => {
    if (count === 1) goTo(0, !showCrest);
    else goTo(active + (showCrest && direction > 0 ? 0 : direction));
  };
  const handleKeyDown = (event) => {
    if (event.key === 'ArrowLeft') { event.preventDefault(); step(-1); }
    if (event.key === 'ArrowRight') { event.preventDefault(); step(1); }
  };
  const handleTouchStart = (event) => {
    touchStartRef.current = event.changedTouches[0]?.clientX ?? null;
    setInteracting(true);
  };
  const handleTouchEnd = (event) => {
    const start = touchStartRef.current;
    const end = event.changedTouches[0]?.clientX;
    if (start !== null && end !== undefined && Math.abs(end - start) > 42) step(end < start ? 1 : -1);
    touchStartRef.current = null;
    setInteracting(false);
  };

  const sectionClass = compact ? 'partner-spot' : 'sponsor-strip sponsor-strip--gallery';
  const heading = compact && <h2>
    <a className="partner-spot__link" href="/sponsors" onClick={(event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      onNavigate('/sponsors');
    }}>Our sponsors <ArrowUpRight size={21} aria-hidden="true" /></a>
  </h2>;
  if (!sponsor) return <section className={sectionClass + ' partners-empty'} aria-label="MPL sponsors">
    {heading}
    <p role="status">{loading ? 'Loading sponsors…' : 'Partners to be announced'}</p>
    {compact && <Handshake className="partner-spot__mark" strokeWidth={1.2} aria-hidden="true" />}
  </section>;

  return <section className={sectionClass} ref={gallery} aria-label="MPL sponsors"
    style={{ '--slide-duration': duration + 'ms' }}
    onPointerEnter={(event) => { if (event.pointerType === 'mouse' && !showCrest) setHovered(true); }}
    onPointerLeave={() => { setHovered(false); setInteracting(false); }}
    onFocusCapture={() => setFocused(true)}
    onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onPointerDown={() => setInteracting(true)}
    onPointerUp={() => setInteracting(false)}
    onPointerCancel={() => setInteracting(false)}
    onTouchStart={handleTouchStart}
    onTouchEnd={handleTouchEnd}
    onTouchCancel={() => { touchStartRef.current = null; setInteracting(false); }}
    onKeyDown={handleKeyDown}>
    {heading}
    <div className="sponsor-carousel" aria-live={isPaused ? 'polite' : 'off'}
      onPointerMove={(event) => { if (!compact && !showCrest && event.pointerType === 'mouse') setHovered(true); }}>
      {compact ? <SponsorSlide key={sponsor.id + '-' + cycleKey} sponsor={sponsor} compact visible /> : <>
        <div className="sponsor-crest" aria-hidden={!showCrest}>
          <RotatingMPLLogo angleAtTime={crestAngle} paused={!showCrest || isPaused} />
        </div>
        {orderedSponsors.map((item, index) => <SponsorSlide key={item.id} sponsor={item} visible={!showCrest && active === index} />)}
      </>}
    </div>
    {canPlay && <div className="sponsor-carousel__footer">
      {count > 1 && <>
        <button type="button" className="sponsor-control" onClick={() => step(-1)} aria-label="Previous sponsor"><ChevronLeft size={21} aria-hidden="true" /></button>
        <div className="sponsor-dots" aria-label={(showCrest ? 'Upcoming sponsor ' : 'Sponsor ') + (active + 1) + ' of ' + count}>
          {orderedSponsors.map((item, index) => <button key={item.id} type="button"
            className={active === index ? (showCrest ? 'is-upcoming' : 'is-active') : ''}
            onClick={() => goTo(index)} aria-label={'Show ' + item.name} aria-pressed={!showCrest && active === index} />)}
        </div>
      </>}
      <button type="button" className="sponsor-control" onClick={() => step(1)} aria-label={nextLabel}><ChevronRight size={21} aria-hidden="true" /></button>
      <button className="sponsor-motion-control" type="button" aria-pressed={playButtonShowsPlay} onClick={() => {
        setMotionOverride(playButtonShowsPlay);
        setUserPaused(!playButtonShowsPlay);
        if (playButtonShowsPlay) { setHovered(false); setFocused(false); }
      }} aria-label={playButtonShowsPlay ? 'Play sponsor slideshow' : 'Pause sponsor slideshow'}>
        {playButtonShowsPlay ? <Play size={15} fill="currentColor" aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
        <span>{playButtonShowsPlay ? 'PLAY' : 'PAUSE'}</span>
      </button>
    </div>}
    {!compact && <div className={'sponsor-progress' + (isPaused ? ' is-paused' : '')} aria-hidden="true"><span key={active + '-' + cycleKey} /></div>}
  </section>;
}
