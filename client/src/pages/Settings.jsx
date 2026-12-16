import { Crosshair, MapPin, Play, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import BrandGlyph from '../components/BrandGlyph.jsx';
import LocationPicker from '../components/LocationPicker.jsx';
import { useConfirm } from '../components/Confirm.jsx';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { ErrorBox, Field, Loading, Logo, Modal, Seg, Switch, useLoader } from '../components/ui.jsx';
import { tierColor } from '../utils.js';

const LOGOS = ['store', 'coffee', 'soup', 'pizza', 'cake', 'croissant', 'scissors', 'dumbbell', 'book', 'shirt', 'cart', 'paw', 'flower', 'gem', 'star', 'crown'];

function Section({ title, desc, children }) {
  return (
    <div className="card">
      <div className="grid settings-grid">
        <div><h2>{title}</h2><p className="small muted" style={{ marginTop: 6 }}>{desc}</p></div>
        <div className="stack">{children}</div>
      </div>
    </div>
  );
}

function StaffSection({ limits }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [users, setUsers] = useState(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const load = () => api('/settings/staff').then(setUsers).catch(() => setUsers((u) => u || []));
  useEffect(() => { load(); }, []);
  const loading = useLoader(!users);

  const add = async (e) => {
    e.preventDefault();
    try {
      await api('/settings/staff', { method: 'POST', body: form });
      toast('Staff login created');
      setAdding(false);
      setForm({ name: '', email: '', password: '' });
      load();
    } catch (err) {
      setError(err);
    }
  };
  const remove = async (u) => {
    if (!(await confirm({ title: `Remove ${u.name}'s login?`, message: 'They will be signed out and cannot log in again.', confirmLabel: 'Remove', tone: 'danger' }))) return;
    await api(`/settings/staff/${u._id}`, { method: 'DELETE' });
    toast('Staff login removed');
    load();
  };
  const staffCount = (users || []).filter((u) => u.role === 'staff').length;

  return (
    <Section title="Staff logins" desc="Staff can add points, redeem rewards and manage customers. They can't delete, change settings or billing.">
      {loading ? <Loading state={loading} compact /> : <div className="list">
        {users.map((u) => (
          <div key={u._id} className="list-row">
            <div className="grow"><div style={{ fontWeight: 600 }}>{u.name}</div><div className="small faint">{u.email}</div></div>
            <span className={`badge ${u.role === 'owner' ? 'violet' : 'gray'}`}>{u.role}</span>
            {u.role === 'staff' && <button className="btn sm ghost" onClick={() => remove(u)}>Remove</button>}
          </div>
        ))}
      </div>}
      <div className="row between">
        <span className="small muted">{staffCount} of {limits.staff == null ? '∞' : limits.staff} staff logins used</span>
        <button className="btn sm" onClick={() => setAdding(true)}>+ Add staff</button>
      </div>
      {adding && (
        <Modal title="Add staff login" onClose={() => setAdding(false)}>
          <form className="stack" onSubmit={add}>
            <ErrorBox error={error} />
            <Field label="Name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
            <Field label="Email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Password" hint="At least 8 characters"><input className="input" type="password" minLength={8} required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
            <div className="modal-foot"><button type="button" className="btn" onClick={() => setAdding(false)}>Cancel</button><button className="btn primary">Create login</button></div>
          </form>
        </Modal>
      )}
    </Section>
  );
}

export default function Settings() {
  const { tenant, setTenant } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState(() => ({
    name: tenant.name,
    branding: { ...tenant.branding },
    settings: { ...tenant.settings },
    tiers: tenant.tiers.map((t) => ({ ...t })),
    loc: tenant.location?.coordinates ? { lat: String(tenant.location.coordinates[1]), lng: String(tenant.location.coordinates[0]) } : { lat: '', lng: '' },
    address: tenant.address || '',
    geofence: { enabled: Boolean(tenant.geofence?.enabled), radiusM: tenant.geofence?.radiusM || 200 },
  }));
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [jobs, setJobs] = useState(null);

  const setB = (k, v) => setForm((f) => ({ ...f, branding: { ...f.branding, [k]: v } }));
  const setS = (k, v) => setForm((f) => ({ ...f, settings: { ...f.settings, [k]: v } }));
  const setTier = (i, k, v) => setForm((f) => ({ ...f, tiers: f.tiers.map((t, j) => (j === i ? { ...t, [k]: v } : t)) }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const { loc, ...rest } = form;
      const hasLoc = loc.lat !== '' && loc.lng !== '';
      const updated = await api('/settings', {
        method: 'PUT',
        body: {
          ...rest,
          location: hasLoc ? { lat: Number(loc.lat), lng: Number(loc.lng) } : null,
          geofence: { enabled: form.geofence.enabled, radiusM: Number(form.geofence.radiusM) },
          tiers: form.tiers.map((t) => ({ ...t, minPoints: Number(t.minPoints), multiplier: Number(t.multiplier) })),
        },
      });
      setTenant(updated);
      setForm((f) => ({ ...f, tiers: updated.tiers.map((t) => ({ ...t })) }));
      toast('Settings saved');
    } catch (err) {
      setError(err);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  const runJobs = async () => {
    setJobs('running');
    try {
      const r = await api('/settings/run-jobs', { method: 'POST' });
      setJobs(r);
      toast('Jobs finished');
    } catch (err) {
      setJobs(null);
      toast(err.message, 'error');
    }
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) return toast('This browser cannot share its location', 'error');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        setForm((f) => ({ ...f, loc: { lat: p.coords.latitude.toFixed(6), lng: p.coords.longitude.toFixed(6) } }));
        toast(`Location found (accurate to about ${Math.round(p.coords.accuracy)} m). Save to keep it.`);
      },
      (err) => {
        setLocating(false);
        toast(err.code === 1 ? 'Location permission was denied' : 'Could not get your location', 'error');
      },
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  // nothing to fetch for the form itself, but the section still opens with its own loader
  const loading = useLoader(false, { hold: true });
  if (loading) return <Loading state={loading} />;

  const s = form.settings;
  const lat = Number(form.loc.lat);
  const lng = Number(form.loc.lng);
  const validLoc = form.loc.lat !== '' && form.loc.lng !== '' && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return (
    <div className="stack-lg">
      <div className="page-head">
        <div><h1>Settings</h1><p className="muted">Branding, messages, earning rules and tiers.</p></div>
        <button className="btn primary" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
      </div>
      <ErrorBox error={error} />

      <Section title="Branding" desc="Shown on your customer pages, loyalty card and QR poster.">
        <div className="row">
          <Logo branding={form.branding} size={52} />
          <div className="grow"><Field label="Business name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field></div>
        </div>
        <Field label="Logo" hint="Pick an icon or paste an image URL">
          <div className="icon-pick">
            {LOGOS.map((l) => <button type="button" key={l} title={l} className={form.branding.logo === l ? 'on' : ''} onClick={() => setB('logo', l)}><BrandGlyph name={l} size={26} /></button>)}
          </div>
          <input className="input" value={form.branding.logo} onChange={(e) => setB('logo', e.target.value)} />
        </Field>
        <div className="grid g2">
          <Field label="Brand colour">
            <div className="row"><input type="color" value={form.branding.color} onChange={(e) => setB('color', e.target.value)} style={{ width: 46, height: 40, border: 0, background: 'none' }} />
              <input className="input" value={form.branding.color} onChange={(e) => setB('color', e.target.value)} /></div>
          </Field>
          <Field label="Tagline"><input className="input" value={form.branding.tagline} onChange={(e) => setB('tagline', e.target.value)} /></Field>
        </div>
      </Section>

      <Section title="Store location" desc="Puts you on the public 'Stores near me' page. Saved as a GeoJSON point with a 2dsphere index, so MongoDB can find the nearest stores with $geoNear.">
        <div className="grid g2">
          <Field label="Latitude"><input className="input num" inputMode="decimal" placeholder="6.9271" value={form.loc.lat} onChange={(e) => setForm({ ...form, loc: { ...form.loc, lat: e.target.value } })} /></Field>
          <Field label="Longitude"><input className="input num" inputMode="decimal" placeholder="79.8612" value={form.loc.lng} onChange={(e) => setForm({ ...form, loc: { ...form.loc, lng: e.target.value } })} /></Field>
        </div>
        <div className="row-gap">
          <button type="button" className="btn sm" onClick={useMyLocation} disabled={locating}><Crosshair size={14} /> {locating ? 'Finding you...' : 'Use my current location'}</button>
          {validLoc && <button type="button" className="btn sm ghost" onClick={() => setForm({ ...form, loc: { lat: '', lng: '' }, geofence: { ...form.geofence, enabled: false } })}>Clear location</button>}
        </div>
        <Field label="Address"><input className="input" placeholder="12 Galle Road, Colombo 03" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
        <LocationPicker
          lat={validLoc ? lat : NaN}
          lng={validLoc ? lng : NaN}
          radiusM={form.geofence.radiusM}
          showRadius={form.geofence.enabled}
          onChange={(la, ln) => setForm((f) => ({ ...f, loc: { lat: String(la), lng: String(ln) } }))}
        />
        <div className="geo-fence card">
          <div className="row between">
            <div>
              <div style={{ fontWeight: 600 }} className="row"><MapPin size={15} className="text-gold" /> Check-in geofence</div>
              <div className="small muted">Members can only check in with the QR code when their phone is within this distance of the store. Stops people scanning a photo of the poster from home.</div>
            </div>
            <Switch checked={form.geofence.enabled} onChange={(v) => setForm({ ...form, geofence: { ...form.geofence, enabled: v } })} label="Geofence" />
          </div>
          {form.geofence.enabled && (
            <div className="geo-radius">
              <input type="range" min="50" max="1000" step="25" value={form.geofence.radiusM} onChange={(e) => setForm({ ...form, geofence: { ...form.geofence, radiusM: Number(e.target.value) } })} />
              <b className="num text-gold">{form.geofence.radiusM} m</b>
            </div>
          )}
          {form.geofence.enabled && !validLoc && <div className="small" style={{ color: 'var(--red)' }}>Set the store location first.</div>}
        </div>
      </Section>

      <Section title="WhatsApp / SMS" desc="Members get automatic messages for welcomes, points, redemptions, upgrades, birthdays, expiry and campaigns.">
        <Field label="Channel">
          <Seg value={s.channel} onChange={(v) => setS('channel', v)} options={[{ value: 'whatsapp', label: 'WhatsApp' }, { value: 'sms', label: 'SMS' }]} />
        </Field>
        <Field label="Mode" hint="Demo logs messages without sending. Live sends WhatsApp through Meta's WhatsApp Cloud API (or Twilio), and SMS through Twilio. Keys are set on the server.">
          <Seg value={s.messageMode} onChange={(v) => setS('messageMode', v)} options={[{ value: 'demo', label: 'Demo' }, { value: 'live', label: 'Live' }]} />
        </Field>
      </Section>

      <Section title="Earning rules" desc="How members earn points.">
        <div className="grid g3">
          <Field label="LKR per 1 point"><input className="input" type="number" min="1" value={s.lkrPerPoint} onChange={(e) => setS('lkrPerPoint', e.target.value)} /></Field>
          <Field label="Welcome bonus"><input className="input" type="number" min="0" value={s.welcomeBonus} onChange={(e) => setS('welcomeBonus', e.target.value)} /></Field>
          <Field label="Birthday bonus"><input className="input" type="number" min="0" value={s.birthdayBonus} onChange={(e) => setS('birthdayBonus', e.target.value)} /></Field>
          <Field label="Points per check-in"><input className="input" type="number" min="0" value={s.checkinPoints} onChange={(e) => setS('checkinPoints', e.target.value)} /></Field>
          <Field label="Hours between check-ins"><input className="input" type="number" min="0" value={s.checkinCooldownHours} onChange={(e) => setS('checkinCooldownHours', e.target.value)} /></Field>
          <Field label="Points expire after (days)"><input className="input" type="number" min="1" value={s.expiryDays} onChange={(e) => setS('expiryDays', e.target.value)} /></Field>
        </div>
        <div className="row between card" style={{ padding: 12 }}>
          <div><div style={{ fontWeight: 600 }}>Lucky Spin</div><div className="small muted">Each QR check-in gives a spin worth 5 to 100 points</div></div>
          <Switch checked={s.luckySpin} onChange={(v) => setS('luckySpin', v)} label="Lucky Spin" />
        </div>
      </Section>

      <Section title="Tiers" desc="Members move up automatically by lifetime points. Higher tiers earn more points per purchase.">
        {form.tiers.map((t, i) => (
          <div key={i} className="row" style={{ alignItems: 'flex-end' }}>
            <i className="dot" style={{ background: tierColor(form.tiers, t.name), marginBottom: 16 }} />
            <Field label="Name"><input className="input" value={t.name} onChange={(e) => setTier(i, 'name', e.target.value)} /></Field>
            <Field label="From lifetime points"><input className="input" type="number" min="0" value={t.minPoints} disabled={i === 0} onChange={(e) => setTier(i, 'minPoints', e.target.value)} /></Field>
            <Field label="Multiplier"><input className="input" type="number" step="0.05" min="1" max="5" value={t.multiplier} onChange={(e) => setTier(i, 'multiplier', e.target.value)} /></Field>
            <button className="btn sm ghost" disabled={form.tiers.length <= 1 || i === 0} style={{ marginBottom: 4 }}
              onClick={() => setForm((f) => ({ ...f, tiers: f.tiers.filter((_, j) => j !== i) }))} aria-label="Remove tier"><X size={16} /></button>
          </div>
        ))}
        <div>
          <button className="btn sm" disabled={form.tiers.length >= 6} onClick={() => {
            const last = form.tiers[form.tiers.length - 1];
            setForm((f) => ({ ...f, tiers: [...f.tiers, { name: 'New tier', minPoints: Number(last.minPoints) * 2 || 1000, multiplier: Math.min(5, Number(last.multiplier) + 0.25) }] }));
          }}>+ Add tier</button>
        </div>
      </Section>

      <StaffSection limits={tenant.limits} />

      <Section title="Daily jobs" desc="These run automatically every night at 00:05. Run them now to see points expire and birthday bonuses arrive.">
        <div><button className="btn" onClick={runJobs} disabled={jobs === 'running'}>{jobs === 'running' ? 'Running…' : <><Play size={15} /> Run expiry & birthday jobs now</>}</button></div>
        {jobs && jobs !== 'running' && (
          <div className="info-box small">
            Expired {jobs.expired.points} points from {jobs.expired.customers} member(s) · warned {jobs.warned.customers} member(s) about expiring points ·
            {' '}{jobs.birthdays.customers} birthday bonus(es) · campaigns started {jobs.campaigns.started}, ended {jobs.campaigns.ended} ({jobs.ms} ms)
          </div>
        )}
      </Section>
    </div>
  );
}
