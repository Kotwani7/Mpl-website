import Notice from './Notice';
import { useEffect, useState } from 'react';
import { ArrowUpRight, LockKeyhole, LogOut, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { validPhone } from '../../../shared/contact.mjs';
import { editions } from '../../../shared/editions.mjs';
import AuctionRoom from './AuctionRoom';
import { SponsorEditor } from './SponsorManager';
import './admin.css';
import { OrderAdmin } from './Orders';
import { ScoringAdmin } from './ScoringAdmin';

const tabs = ['Teams', 'Players', 'Registrations', 'Fixtures', 'Live scoring', 'Jerseys', 'Jersey Orders', 'Sponsors', 'Auction', 'Website', 'Backups'];
const resources = { Teams: 'teams', Players: 'players', Fixtures: 'fixtures' };
const formatOptions = <><option value="ground">Open Ground</option><option value="turf">Turf</option></>;
const teamOptions = teams => teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>);
const uploadTypes = 'image/jpeg,image/png,image/webp';

async function imageData(file) {
  if (!file?.size || !uploadTypes.split(',').includes(file.type) || file.size > 4194304) {
    throw new Error('Choose a PNG, JPEG or WebP up to 4 MB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ fileName: file.name, mimeType: file.type, dataUrl: reader.result });
    reader.onerror = () => reject(new Error('Image could not be read.'));
    reader.readAsDataURL(file);
  });
}

function SubmitForm({ save, label, children }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setResult(null);
    try {
      const message = await save(Object.fromEntries(new FormData(form)));
      if (message) setResult({ message });
    } catch (error) { setResult({ message: error.message, error: true }); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="admin-form">
    <fieldset disabled={busy}>
      {children}
      <div className="admin-actions">
        <button className="action action--brass" type="submit">{busy ? 'Please wait…' : label}</button>
        <Notice {...result} />
      </div>
    </fieldset>
  </form>;
}

function Records({ section, data, access, refresh }) {
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const isTeam = section === 'Teams';
  const isPlayer = section === 'Players';
  const resource = resources[section];
  const records = section === 'Fixtures' ? data.matches.filter(m => m.id.startsWith('fixture-')) : data[resource];
  const current = records.find(item => item.id === selected) || {};
  const kind = isTeam ? 'team' : isPlayer ? 'player' : 'fixture';
  const photo = isTeam ? 'logoUrl' : 'profileImage';
  async function save({ image, ...fields }) {
    setMessage('');
    if (image?.size) fields[photo] = (await api.uploadSponsor((await imageData(image)).dataUrl, access)).url;
    if (isPlayer) for (const field of ['age', 'jerseyNumber', 'teamId']) fields[field] ||= null;
    if (isTeam) fields.founded ||= null;
    const result = await api.admin(access, resource + (selected ? '/' + encodeURIComponent(selected) : ''), selected ? 'PATCH' : 'POST', fields);
    refresh();
    setSelected(result.id);
    setMessage((result.name || 'Match ' + result.matchNo) + ' saved.' + (image?.size ? ' Image uploaded.' : ''));
  }
  return <>
    <label className="admin-picker">Choose {kind}
      <select value={selected} onChange={e => { setSelected(e.target.value); setMessage(''); }}>
        <option value="">Add {kind}</option>
        {records.map(item => <option key={item.id} value={item.id}>{item.name || item.date + ' · ' + item.teamA.name + ' v ' + item.teamB.name}</option>)}
      </select>
    </label>
    <Notice message={message} />
    <SubmitForm key={current.id || 'new'} save={save} label={'Save ' + kind}>
      {(isTeam || isPlayer) && <label>Name<input name="name" required minLength={2} maxLength={80} defaultValue={current.name} /></label>}
      <label>Format<select name="type" defaultValue={current.type || 'ground'}>{formatOptions}{(isTeam || isPlayer) && <option value="both">Both formats</option>}</select></label>
      {isTeam && <>
        <label>Short name<input name="shortName" required maxLength={8} defaultValue={current.shortName} /></label>
        <label>Captain<input name="captain" maxLength={80} defaultValue={current.captain} /></label>
        <label>City<input name="city" maxLength={80} defaultValue={current.city} /></label>
        <label>Year founded<input name="founded" type="number" min="1900" max="2100" defaultValue={current.founded} /></label>
        <label>Team colour<input name="color" type="color" defaultValue={current.color || '#d9a21b'} /></label>
        <label>Secondary colour<input name="secondaryColor" type="color" defaultValue={current.secondaryColor || '#17130d'} /></label>
      </>}
      {isPlayer && <>
        <label>Squad<select name="teamId" defaultValue={current.teamId || ''}><option value="">Unassigned</option>{teamOptions(data.teams)}</select></label>
        <label>Playing role<input name="role" required maxLength={60} defaultValue={current.role || 'Player'} /></label>
        <label>Jersey number<input name="jerseyNumber" type="number" min="0" max="9999" defaultValue={current.jerseyNumber} /></label>
        <label>Age (public)<input name="age" type="number" min="1" max="110" defaultValue={current.age} /></label>
      </>}
      {isTeam || isPlayer ? <>
        <label>{isTeam ? 'Logo' : 'Photo'} URL<input name={photo} defaultValue={current[photo]} placeholder="https:// or /uploads/" /></label>
        <label>Upload {isTeam ? 'logo' : 'photo'} (up to 4 MB)<input type="file" name="image" accept={uploadTypes} /></label>
      </> : <>
        <label>Match number<input type="number" required name="matchNo" min="1" defaultValue={current.matchNo || records.length + 1} /></label>
        {['A', 'B'].map(side => <label key={side}>Team {side}<select required name={'team' + side + 'Id'} defaultValue={current['team' + side + 'Id'] || ''}><option value="">Choose team</option>{teamOptions(data.teams)}</select></label>)}
        <label>Date<input type="date" name="date" required defaultValue={current.date || editions.ground.startDate} /></label>
        <label>Time (IST)<input type="time" name="time" required defaultValue={current.time} /></label>
        <label>Venue<input name="venue" required defaultValue={current.venue || editions.ground.venue} /></label>
        <label>Stage<input name="stage" required defaultValue={current.stage || 'League Match'} /></label>
        <label>Status<select name="status" defaultValue={current.status}><option value="scheduled">Scheduled</option><option value="live">Live</option><option value="completed">Completed</option></select></label>
        <label>Result<input name="result" defaultValue={current.result} placeholder="Team name won by 10 runs" /></label>
        <label>Team A score<input name="scoreA" defaultValue={current.scoreA} /></label>
        <label>Team B score<input name="scoreB" defaultValue={current.scoreB} /></label>
      </>}
    </SubmitForm>
  </>;
}

function Settings({ site, access, refresh }) {
  return <SubmitForm label="Save website" save={async ({ instagram, youtube, whatsapp, registrationOpen, ...fields }) => {
    if (fields.contactPhone && !validPhone(fields.contactPhone.trim())) throw new Error('Enter a phone number with 8 to 15 digits.');
    await api.admin(access, 'site', 'PATCH', { ...fields, socials: { instagram, youtube, whatsapp }, registrationOpen: Boolean(registrationOpen) });
    refresh();
    return 'Website updated.';
  }}>
    <label>Footer tagline<input name="tagline" maxLength={140} defaultValue={site.tagline} /></label>
    <label>Contact email<input name="contactEmail" type="email" defaultValue={site.contactEmail} /></label>
    <label>Contact phone<input name="contactPhone" type="tel" maxLength={30} defaultValue={site.contactPhone} /></label>
    {['instagram', 'youtube', 'whatsapp'].map(name => <label key={name}>{name[0].toUpperCase() + name.slice(1)} URL<input name={name} type="url" pattern="https://.+" defaultValue={site.socials?.[name]} /></label>)}
    <label>About the league<textarea name="about" maxLength={1000} defaultValue={site.about} /></label>
    <label className="admin-check"><input type="checkbox" name="registrationOpen" defaultChecked={site.registrationOpen} /> Open Turf registration</label>
  </SubmitForm>;
}

function JerseyEditor({ teams, access, refresh }) {
  return <SubmitForm label="Publish jersey" save={async ({team, front, back}) => {
    const panels = {};
    if (front.size) panels.front = await imageData(front);
    if (back.size) panels.back = await imageData(back);
    if (!panels.front && !panels.back) throw new Error('Choose at least one jersey panel.');
    await api.admin(access, 'teams/' + encodeURIComponent(team) + '/jersey', 'POST', panels);
    refresh();
    return 'Jersey artwork saved.';
  }}>
    <p>Use separate front and back images up to 4 MB each. New kits need both sides to appear in the 3D viewer.</p>
    <label>Choose team<select name="team" required><option value="">Select team</option>{teamOptions(teams)}</select></label>
    <label>Front panel<input type="file" name="front" accept={uploadTypes} /></label>
    <label>Back panel<input type="file" name="back" accept={uploadTypes} /></label>
  </SubmitForm>;
}

function Registrations({ access, entries, ground, reload }) {
  const [row, setRow] = useState('');
  const player = ground?.players?.find(p => String(p.sheetRow) === row);
  return <>
    <h3>Ground · Google Forms</h3>
    <a className="route-link" href="/admin/players" target="_blank" rel="noreferrer">Manage permanent photos in Sheets <ArrowUpRight size={16} /></a>
    {!ground?.players ? <p>Ground roster unavailable. Try reopening this tab.</p> : !ground.players.length ? <p>No Ground registrations yet.</p> :
      <><label className="admin-picker">Registered player<select value={row} onChange={event => setRow(event.target.value)}>
        <option value="">Select player</option>
        {ground.players.map(p => <option value={p.sheetRow} key={p.sheetRow}>{p.name} · Row {p.sheetRow}</option>)}
      </select></label>
      {player && <SubmitForm key={row} label="Save website photo" save={async ({image, reset}) => {
        const photo = reset ? '' : (await api.uploadSponsor((await imageData(image)).dataUrl, access)).url;
        await api.admin(access, 'ground/portraits/' + row, 'PATCH', { name: player.name, photo });
        reload();
        return 'Photo saved.';
      }}>
        {player.photo && <img alt={player.name} width="76" height="76" loading="lazy" src={player.photo} />}
        <label>Approved player photo<input name="image" type="file" accept={uploadTypes} /></label>
        <label className="admin-check"><input name="reset" type="checkbox" /> Use the Google Sheets photo instead</label>
      </SubmitForm>}</>}
    <h3>Website registrations · {entries.length}</h3>
    {entries.length === 0 && <p>No website registrations yet.</p>}
    {entries.map(r => <details key={r.id}><summary>{r.full_name} · {r.role} · {r.status}</summary>
      <p>{r.tournament_type} · {r.city} · {r.experience} · {r.team_preference}</p>
      <p>{r.phone} · {r.email}</p>{r.message && <p>{r.message}</p>}
    </details>)}
  </>;
}

function Backup({ access, refresh }) {
  return <>
    <SubmitForm label="Download backup" save={async () => {
      const backup = await api.backup(access);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(backup);
      link.download = 'MPL-' + new Date().toISOString().replace(/[:.]/g, '-') + '.mpl';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      return 'Download started.';
    }}>
      <p>Save site records and uploads after editing. The backup is encrypted with your current admin key. Keep both safe. Google Forms data stays in Google.</p>
    </SubmitForm>
    <h3>Restore a backup</h3>
    <SubmitForm label="Restore website" save={async ({ backup }) => {
      if (!window.confirm('Replace the current website records with this backup? Download the current data first if you need it.')) return 'Restore cancelled.';
      await api.backup(access, backup);
      refresh();
      return 'Website restored.';
    }}>
      <label>Backup file<input type="file" name="backup" accept=".mpl" required /></label>
    </SubmitForm>
  </>;
}

export default function AdminPage({ data, refresh, onUpdate, login, setLogin }) {
  const params = new URLSearchParams(location.search);
  const [section, setSection] = useState(params.has('receipt') ? 'Jersey Orders' : params.has('scoring') ? 'Live scoring' : 'Teams');
  const [privateData, setPrivateData] = useState(null);
  const [version, setVersion] = useState(0);
  const [sessionNotice, setSessionNotice] = useState('');
  const access = login?.key;
  useEffect(() => {
    if (!access || !['Registrations', 'Sponsors'].includes(section)) return;
    let active = true;
    const load = section === 'Sponsors' ? api.manageSponsors(access).then(sponsors => ({ sponsors }))
      : Promise.all([api.admin(access, 'registrations'), api.groundRegistrations().catch(() => null)]).then(([entries, ground]) => ({ entries, ground }));
    load.then(value => { if (active) setPrivateData(value); })
      .catch(error => { if (active) setPrivateData({ error: error.message }); });
    return () => { active = false; };
  }, [access, section, version]);

  if (!access) return <section className="admin-page section-shell">
    <div className="admin-login">
      <Notice message={sessionNotice} />
      <LockKeyhole size={26} aria-hidden="true" />
      <h1>League admin</h1>
      <SubmitForm label="Sign in" save={async ({ key }) => {
        const status = await api.admin(key.trim(), 'access');
        if (!status.authenticated) throw new Error('Could not verify admin access.');
        setSessionNotice('Signed in successfully.');
        setLogin({ key: key.trim(), temporary: status.temporary });
      }}>
        <label>Admin key<input required name="key" type="password" autoComplete="off" spellCheck="false" /></label>
      </SubmitForm>
    </div>
  </section>;

  return <section className="admin-page section-shell">
    <header>
      <h1>League admin</h1>
      <button className="route-link" type="button" onClick={() => { setSessionNotice('Signed out.'); setLogin(null); setPrivateData(null); setSection('Teams'); }}>
        <LogOut size={16} /> Sign out
      </button>
    </header>
    <Notice message={sessionNotice} />
    {login.temporary && <aside><ShieldCheck size={19} /><span>Temporary storage. Scores and edits reset on server restart or redeploy. Download an encrypted backup after changes. Jersey payments are closed.</span></aside>}
    <nav aria-label="Admin tools">{tabs.map(tab =>
      <button key={tab} type="button" aria-pressed={section === tab} onClick={() => {
        if (section !== tab) { setPrivateData(null); setSection(tab); }
      }}>{tab}</button>)}</nav>
    <div className="admin-panel" key={section}>
      {section !== 'Auction' && <h2>{section}</h2>}
      {resources[section] && <Records section={section} data={data} access={access} refresh={refresh} />}
      {section === 'Live scoring' && <ScoringAdmin data={data} access={access} refresh={refresh} />}
      {section === 'Jersey Orders' && <OrderAdmin access={access} teams={data.teams} temporary={login.temporary} />}
      {section === 'Website' && data.site && <Settings site={data.site} access={access} refresh={refresh} />}
      {section === 'Jerseys' && <JerseyEditor teams={data.teams} access={access} refresh={refresh} />}
      {section === 'Backups' && <Backup access={access} refresh={refresh} />}
      {section === 'Auction' && <AuctionRoom organiserKey={access} />}
      {['Registrations', 'Sponsors'].includes(section) && !privateData && <p role="status">Loading…</p>}
      {privateData?.error && <p role="alert">{privateData.error} <button className="route-link" onClick={() => { setPrivateData(null); setVersion(v => v + 1); }}>Try again</button></p>}
      {section === 'Registrations' && privateData?.entries && <Registrations access={access} {...privateData} reload={() => setVersion(v => v + 1)} />}
      {section === 'Sponsors' && privateData?.sponsors && <div className="sponsor-admin"><SponsorEditor organiserKey={access} sponsors={privateData.sponsors} onUpdate={onUpdate} /></div>}
    </div>
  </section>;
}
