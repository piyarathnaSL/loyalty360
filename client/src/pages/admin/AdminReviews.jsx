import { Eye, EyeOff, Lock, MessageSquareHeart, Star, Users } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { PipelinePanel } from '../../components/PipelineView.jsx';
import { useToast } from '../../components/Toast.jsx';
import { ErrorBox, Loading, Logo, Seg, useLoader } from '../../components/ui.jsx';
import { RATING_WORDS, Stars } from '../Feedback.jsx';
import { date, fmt } from '../../utils.js';

// The same pipeline the server runs (routes/admin.js REVIEWS_PIPELINE)
const PIPELINE = `[
  { "$facet": {
      "summary": [
        { "$group": { "_id": null, "count": { "$sum": 1 }, "average": { "$avg": "$rating" },
                      "publicOk": { "$sum": { "$cond": ["$publicOk", 1, 0] } },
                      "featured": { "$sum": { "$cond": ["$featured", 1, 0] } } } }
      ],
      "stars": [
        { "$group": { "_id": "$rating", "count": { "$sum": 1 } } },
        { "$sort": { "_id": -1 } }
      ],
      "items": [
        { "$sort": { "updatedAt": -1 } },
        { "$limit": 200 },
        { "$lookup": { "from": "tenants", "localField": "tenantId", "foreignField": "_id", "as": "tenant" } },
        { "$lookup": { "from": "users", "localField": "userId", "foreignField": "_id", "as": "user" } },
        { "$set": { "tenant": { "$first": "$tenant" }, "user": { "$first": "$user" } } }
      ]
  } }
]`;

function Tile({ icon: Icon, label, value, sub }) {
  return (
    <div className="card rv-tile">
      <div className="rv-tile-ico"><Icon size={18} /></div>
      <div className="small muted">{label}</div>
      <div className="rv-tile-val num">{value}</div>
      {sub && <div className="small faint">{sub}</div>}
    </div>
  );
}

export default function AdminReviews() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    api('/admin/reviews').then(setData).catch(setError);
  }, []);
  useEffect(load, [load]);

  const loading = useLoader(!data);
  if (error && !data) return <ErrorBox error={error} />;
  if (loading) return <Loading state={loading} />;

  const { summary, stars, items } = data;
  const maxStar = Math.max(1, ...stars.map((s) => s.count));
  const shown = items.filter((r) => (filter === 'public' ? r.publicOk : filter === 'featured' ? r.featured : filter === 'low' ? r.rating <= 3 : true));

  const toggle = async (r) => {
    setBusyId(r._id);
    try {
      await api(`/admin/reviews/${r._id}`, { method: 'PATCH', body: { featured: !r.featured } });
      toast(r.featured ? 'Removed from the website' : 'Now shown on the login page');
      load();
    } catch (err) {
      toast(err.message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <div className="eyebrow">Product feedback</div>
          <h1>Reviews</h1>
          <p className="muted">What business owners say about Loyalty360. Feature the ones they allowed you to share.</p>
        </div>
      </div>

      <div className="rv-tiles">
        <Tile icon={Star} label="Average rating" value={summary.average ? summary.average.toFixed(1) : '-'} sub={summary.average ? <Stars value={Math.round(summary.average)} size={13} /> : 'No reviews yet'} />
        <Tile icon={MessageSquareHeart} label="Reviews" value={fmt(summary.count)} sub="one per business" />
        <Tile icon={Users} label="Allowed to share" value={fmt(summary.publicOk)} sub={summary.count ? `${Math.round((summary.publicOk / summary.count) * 100)}% of reviews` : ' '} />
        <Tile icon={Eye} label="On the website" value={fmt(summary.featured)} sub="shown on the login page" />
      </div>

      <div className="rv-admin-grid">
        <PipelinePanel title="Star distribution" sub="One $facet aggregation: summary, stars and the list" code={PIPELINE}>
          <div className="rv-dist">
            {stars.map((s) => (
              <div key={s.rating} className="rv-dist-row">
                <span className="rv-dist-label">{s.rating} <Star size={12} className="on" /></span>
                <div className="rv-dist-bar"><div style={{ width: `${(s.count / maxStar) * 100}%` }} /></div>
                <b className="num">{s.count}</b>
              </div>
            ))}
          </div>
        </PipelinePanel>

        <div className="card">
          <div className="card-head">
            <h2>All reviews</h2>
            <Seg value={filter} onChange={setFilter} options={[
              { value: 'all', label: 'All' },
              { value: 'public', label: 'Shareable' },
              { value: 'featured', label: 'On website' },
              { value: 'low', label: '3 stars or less' },
            ]} />
          </div>
          {shown.length === 0 ? (
            <div className="rv-empty">
              <MessageSquareHeart size={28} />
              <b>{items.length ? 'No reviews match this filter' : 'No reviews yet'}</b>
              <span className="small faint">Business owners can leave one from Feedback in their sidebar.</span>
            </div>
          ) : (
            <div className="rv-list">
              {shown.map((r) => (
                <article key={r._id} className={`rv-item ${r.featured ? 'featured' : ''}`}>
                  <div className="rv-item-head">
                    <Logo branding={r.tenant?.branding} size={38} />
                    <div className="grow">
                      <b>{r.tenant?.name || 'Deleted business'}</b>
                      <div className="small faint">{r.user?.name || 'Unknown'} · {r.tenant?.plan || '-'} plan · {date(r.updatedAt)}</div>
                    </div>
                    <div className="rv-item-rating">
                      <Stars value={r.rating} size={15} />
                      <span className="small faint">{RATING_WORDS[r.rating]}</span>
                    </div>
                  </div>
                  {r.liked && <div className="rv-item-text"><span className="rv-label">Liked</span><p>{r.liked}</p></div>}
                  {r.missing && <div className="rv-item-text"><span className="rv-label miss">Missing or confusing</span><p>{r.missing}</p></div>}
                  <div className="rv-item-foot">
                    {r.publicOk ? (
                      <button type="button" className={`btn sm ${r.featured ? '' : 'gold'}`} disabled={busyId === r._id} onClick={() => toggle(r)}>
                        {r.featured ? <><EyeOff size={14} /> Hide from website</> : <><Eye size={14} /> Show on website</>}
                      </button>
                    ) : (
                      <span className="badge gray"><Lock size={12} /> Private: owner did not allow sharing</span>
                    )}
                    {r.featured && <span className="badge amber">On the login page</span>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
