import { Calendar, Megaphone, Plus } from 'lucide-react';
import CampaignBadge from '../components/CampaignBadge.jsx';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { ErrorBox, Field, Loading, Modal, Seg, useLoader } from '../components/ui.jsx';
import { dateTime, fmt } from '../utils.js';
import { useConfirm } from '../components/Confirm.jsx';

const STATUS = {
  active: ['green', 'Active'],
  scheduled: ['cyan', 'Scheduled'],
  paused: ['amber', 'Paused'],
  ended: ['gray', 'Ended'],
};
const MULTS = [1.5, 2, 2.5, 3, 4, 5];

const localInput = (d) => {
  const x = new Date(d);
  x.setMinutes(x.getMinutes() - x.getTimezoneOffset());
  return x.toISOString().slice(0, 16);
};

function CampaignForm({ tiers, onClose, onSaved }) {
  const [form, setForm] = useState({
    type: 'multiplier', name: '', multiplier: 2, bonusPoints: 100, targetTier: '', message: '',
    startNow: true, startsAt: localInput(Date.now() + 3600e3), endsAt: localInput(Date.now() + 7 * 864e5),
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = {
        type: form.type, name: form.name, message: form.message, targetTier: form.targetTier || null,
        startsAt: form.startNow ? new Date().toISOString() : new Date(form.startsAt).toISOString(),
        ...(form.type === 'multiplier'
          ? { multiplier: Number(form.multiplier), endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null }
          : { bonusPoints: Number(form.bonusPoints) }),
      };
      onSaved(await api('/campaigns', { method: 'POST', body }));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <Modal title="New campaign" onClose={onClose} wide>
      <form className="stack" onSubmit={submit}>
        <ErrorBox error={error} />
        <Seg value={form.type} onChange={(type) => setForm({ ...form, type })}
          options={[{ value: 'multiplier', label: 'Points multiplier' }, { value: 'bonus', label: 'One-time bonus drop' }]} />
        <Field label="Campaign name">
          <input className="input" required value={form.name} onChange={set('name')}
            placeholder={form.type === 'multiplier' ? 'e.g. Double Points Weekend' : 'e.g. Thank You Bonus'} />
        </Field>
        {form.type === 'multiplier' ? (
          <Field label="Multiplier" hint="Stacks with the member's tier multiplier">
            <div className="icon-pick">
              {MULTS.map((m) => (
                <button type="button" key={m} style={{ width: 54, fontSize: 14, fontWeight: 800, color: 'var(--text)' }}
                  className={Number(form.multiplier) === m ? 'on' : ''} onClick={() => setForm({ ...form, multiplier: m })}>{m}×</button>
              ))}
            </div>
          </Field>
        ) : (
          <Field label="Bonus points per member" hint="Given once to every targeted member when the campaign starts">
            <input className="input" type="number" min="1" required value={form.bonusPoints} onChange={set('bonusPoints')} />
          </Field>
        )}
        <Field label="Who gets it">
          <select className="input" value={form.targetTier} onChange={set('targetTier')}>
            <option value="">All members</option>
            {tiers.map((t) => <option key={t.name} value={t.name}>{t.name} members only</option>)}
          </select>
        </Field>
        <div className="grid g2">
          <Field label="Starts">
            <select className="input" value={form.startNow ? 'now' : 'later'} onChange={(e) => setForm({ ...form, startNow: e.target.value === 'now' })}>
              <option value="now">Right now</option>
              <option value="later">Schedule for later</option>
            </select>
            {!form.startNow && <input className="input" type="datetime-local" value={form.startsAt} onChange={set('startsAt')} style={{ marginTop: 6 }} />}
          </Field>
          {form.type === 'multiplier' && (
            <Field label="Ends" hint="Leave empty to run until you stop it">
              <input className="input" type="datetime-local" value={form.endsAt} onChange={set('endsAt')} />
            </Field>
          )}
        </div>
        <Field label="Announcement message (optional)" hint="Sent by WhatsApp/SMS when you press Announce. A default text is used if empty.">
          <textarea className="input" value={form.message} onChange={set('message')} maxLength={300} />
        </Field>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Creating…' : 'Create campaign'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Campaigns() {
  const { tenant, user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState(null);
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(params.get('new') === '1');

  const load = () => api('/campaigns').then(setList).catch(setError);
  useEffect(() => { load(); }, []);

  const act = async (c, action, msg) => {
    try {
      const r = await api(`/campaigns/${c._id}/${action}`, { method: 'POST' });
      toast(action === 'announce' ? `Sent to ${r.sent} of ${r.total} members` : msg);
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };
  const remove = async (c) => {
    if (!(await confirm({ title: `Delete "${c.name}"?`, message: 'Points already given stay with members.', confirmLabel: 'Delete campaign', tone: 'danger' }))) return;
    try {
      await api(`/campaigns/${c._id}`, { method: 'DELETE' });
      toast('Campaign deleted');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const loading = useLoader(!list);
  return (
    <div className="stack-lg">
      <div className="page-head">
        <div><h1>Campaigns</h1><p className="muted">Points multipliers and bonus drops to bring members back.</p></div>
        <button className="btn primary" onClick={() => setCreating(true)}><Plus size={16} /> New campaign</button>
      </div>
      <ErrorBox error={error} />
      {loading ? <Loading state={loading} /> : (
        <div className="grid g2">
          {list.map((c) => {
            const [color, label] = STATUS[c.status];
            return (
              <div key={c._id} className="card stack">
                <div className="row between">
                  <div className="row">
                    <CampaignBadge campaign={c} />
                    <div>
                      <h3>{c.name}</h3>
                      <div className="small muted">{c.type === 'bonus' ? `${fmt(c.bonusPoints)} bonus points` : `${c.multiplier}× points on purchases`} · {c.targetTier ? `${c.targetTier} only` : 'All members'}</div>
                    </div>
                  </div>
                  <span className={`badge ${color}`}>{label}</span>
                </div>
                <div className="small muted" style={{ fontStyle: 'italic' }}>“{c.text}”</div>
                <div className="row wrap small muted">
                  <span className="row" style={{ gap: 5 }}><Calendar size={13} /> {dateTime(c.startsAt)}{c.endsAt ? ` to ${dateTime(c.endsAt)}` : c.type === 'multiplier' ? ', no end date' : ''}</span>
                  <span>· {fmt(c.pointsGiven)} pts given{c.type === 'bonus' && c.bonusDelivered ? ` to ${c.deliveredCount}` : ''}</span>
                  {c.announcedAt && <span>· announced {dateTime(c.announcedAt)}</span>}
                </div>
                <div className="row wrap">
                  {c.status === 'active' && c.type === 'multiplier' && <button className="btn sm" onClick={() => act(c, 'pause', 'Campaign paused')}>Pause</button>}
                  {c.status === 'paused' && <button className="btn sm" onClick={() => act(c, 'resume', 'Campaign resumed')}>Resume</button>}
                  {c.status !== 'ended' && <button className="btn sm" onClick={() => act(c, 'announce')}><Megaphone size={14} /> Announce</button>}
                  {user.role === 'owner' && <button className="btn sm ghost" onClick={() => remove(c)}>Delete</button>}
                </div>
              </div>
            );
          })}
          {!list.length && <div className="card empty span2">No campaigns yet.</div>}
        </div>
      )}
      {creating && (
        <CampaignForm tiers={tenant.tiers} onClose={() => { setCreating(false); setParams({}); }}
          onSaved={(c) => {
            toast(c.type === 'bonus' && c.bonusDelivered ? `Bonus sent to ${c.deliveredCount} members` : 'Campaign created');
            setCreating(false);
            setParams({});
            load();
          }} />
      )}
    </div>
  );
}
