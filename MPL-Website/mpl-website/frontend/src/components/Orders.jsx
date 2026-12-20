import Notice from './Notice';
import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { mobilePattern, sizes } from '../../../shared/orders.mjs';

const types = 'image/jpeg,image/png,image/webp';
const money = paise => (paise / 100).toLocaleString('en-IN',{style:'currency',currency:'INR'});
const ist = date => new Date(date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const statuses = ['Pending','Verified','Rejected'];

function readImage(file) {
  return new Promise((resolve,reject) => {
    if (!file || !types.split(',').includes(file.type) || file.size > 5242880)
      return reject(new Error('Choose one JPG, PNG or WebP up to 5 MB.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the image.'));
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(file);
  });
}

export function PrintIcon({ icon, change, disabled }) {
  return <label className="print-check"><input type="checkbox" disabled={disabled} checked={icon} onChange={e => change(e.target.checked)} />
    Print “ICON” on my jersey</label>;
}
function Copy({ text, label }) {
  const [status,setStatus] = useState('');
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(''), 2600);
    return () => clearTimeout(timer);
  }, [status]);
  return <button type="button" aria-live="polite" className="route-link" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setStatus('Copied'); }
    catch { window.prompt('Copy this value',text); }
  }}>{status || label}</button>;
}
function PayBox({ cfg }) {
  const dialog = useRef();
  return <section className="pay-box">
    <h3>Scan &amp; Pay with Google Pay</h3>
    {!cfg ? <p>Orders are closed until the organiser sets the price, recipient and QR code.</p> : <>
      <strong>{money(cfg.paise)} · {cfg.recipient}</strong>
      <button type="button" className="qr-open" aria-label="Enlarge QR" onClick={() => dialog.current.showModal()}>
        <img alt="Google Pay QR" src={cfg.qr} />Enlarge QR</button>
      <dialog className="mpl-dialog" ref={dialog}>
        <img src={cfg.qr} alt={'Payment QR for ' + cfg.recipient} />
        <button type="button" className="action" onClick={() => dialog.current.close()}>Close</button>
      </dialog>
      {cfg.upi && <><span>{cfg.upi}</span><Copy text={cfg.upi} label="Copy UPI ID" /></>}
      <small>Check the recipient and amount before paying. Keep the screenshot for verification.</small>
    </>}
  </section>;
}

export function Checkout({kits,selected,chooseTeam,icon,setIcon,playerName,setPlayerName,jerseyNumber,setJerseyNumber,
  showBack,stage,setConfirmed,setOrdering}) {
  const [cfg,setCfg] = useState();
  const [proof,setProof] = useState('');
  const [size,setSize] = useState('');
  const [error,setError] = useState('');
  const [progress,setProgress] = useState(null);
  const [saved,setSaved] = useState(null);
  const [reading,setReading] = useState(false);
  const form = useRef(), upload = useRef(), pending = useRef(false);
  const [key] = useState(() => sessionStorage.getItem('mpl.order.pending') || crypto.randomUUID());
  const summary = [selected.name,playerName.trim().toUpperCase(),jerseyNumber,size,'ICON ' + (icon ? 'Yes' : 'No')].filter(Boolean).join(' · ');
  const load = () => api.payment().then(value => { setCfg(value); setError(''); }).catch(e => setError(e.message));
  useEffect(() => {
    load();
    const timer = setTimeout(() => {
      form.current?.focus({ preventScroll:true });
      form.current?.scrollIntoView({ block:'start' });
    },100);
    return () => clearTimeout(timer);
  },[]);
  async function submit(e) {
    e.preventDefault();
    if (pending.current || !cfg || !proof) return;
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    if (!mobilePattern.test(fields.mobile.trim())) {
      e.currentTarget.elements.mobile.focus();
      return setError('Enter a 10-digit Indian mobile number with an optional +91 prefix.');
    }
    if (!playerName.trim() || !jerseyNumber || fields.delivery.trim().length < 2)
      return setError('Check your delivery name, mobile and print details.');
    pending.current = true;
    setOrdering(true);
    setProgress(0);
    setError('');
    try {
      sessionStorage.setItem('mpl.order.pending',key);
      const result = await api.placeOrder({ ...fields, mobile:fields.mobile.trim(), printed:playerName.trim(), key,
        quote:cfg.quote, paise:cfg.paise, teamId:selected.id, icon, size, number:jerseyNumber, proof },setProgress);
      sessionStorage.removeItem('mpl.order.pending');
      setSaved({ ...result, summary, amount:cfg.paise });
      setConfirmed(true);
      setProof('');
    } catch (err) { setError(err.message); }
    finally { pending.current = false; setProgress(null); setOrdering(false); }
  }
  if (saved) return <section className="kit-print order-confirm" role="status" ref={el => el?.scrollIntoView({block:'center'})}>
    <h2>Order received — payment pending verification</h2>
    <strong>{saved.id}</strong><p>{saved.summary}</p><p>{money(saved.amount)} · {ist(saved.orderedAt)} IST</p>
    <p>Keep your order ID. The organiser will check your payment. Please do not pay again.</p>
  </section>;
  return <form id="buy" tabIndex={-1} ref={form} className="kit-print order-form" aria-label="Buy Jersey" onSubmit={submit}>
    <h2>Buy Jersey</h2>
    <Copy text={location.origin + '/jerseys#buy'} label="Copy order link" />
    <fieldset disabled={progress !== null}>
      <label>Delivery name<input name="delivery" autoComplete="name" required minLength={2} maxLength={80} /></label>
      <label>Mobile number<input name="mobile" type="tel" autoComplete="tel" required maxLength={14}
        placeholder="+91" title="10-digit Indian mobile number with optional +91" /></label>
      <label>Team<select value={selected.id} onChange={chooseTeam} required>
        {kits.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label>Name on jersey<input required maxLength={18} value={playerName} onChange={e => { setPlayerName(e.target.value); showBack(); }} /></label>
      <label>Number on jersey<input required inputMode="numeric" maxLength={4} value={jerseyNumber}
        onChange={e => { setJerseyNumber(e.target.value.replace(/\D/g,'')); showBack(); }} /></label>
      <PrintIcon icon={icon} change={v => { setIcon(v); showBack(); }} />
      <label>Size<select required value={size} onChange={e => setSize(e.target.value)}><option value="">Select size</option>
        {sizes.map(v => <option key={v}>{v}</option>)}</select></label>
      <button className="action" type="button" onClick={() => { showBack(); stage.current.scrollIntoView({block:'center'}); }}>Review 3D preview</button>
      <PayBox cfg={cfg} />
      <label>Payment screenshot · JPG, PNG or WebP up to 5 MB
        <input ref={upload} type="file" accept={types} required disabled={!cfg || reading} onChange={async e => {
          const file = e.target.files[0];
          setProof(''); setError('');
          if (!file) return;
          setReading(true);
          try { setProof(await readImage(file)); }
          catch (err) { setError(err.message); upload.current.value = ''; }
          finally { setReading(false); }
        }} /></label>
      {proof && <><img className="order-proof" src={proof} alt="Payment screenshot preview" />
        <button type="button" className="route-link" onClick={() => { setProof(''); upload.current.value=''; }}>Remove screenshot</button></>}
      <strong>Print summary</strong><span>{summary}</span>
      <button className="action action--brass" disabled={!cfg || !proof || reading} type="submit">{error && proof ? 'Retry order' : 'Submit order'}</button>
    </fieldset>
    {progress !== null && <span role="status"><progress max="100" value={progress} /> {progress === 100 ? 'Saving order…' : progress + '%'}</span>}
    <Notice message={error} error />
    {!cfg && <button className="route-link" type="button" onClick={load}>Refresh payment settings</button>}
  </form>;
}

function Settings({access}) {
  const [cfg,setCfg] = useState();
  const [message,setMessage] = useState(null);
  const [busy,setBusy] = useState(false);
  useEffect(() => { api.payment().then(setCfg).catch(e => setMessage({ error: true, message: e.message })); },[]);
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    setMessage(null);
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    try {
      if (e.nativeEvent.submitter?.value === 'close') await api.admin(access,'jersey-payment','DELETE');
      else await api.admin(access,'jersey-payment','PUT',{ paise:Math.round(values.price*100),recipient:values.recipient,
        upi:values.upi, qr:values.qr.size ? await readImage(values.qr) : undefined });
      const fresh = await api.payment();
      setCfg(fresh);
      setMessage({ message: fresh ? 'Payment settings saved.' : 'Ordering closed.' });
    } catch (err) { setMessage({ error: true, message: err.message }); }
    finally { setBusy(false); }
  }
  return <details open={!cfg || Boolean(message)}><summary>Google Pay settings</summary>
    {cfg !== undefined && <form className="admin-form" key={cfg?.quote} onSubmit={save}>
      <fieldset disabled={busy}>
        <label>Price (INR)<input name="price" type="number" required step="0.01" min="0.01" max="1000000" defaultValue={cfg && cfg.paise/100} /></label>
        <label>Recipient display name<input name="recipient" required maxLength={80} defaultValue={cfg?.recipient} /></label>
        <label>UPI ID (optional)<input name="upi" defaultValue={cfg?.upi} /></label>
        <label>Google Pay QR image<input type="file" name="qr" required={!cfg} accept={types} /></label>
        {cfg && <img className="order-proof" src={cfg.qr} alt="Current Google Pay QR" />}
        <div className="admin-actions"><button className="action action--brass">Save payment settings</button>
          {cfg && <button className="action" value="close" formNoValidate>Close orders</button>}</div>
      </fieldset>
    </form>}
    <Notice {...message} />
  </details>;
}

function Receipt({access,order,close,reload}) {
  const dialog = useRef();
  const [url,setUrl] = useState('');
  const [history,setHistory] = useState([]);
  const [error,setError] = useState('');
  const [saving,setSaving] = useState(false);
  const path = 'orders/' + encodeURIComponent(order.id);
  useEffect(() => {
    dialog.current.showModal();
    let src, alive = true;
    Promise.all([api.privateFile(access,path+'/receipt'),api.admin(access,path+'/history')]).then(([file,log]) => {
      if (!alive) return;
      src = URL.createObjectURL(file);
      setUrl(src); setHistory(log);
    }).catch(e => setError(e.message));
    return () => { alive = false; if (src) URL.revokeObjectURL(src); };
  },[]);
  return <dialog className="mpl-dialog" ref={dialog} onClose={close}>
    <button className="action" onClick={close}>Close receipt</button>
    <h3>{order.id} · {money(order.paise)}</h3>
    {url && <img src={url} alt="Private payment screenshot" />}
    <form className="admin-form" onSubmit={async e => {
      e.preventDefault();
      if (saving) return;
      setSaving(true); setError('');
      try {
        await api.admin(access,path,'PATCH',{previous:order.status,...Object.fromEntries(new FormData(e.currentTarget))});
        reload(); close();
      } catch (err) { setError(err.message); setSaving(false); }
    }}>
      <p>Check the payment against your account before verifying.</p>
      <fieldset disabled={saving}><label>Payment status<select name="decision" defaultValue={order.status}>
        {statuses.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Reviewed by<input name="reviewer" required maxLength={80} /></label>
        <label>Reconciliation note<input name="note" required maxLength={240} /></label>
        <button className="action action--brass" disabled={!url}>{saving ? 'Saving…' : 'Save decision'}</button>
      </fieldset>
    </form>
    <Notice message={error} error />
    {history.map(h => <p key={h.id}>{ist(h.decided_at)} IST · {h.reviewer} · {h.previous} → {h.decision} · {h.note}</p>)}
  </dialog>;
}

export function OrderAdmin({ access,teams,temporary }) {
  const [query,setQuery] = useState('');
  const [version,setVersion] = useState(0);
  const [orders,setOrders] = useState([]);
  const [error,setError] = useState('');
  const [saved,setSaved] = useState(0);
  const [receipt,setReceipt] = useState(null);
  const link = useRef(new URLSearchParams(location.search).get('receipt'));
  useEffect(() => {
    let active = true;
    setError('');
    api.admin(access,'orders?'+query).then(rows => {
      if (!active) return;
      setOrders(rows);
      if (link.current) {
        const row = rows.find(r => r.id === link.current);
        if (row) setReceipt(row);
        else setError('Order not found.');
        link.current = null;
      }
    }).catch(e => setError(e.message));
    return () => { active = false; };
  },[query,version]);
  const reload = () => setVersion(n=>n+1);
  async function download(filters) {
    try {
      const url = URL.createObjectURL(await api.privateFile(access,'orders.xlsx?'+filters));
      const a = document.createElement('a');
      a.href=url; a.download='MPL-Jersey-Orders.xlsx'; a.click();
      setTimeout(()=> URL.revokeObjectURL(url),30000);
    } catch (err) { setError(err.message); }
  }
  return <>
    {temporary ? <p role="status">Google Pay settings and screenshot uploads require persistent storage. You can still preview jersey designs and the order form.</p> : <Settings access={access} />}
    <form className="admin-form order-filters" onSubmit={e => {
      e.preventDefault();
      setQuery(new URLSearchParams([...new FormData(e.currentTarget)].filter(([,v])=>v)).toString());
      reload();
    }} onReset={() => setQuery('')}>
      <fieldset>
        <label>Search orders<input name="q" type="search" maxLength={120} /></label>
        <label>Team<select name="team"><option value="">All teams</option>{teams.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}</select></label>
        <label>Size<select name="size"><option value="">All sizes</option>{sizes.map(s=><option key={s}>{s}</option>)}</select></label>
        <label>Status<select name="status"><option value="">All statuses</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></label>
        <label>From (IST)<input type="date" name="from" /></label><label>To (IST)<input type="date" name="to" /></label>
        <div className="admin-actions"><button className="action">Apply filters</button><button type="reset" className="route-link">Clear filters</button>
          <button type="button" className="action action--brass" onClick={()=>download(query)}>Export Excel</button>
          {query && <button type="button" className="action" onClick={()=>download('')}>Export all</button>}</div>
      </fieldset>
    </form>
    <Notice message={error} error />
    <h3>{orders.length} {orders.length===1?'order':'orders'} · {money(orders.filter(o=>o.status==='Verified').reduce((v,o)=>v+o.paise,0))} verified</h3>
    {orders.map(o=><article className="order-row" key={o.id}><div><strong>{o.delivery} · {o.mobile}</strong>
      <p>{o.team} · {o.printed} · {o.number} · {o.size} · ICON {o.icon?'Yes':'No'}</p>
      <small>{o.id} · {ist(o.ordered_at)} IST</small></div>
      <div>{money(o.paise)} · {o.status}<br/><button className="route-link" onClick={()=>setReceipt(o)}>View receipt</button></div>
    </article>)}
    {saved > 0 && <Notice key={saved} message="Payment decision saved." />}
    {receipt && <Receipt order={receipt} access={access} close={()=>setReceipt(null)} reload={()=>{ setSaved(n => n + 1); reload(); }} />}
  </>;
}
