import { Code2, X } from 'lucide-react';
import { useState } from 'react';

// Shows the exact MongoDB pipeline a panel ran, with the stage names picked out.
export function PipelineCode({ code }) {
  const parts = code.split(/("\$[A-Za-z]+"|ObjectId\("[^"]*"\)|ISODate\("[^"]*"\))/g);
  return (
    <pre className="pipeline-code">
      {parts.map((p, i) => {
        if (/^"\$[A-Za-z]+"$/.test(p)) return <span key={i} className="pl-stage">{p}</span>;
        if (/^(ObjectId|ISODate)\(/.test(p)) return <span key={i} className="pl-value">{p}</span>;
        return p;
      })}
    </pre>
  );
}

// Lists the stages of a pipeline as small chips (top-level stages only)
export function stageNames(code) {
  try {
    const parsed = JSON.parse(code.replace(/ObjectId\("[^"]*"\)|ISODate\("[^"]*"\)/g, 'null'));
    return parsed.map((s) => Object.keys(s)[0]);
  } catch {
    return [];
  }
}

// A card whose header has a "Pipeline" button that reveals the query behind it
export function PipelinePanel({ title, sub, code, extra, className = '', children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={`card pipeline-panel ${className}`}>
      <div className="card-head">
        <div>
          <h2>{title}</h2>
          {sub && <div className="small faint">{sub}</div>}
        </div>
        <div className="row-gap">
          {extra}
          {code && (
            <button type="button" className={`btn sm ghost pipeline-btn ${open ? 'on' : ''}`} onClick={() => setOpen((o) => !o)}>
              {open ? <X size={14} /> : <Code2 size={14} />} {open ? 'Hide' : 'Pipeline'}
            </button>
          )}
        </div>
      </div>
      {open && (
        <div className="pipeline-pop">
          <div className="pipeline-stages">
            {stageNames(code).map((st, i) => (
              <span key={i} className="pl-chip"><b>{i + 1}</b>{st}</span>
            ))}
          </div>
          <PipelineCode code={code} />
        </div>
      )}
      {children}
    </div>
  );
}
