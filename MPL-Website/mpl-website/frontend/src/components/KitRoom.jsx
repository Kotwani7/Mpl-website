import { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, Download, Shirt } from 'lucide-react';
import { api } from '../lib/api';
import { getJerseyBoard } from '../lib/jersey-boards';
import { composePanels, prepareArtwork } from '../lib/jersey-artwork';
import SectionHeading from './SectionHeading';
import TeamCardMark from './TeamCardMark';

const JerseyViewer = lazy(() => import('./JerseyViewer'));
const choices = { board: 'MPL design board', front: 'Front panel', back: 'Back panel', left: 'Left sleeve', right: 'Right sleeve' };
const adjustments = [
  ['scale', 'Scale', 10, 300], ['offsetX', 'Horizontal', -100, 100], ['offsetY', 'Vertical', -100, 100],
  ['angle', 'Rotation', -180, 180], ['x', 'Crop left', 0, 99], ['y', 'Crop top', 0, 99],
  ['width', 'Crop width', 1, 100], ['height', 'Crop height', 1, 100]
];
const guides = {
  'panel-guide': 'Full board', uv: 'UV layout', front: 'Front', back: 'Back',
  'left-sleeve': 'Left sleeve', 'right-sleeve': 'Right sleeve', collar: 'Collar'
};

function ArtworkControls({ layers, part, setPart, onEdit, disabled }) {
  const layer = layers[part];
  if (!layer) return null;
  const { edit } = layer;
  return <fieldset className="kit-adjust" disabled={disabled}>
    <legend>Adjust artwork</legend>
    <label className="kit-select-label">Editing
      <select value={part} onChange={event => setPart(event.target.value)}>
        {Object.keys(layers).map(key => <option key={key} value={key}>{choices[key]}</option>)}
      </select>
    </label>
    <div className="kit-crop">
      <img src={layer.source.dataUrl} alt={'Source for ' + choices[part]} />
      <span style={{ left: edit.x + '%', top: edit.y + '%', width: Math.min(edit.width, 100 - edit.x) + '%', height: Math.min(edit.height, 100 - edit.y) + '%' }} />
    </div>
    {adjustments.map(([key, label, min, max]) => <label key={key} className="kit-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={key === 'angle' ? 1 : .1} value={edit[key]}
        onChange={event => onEdit({ ...edit, [key]: Number(event.target.value) })} />
      <span>{Math.round(edit[key] * 10) / 10}{key === 'angle' ? '°' : '%'}</span>
    </label>)}
    <button type="button" className="kit-clear" onClick={() => onEdit(layer.initial)}>Reset adjustments</button>
  </fieldset>;
}

export default function KitRoom({ teams, jerseys = [], onJerseySaved, onNavigate, registrationOpen }) {
  const [selectedId, setSelectedId] = useState(() => new URLSearchParams(window.location.search).get('team') || 's1-dbxi');
  const [viewerRequested, setViewerRequested] = useState(false);
  const [blank, setBlank] = useState(false);
  const [sampleName, setSampleName] = useState('VASITA');
  const [jerseyNumber, setJerseyNumber] = useState('22');
  const [showIcon, setShowIcon] = useState(true);
  const [adminKey, setAdminKey] = useState('');
  const [layers, setLayers] = useState({});
  const [part, setPart] = useState('front');
  const [preview, setPreview] = useState(null);
  const draft = preview?.panels || {};
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const pending = Boolean(Object.keys(layers).length);
  const selected = teams.find(team => team.id === selectedId) || (!pending && teams[0]);
  const jersey = jerseys.find((item) => item.teamId === selected?.id);
  const board = getJerseyBoard(selected);
  const hasPrint = Boolean(board || jersey?.frontImageUrl || jersey?.backImageUrl || draft.front || draft.back);
  const showBlank = blank || !hasPrint;
  const canPrint = selected?.id === 's1-dbxi' && !showBlank && !jersey?.backImageUrl && !draft.back;
  const ready = pending && preview?.layers === layers && preview.teamId === selected?.id;
  const savedFront = jersey?.frontImageUrl, savedBack = jersey?.backImageUrl;
  useEffect(() => {
    if (!pending || !selected) return;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const panels = await composePanels(layers, board, { frontImageUrl: savedFront, backImageUrl: savedBack });
        if (current) setPreview({ layers, panels, teamId: selected?.id });
      } catch {
        if (current) setError('Could not prepare the preview. Check the original files or discard your changes.');
      }
    }, 80);
    return () => { current = false; clearTimeout(timer); };
  }, [pending, layers, board, savedFront, savedBack, selected?.id]);

  function clearDraft() {
    setLayers({});
    setPreview(null);
    setAdminKey('');
    setError('');
    setMessage('');
    setBlank(false);
  }

  async function selectArtwork(kind, event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy('Reading artwork…');
    setMessage('');
    setError('');
    try {
      const panels = await prepareArtwork(file, kind);
      setSelectedId(selected.id);
      setLayers(old => ({ ...old, ...panels }));
      setPart(kind === 'board' ? 'front' : kind);
      setBlank(false);
      setViewerRequested(true);
    } catch (err) { setError(err.message); }
    finally { setBusy(''); }
  }

  async function save() {
    if (!selected || !adminKey.trim() || !ready || busy || showBlank) return;
    setBusy('Saving artwork…');
    setError('');
    setMessage('');
    try {
      const originals = Object.fromEntries(Object.values(layers).map(layer => [layer.kind, layer.source]));
      const result = await api.uploadTeamJersey(selected.id, { ...draft, originals }, adminKey.trim());
      onJerseySaved(result.jersey);
      clearDraft();
      setMessage('Artwork saved for ' + selected.name + '.');
    } catch (err) { setError(err.message || 'Jersey artwork upload failed.'); }
    finally { setBusy(''); }
  }

  return <section className="jersey-section section-shell" id="jerseys">
    <div className="jersey-heading">
      <SectionHeading as="h1" title={<>The MPL <em>kit room.</em></>} />
      <a className="kit-download" href="/assets/jersey/mpl-blank.glb" download><Download size={17} /> Blank jersey · GLB</a>
    </div>
    {!selected ? <p role="status">{pending ? <>This team is unavailable. <button type="button" className="kit-clear" onClick={clearDraft}>Discard preview</button></> : 'Waiting for team kits…'}</p> : <div className="jersey-layout">
      <div className="jersey-stage-wrap">
        {viewerRequested ? <Suspense fallback={<div className="jersey-model-loading" role="status">Loading the kit…</div>}>
          <JerseyViewer team={selected} jersey={jersey} blank={showBlank} draft={draft}
            playerName={sampleName} playerNumber={jerseyNumber} showIcon={showIcon} />
        </Suspense> : <div className="jersey-preview-prompt" aria-label={'Kit preview for ' + selected.name}>
          {jersey?.frontImageUrl || jersey?.backImageUrl ? <div className="kit-panels">
            {['front', 'back'].map((side) => jersey[side + 'ImageUrl'] && <img key={side} src={jersey[side + 'ImageUrl']} alt={selected.name + ' ' + side} />)}
          </div> : board ? <img src={board.src} alt={'Front and back jersey artwork for ' + selected.name} decoding="async" />
            : <Shirt size={92} strokeWidth={1} aria-hidden="true" />}
          <div className="jersey-preview-prompt__copy">
            <button type="button" onClick={() => setViewerRequested(true)}>Load 3D preview <ArrowRight size={15} aria-hidden="true" /></button>
          </div>
        </div>}
      </div>
      <div className="jersey-detail">
        <div className="kit-title"><TeamCardMark team={selected} /><h2>{selected.name}</h2></div>
        <label className="kit-select-label">Choose team
          <select value={selected.id} disabled={Boolean(busy)} onChange={(event) => {
            const id = event.target.value;
            setSelectedId(id);
            clearDraft();
            const url = new URL(window.location.href);
            url.searchParams.set('team', id);
            window.history.replaceState(window.history.state, '', url);
          }}>
            {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </label>
        <div className="kit-switch" role="group" aria-label="Jersey finish">
          <button type="button" disabled={!hasPrint} aria-pressed={!showBlank} onClick={() => { setBlank(false); setViewerRequested(true); }}>Team design</button>
          <button type="button" aria-pressed={showBlank && viewerRequested} onClick={() => { setBlank(true); setViewerRequested(true); }}>Blank template</button>
        </div>
        {!hasPrint && <p className="jersey-detail__desc">No artwork yet for {selected.name}. Use the blank model to try a design.</p>}
        <details className="jersey-upload-panel">
          <summary>Preview or upload artwork</summary>
          <p className="jersey-upload-note">Use a front-and-back board or individual panels. Sleeves use the wearer’s left and right. PNG, JPG or WebP, up to 4 MB each.</p>
          <details className="kit-guides">
            <summary>Artwork guides · SVG</summary>
            <div>{Object.entries(guides).map(([file, title]) => (
              <a key={file} className="kit-download" href={'/assets/jersey/mpl-' + file + '.svg'} download>
                <Download size={15} aria-hidden="true" /> {title}
              </a>
            ))}</div>
          </details>
          {Object.entries(choices).map(([kind, label]) => <label key={kind} className="jersey-file-field">
            <span>{label}</span>
            <input type="file" aria-label={label} accept="image/png,image/jpeg,image/webp" disabled={Boolean(busy)} onChange={(e) => selectArtwork(kind, e)} />
            <small>{layers[kind]?.source.fileName || (kind === 'board' && layers.front?.kind === 'board' ? layers.front.source.fileName : jersey?.[kind]?.originalName)}</small>
          </label>)}
          <p className="jersey-upload-note">Preview files on this device. Saving publishes only the selected sides for {selected.name}.</p>
          {pending && <>
            <ArtworkControls layers={layers} part={part} setPart={setPart} disabled={Boolean(busy)} onEdit={edit => {
              setLayers(old => ({ ...old, [part]: { ...old[part], edit } }));
              setBlank(false);
              setError('');
            }} />
            <p className="jersey-upload-note">Keep your originals. On temporary hosting, published uploads can disappear after a restart or deployment.</p>
            <label className="kit-select-label">Organiser access key<input type="password" autoComplete="off" value={adminKey} onChange={(e) => setAdminKey(e.target.value)} /></label>
            <button type="button" className="jersey-upload-button" disabled={Boolean(busy) || !adminKey.trim() || showBlank || !ready} onClick={save}>Save selected sides</button>
            <button type="button" className="kit-clear" disabled={Boolean(busy)} onClick={clearDraft}>Discard preview</button>
          </>}
          {(busy || message) && <p role="status">{busy || message}</p>}
          {error && <p className="jersey-upload-error" role="alert">{error}</p>}
        </details>
        {canPrint && <details className="jersey-customizer">
          <summary>Personalise the DB XI back print</summary>
          <label className="kit-select-label">Back name<input value={sampleName} maxLength="18" placeholder="VASITA" onChange={(e) => setSampleName(e.target.value)} /></label>
          <label className="kit-select-label">Jersey number<input type="text" inputMode="numeric" placeholder="22" aria-label="Back jersey number, zero to ninety-nine" value={jerseyNumber} onChange={(e) => setJerseyNumber(e.target.value.replace(/\D/g, '').slice(0, 2))} /></label>
          <label className="jersey-customizer__check"><input type="checkbox" checked={showIcon} onChange={(e) => setShowIcon(e.target.checked)} /><span>Show the “ICON” wordmark</span></label>
          <p>View the back in 3D to see your changes. These edits are for preview only.</p>
        </details>}
        {board && viewerRequested && <details className="jersey-board">
          <summary>Original design · {board.caption}</summary>
          <img src={board.src} alt={'Original design for ' + selected.name} loading="lazy" decoding="async" />
          <a className="kit-download" href={board.src} download><Download size={16} aria-hidden="true" /> Original artwork · JPG</a>
        </details>}
        <button type="button" className="button button--gold jersey-register" onClick={() => onNavigate('/register')}>
          {registrationOpen ? 'Register for your team' : 'Entry details'} <ArrowUpRight size={16} />
        </button>
      </div>
    </div>}
  </section>;
}
