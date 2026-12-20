import Notice from './Notice';
import { useState } from 'react';
import { api } from '../lib/api';
import { isDemoSponsor, sponsorTiers } from '../lib/sponsors';

const initial = {
  name: '', tier: 'Official Partner', linkUrl: '', slideKind: 'logo', tag: '',
  imageUrl: '', bannerImageUrl: '', active: false, displayOrder: 0
};

function readFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read the artwork.'));
    reader.readAsDataURL(file);
  });
}

export function SponsorEditor({ onUpdate, organiserKey = '', sponsors = null }) {
  const [key, setKey] = useState(organiserKey);
  const [list, setList] = useState(() => sponsors?.filter(row => !isDemoSponsor(row)) || null);
  const [fileVersion, setFileVersion] = useState(0);
  const [item, setItem] = useState(initial);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const field = item.slideKind === 'logo' ? 'imageUrl' : 'bannerImageUrl';
  const change = (name, value) => setItem({ ...item, [name]: value });

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setMessage('');
    setFailed(false);
    setBusy(true);
    try {
      if (!list) {
        setList((await api.manageSponsors(key.trim())).filter((row) => !isDemoSponsor(row)));
        setKey(key.trim());
        setMessage('Signed in successfully.');
        return;
      }
      const file = event.currentTarget.elements.artwork.files[0];
      const { id, ...payload } = item;
      if (file) {
        if (file.size > 4 * 1024 * 1024) throw new Error('Use an image smaller than 4 MB.');
        payload[field] = (await api.uploadSponsor(await readFile(file), key)).url;
      }
      if (!payload[field]) throw new Error('Add the selected artwork before saving.');
      const saved = await api.saveSponsor(payload, key, id);
      const next = [...list.filter((row) => row.id !== id), saved].sort((a, b) => a.displayOrder - b.displayOrder);
      setList(next);
      setItem(saved);
      setFileVersion((version) => version + 1);
      onUpdate(await api.sponsors());
      setMessage(saved.name + (saved.active ? ' is visible.' : ' is hidden.') + (file ? ' Image uploaded.' : ''));
    } catch (err) {
      setFailed(true);
      setMessage(err.message);
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit}>
    <fieldset disabled={busy}>
      {!list ? <>
        <label>Organiser key<input type="password" required autoComplete="off" value={key} onChange={(event) => setKey(event.target.value)} /></label>
        <button className="action" type="submit">Manage sponsors</button>
      </> : <>
        <label>Sponsor<select value={item.id || ''} onChange={(event) => {
          setItem(list.find((row) => row.id === event.target.value) || initial);
          setMessage('');
        }}>
          <option value="">Add sponsor</option>
          {list.map((row) => <option key={row.id} value={row.id}>{row.name} · {row.active ? 'Visible' : 'Hidden'}</option>)}
        </select></label>
        <label>Name<input required minLength={2} maxLength={90} value={item.name} onChange={(event) => change('name', event.target.value)} /></label>
        <label>Tier<select value={item.tier} onChange={(event) => change('tier', event.target.value)}>
          {[...new Set([...sponsorTiers, item.tier])].map((tier) => <option key={tier}>{tier}</option>)}
        </select></label>
        <label>Verified website<input type="url" pattern="https://.+" maxLength={500} placeholder="https://" value={item.linkUrl} onChange={(event) => change('linkUrl', event.target.value)} /></label>
        <label>Artwork type<select value={item.slideKind} onChange={(event) => change('slideKind', event.target.value)}>
          <option value="logo">Logo</option><option value="banner">Banner</option>
        </select></label>
        <label>Display order<input type="number" min="0" max="10000" required value={item.displayOrder} onChange={(event) => change('displayOrder', event.target.value)} /></label>
        <label>Artwork URL<input maxLength={500} placeholder="/assets/ or https://" value={item[field]} onChange={(event) => change(field, event.target.value)} /></label>
        <label>Or upload artwork (up to 4 MB)<input key={[item.id, item.slideKind, fileVersion].join('-')} name="artwork" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" /></label>
        <label className="sponsor-admin__visibility"><input type="checkbox" checked={item.active} onChange={(event) => change('active', event.target.checked)} /> Show on website</label>
        <button type="submit" className="action action--brass">{busy ? 'Saving…' : 'Save sponsor'}</button>
        {item.id && <button type="button" className="action" onClick={async () => {
          if (busy || !window.confirm('Delete ' + item.name + ' from the sponsor directory?')) return;
          setBusy(true);
          setMessage('');
          setFailed(false);
          try {
            await api.admin(key, 'sponsors/' + encodeURIComponent(item.id), 'DELETE');
            setList(list.filter(row => row.id !== item.id));
            setItem(initial);
            onUpdate(await api.sponsors());
            setMessage('Sponsor deleted.');
          } catch (err) {
            setFailed(true);
            setMessage(err.message);
          } finally { setBusy(false); }
        }}>Delete sponsor</button>}
        {!organiserKey && <button className="route-link" type="button" onClick={() => {
          setKey(''); setList(null); setItem(initial); setFailed(false); setMessage('Signed out.');
        }}>Sign out</button>}
      </>}
    </fieldset>
    <Notice message={message} error={failed} />
  </form>;
}

export default function SponsorManager({ onUpdate }) {
  const [open, setOpen] = useState(false);
  return <details className="sponsor-admin" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Organiser access</summary>
    {open && <SponsorEditor onUpdate={onUpdate} />}
  </details>;
}
