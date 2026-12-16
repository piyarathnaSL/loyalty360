import { Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';
import { ICON_NAMES } from '../components/Icon.jsx';
import RewardGlyph from '../components/RewardGlyph.jsx';
import { ErrorBox, Field, IconBox, Loading, Modal, Switch, useLoader } from '../components/ui.jsx';
import { fmt } from '../utils.js';
import { useConfirm } from '../components/Confirm.jsx';


function RewardForm({ initial, tiers, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: initial?.name || '',
    description: initial?.description || '',
    icon: initial?.icon || 'gift',
    pointsCost: initial?.pointsCost ?? '',
    stock: initial?.stock ?? '',
    minTier: initial?.minTier || '',
    active: initial?.active ?? true,
  });
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const body = { ...form, pointsCost: Number(form.pointsCost), stock: form.stock === '' ? null : Number(form.stock), minTier: form.minTier || null };
    try {
      const saved = initial
        ? await api(`/rewards/${initial._id}`, { method: 'PATCH', body })
        : await api('/rewards', { method: 'POST', body });
      onSaved(saved);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <Modal title={initial ? 'Edit reward' : 'New reward'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <ErrorBox error={error} />
        <Field label="Icon">
          <div className="icon-pick">
            {ICON_NAMES.map((i) => (
              <button type="button" key={i} title={i} className={form.icon === i ? 'on' : ''} onClick={() => setForm({ ...form, icon: i })}><RewardGlyph name={i} size={26} /></button>
            ))}
          </div>
        </Field>
        <Field label="Reward name">
          <input className="input" required value={form.name} onChange={set('name')} placeholder="e.g. Free Coffee" />
        </Field>
        <Field label="Description (optional)">
          <input className="input" value={form.description} onChange={set('description')} />
        </Field>
        <div className="grid g3">
          <Field label="Points cost">
            <input className="input" type="number" min="1" required value={form.pointsCost} onChange={set('pointsCost')} />
          </Field>
          <Field label="Stock" hint="Empty = unlimited">
            <input className="input" type="number" min="0" value={form.stock} onChange={set('stock')} />
          </Field>
          <Field label="Minimum tier">
            <select className="input" value={form.minTier} onChange={set('minTier')}>
              <option value="">Everyone</option>
              {tiers.map((t) => <option key={t.name}>{t.name}</option>)}
            </select>
          </Field>
        </div>
        <div className="row between card" style={{ padding: 12 }}>
          <div><div style={{ fontWeight: 600 }}>Active</div><div className="small muted">Inactive rewards are hidden from customers</div></div>
          <Switch checked={form.active} onChange={(v) => setForm({ ...form, active: v })} label="Active" />
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary">Save reward</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Rewards() {
  const { tenant, user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const [rewards, setRewards] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null);

  const load = () => api('/rewards').then(setRewards).catch(setError);
  useEffect(() => { load(); }, []);

  const toggle = async (r, active) => {
    setRewards((rs) => rs.map((x) => (x._id === r._id ? { ...x, active } : x)));
    try {
      await api(`/rewards/${r._id}`, { method: 'PATCH', body: { active } });
    } catch (err) {
      toast(err.message, 'error');
      load();
    }
  };

  const remove = async (r) => {
    if (!(await confirm({ title: `Delete "${r.name}"?`, message: 'Past redemptions stay in the history.', confirmLabel: 'Delete reward', tone: 'danger' }))) return;
    try {
      await api(`/rewards/${r._id}`, { method: 'DELETE' });
      toast('Reward deleted');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const loading = useLoader(!rewards);
  return (
    <div className="stack-lg">
      <div className="page-head">
        <div><h1>Rewards</h1><p className="muted">What members can spend their points on.</p></div>
        <button className="btn primary" onClick={() => setEditing('new')}><Plus size={16} /> New reward</button>
      </div>
      <ErrorBox error={error} />
      {loading ? <Loading state={loading} /> : (
        <div className="grid g3">
          {rewards.map((r) => (
            <div key={r._id} className="card stack" style={{ opacity: r.active ? 1 : 0.6 }}>
              <div className="row between">
                <div className="row">
                  <IconBox name={r.icon} size={46} />
                  <div>
                    <h3>{r.name}</h3>
                    <div className="small muted">{r.description || ' '}</div>
                  </div>
                </div>
                <Switch checked={r.active} onChange={(v) => toggle(r, v)} label="Active" />
              </div>
              <div className="row wrap">
                <span className="badge violet">{fmt(r.pointsCost)} pts</span>
                <span className={`badge ${r.stock === 0 ? 'red' : 'gray'}`}>{r.stock == null ? 'Unlimited stock' : `${r.stock} in stock`}</span>
                {r.minTier && <span className="badge amber">{r.minTier}+ only</span>}
                <span className="badge cyan">{r.redeemedCount} redeemed</span>
              </div>
              <div className="row">
                <button className="btn sm" onClick={() => setEditing(r)}>Edit</button>
                {user.role === 'owner' && <button className="btn sm ghost" onClick={() => remove(r)}>Delete</button>}
              </div>
            </div>
          ))}
          {!rewards.length && <div className="card empty span2">No rewards yet. Create your first one!</div>}
        </div>
      )}
      {editing && (
        <RewardForm initial={editing === 'new' ? null : editing} tiers={tenant.tiers} onClose={() => setEditing(null)}
          onSaved={() => { toast('Reward saved'); setEditing(null); load(); }} />
      )}
    </div>
  );
}
