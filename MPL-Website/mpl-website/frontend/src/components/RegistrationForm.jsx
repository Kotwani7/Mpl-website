import { useRef, useState } from 'react';
import { LoaderCircle, Send } from 'lucide-react';
import { validPhone } from '../../../shared/contact.mjs';
import TeamCardMark from './TeamCardMark';
import Notice from './Notice';
import { api } from '../lib/api';

const initialForm = {
  fullName: '', email: '', phone: '', age: '', city: '', tournamentType: 'turf', role: 'All-rounder',
  teamPreference: 'No preference', experience: 'Intermediate', battingStyle: 'Right-hand',
  bowlingStyle: 'Not applicable', message: '', consent: false
};

const hints = {
  fullName: 'Enter your full name using at least two characters.',
  email: 'Enter a valid email address, including the domain.',
  phone: 'Enter a phone number with 8 to 15 digits.',
  age: 'Enter your age in whole years, from 14 to 60.',
  city: 'Enter your city or area using at least two characters.',
  consent: 'Please confirm that the organisers may contact you.'
};

function valid(name, value) {
  if (name === 'consent') return value;
  if (name === 'age') return Number.isInteger(+value) && +value >= 14 && +value <= 60;
  if (name === 'phone') return validPhone(value.trim());
  if (name === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  return value.trim().length >= 2;
}

export default function RegistrationForm({ open = true, teams = [] }) {
  const [form, setForm] = useState(initialForm);
  const [status, setStatus] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const eligible = teams.filter(team => team.type === form.tournamentType || team.type === 'both');
  const preferred = eligible.find(team => team.name === form.teamPreference);

  function set(name, value) {
    setForm(current => ({ ...current, [name]: value }));
    setStatus(null);
    if (errors[name]) setErrors(current => ({ ...current, [name]: undefined }));
  }
  function field(name) {
    return {
      name, value: form[name], required: true,
      'aria-invalid': Boolean(errors[name]), 'aria-describedby': errors[name] ? name + '-error' : undefined,
      onChange: e => set(name, name === 'consent' ? e.target.checked : e.target.value),
      onBlur: () => {
        if (!valid(name, form[name])) setErrors(current => ({ ...current, [name]: hints[name] }));
      }
    };
  }
  const help = name => errors[name] && <span className="field-error" id={name + '-error'}>{errors[name]}</span>;

  async function handleSubmit(event) {
    event.preventDefault();
    if (pending.current) return;
    const formElement = event.currentTarget;
    const invalid = Object.keys(hints).filter(name =>
      !valid(name, form[name]) || !formElement.elements.namedItem(name).validity.valid);
    function showFields(names) {
      setErrors(Object.fromEntries(names.map(name => [name, hints[name]])));
      setStatus({ error: true, message: 'Please correct the highlighted fields.' });
      requestAnimationFrame(() => formElement.elements.namedItem(names[0])?.focus());
    }
    if (invalid.length) return showFields(invalid);
    pending.current = true;
    setBusy(true);
    setStatus(null);
    try {
      const result = await api.register({ ...form, age: Number(form.age) });
      if (!result?.registrationId) throw new Error('Registration could not be confirmed. Please try again.');
      setStatus({ message: result.message + ' Your reference is ' + result.registrationId.slice(0, 8).toUpperCase() + '.' });
      setForm(initialForm);
      setErrors({});
    } catch (error) {
      const names = Object.keys(hints).filter(name => error.details?.[name]);
      if (names.length) showFields(names);
      else setStatus({ error: true, message: error.message });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  if (!open) return <div className="registration-form"><p className="form-note">Turf registration is closed.</p></div>;
  return <form className="registration-form" onSubmit={handleSubmit} noValidate aria-busy={busy}>
    <fieldset disabled={busy}>
      <div className="form-grid">
        <label>Full name<input {...field('fullName')} autoComplete="name" minLength={2} maxLength={80} />{help('fullName')}</label>
        <label>Email address<input {...field('email')} type="email" autoComplete="email" maxLength={120} />{help('email')}</label>
        <label>Mobile number<input {...field('phone')} type="tel" autoComplete="tel" maxLength={18} />{help('phone')}</label>
        <label>Age<input {...field('age')} type="number" inputMode="numeric" min={14} max={60} />{help('age')}</label>
        <label>City / Area<input {...field('city')} autoComplete="address-level2" minLength={2} maxLength={80} />{help('city')}</label>
        <label>Playing role<select value={form.role} onChange={e => set('role', e.target.value)}>{['Batter', 'Bowler', 'All-rounder', 'Wicketkeeper'].map(v => <option key={v}>{v}</option>)}</select></label>
        <label>Experience level<select value={form.experience} onChange={e => set('experience', e.target.value)}>{['Beginner', 'Intermediate', 'Advanced'].map(v => <option key={v}>{v}</option>)}</select></label>
        <label>Batting style<select value={form.battingStyle} onChange={e => set('battingStyle', e.target.value)}><option>Right-hand</option><option>Left-hand</option><option>Not applicable</option></select></label>
        <label>Bowling style<input value={form.bowlingStyle} maxLength={60} onChange={e => set('bowlingStyle', e.target.value)} placeholder="e.g. Right-arm medium" /></label>
        <label className="form-grid__wide">Preferred team (optional)<span className="registration-preference">
          {preferred && <TeamCardMark team={preferred} />}
          <input list="registered-teams" maxLength={80} value={form.teamPreference === 'No preference' ? '' : form.teamPreference} onChange={e => set('teamPreference', e.target.value || 'No preference')} placeholder="No preference" />
          <datalist id="registered-teams">{eligible.map(team => <option key={team.id} value={team.name} />)}</datalist>
        </span></label>
        <label className="form-grid__wide">Anything else we should know?<textarea rows="3" maxLength={500} value={form.message} onChange={e => set('message', e.target.value)} placeholder="Previous teams, availability, questions..." /></label>
      </div>
      <label className="consent-line"><input {...field('consent')} type="checkbox" checked={form.consent} /> I agree to be contacted by the MPL organisers about registration and tournament updates.</label>
      {help('consent')}
      <button className="button button--gold form-submit" type="submit">{busy ? <><LoaderCircle className="spin" size={17} /> Submitting…</> : <>Submit registration <Send size={16} /></>}</button>
    </fieldset>
    <Notice {...status} persistent />
    <p className="form-note">Submitting this form sends your details to the MPL organisers. A submission is not confirmation of a team slot.</p>
  </form>;
}
