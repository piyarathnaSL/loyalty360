import { AlertTriangle, Check, HelpCircle, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

// Styled replacement for window.confirm(). Usage:
//   const confirm = useConfirm();
//   if (!(await confirm({ title, message, confirmLabel, tone: 'danger' }))) return;
// tone: 'gold' (default, positive action) or 'danger' (destructive). `body` adds custom content.
const ConfirmContext = createContext(async () => false);

export function ConfirmProvider({ children }) {
  const [req, setReq] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const resolver = useRef(null);
  const okBtn = useRef(null);

  const confirm = useCallback((opts) => new Promise((resolve) => {
    resolver.current = resolve;
    setLeaving(false);
    setReq(typeof opts === 'string' ? { message: opts } : opts);
  }), []);

  const close = useCallback((answer) => {
    setLeaving(true);
    setTimeout(() => {
      setReq(null);
      resolver.current?.(answer);
      resolver.current = null;
    }, 160);
  }, []);

  useEffect(() => {
    if (!req) return undefined;
    okBtn.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') close(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [req, close]);

  const tone = req?.tone || 'gold';
  const Icon = req?.icon || (tone === 'danger' ? AlertTriangle : HelpCircle);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {req && (
        <div className={`cfm-backdrop ${leaving ? 'out' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && close(false)}>
          <div className={`cfm ${tone}`} role="alertdialog" aria-modal="true" aria-labelledby="cfm-title">
            <button type="button" className="cfm-x" onClick={() => close(false)} aria-label="Close"><X size={16} /></button>
            <div className="cfm-orb"><Icon size={24} strokeWidth={2} /></div>
            <h3 id="cfm-title">{req.title || 'Are you sure?'}</h3>
            {req.message && <p className="cfm-msg">{req.message}</p>}
            {req.body && <div className="cfm-body">{req.body}</div>}
            <div className="cfm-actions">
              <button type="button" className="btn" onClick={() => close(false)}>{req.cancelLabel || 'Cancel'}</button>
              <button type="button" ref={okBtn} className={`btn ${tone === 'danger' ? 'cfm-danger' : 'gold'}`} onClick={() => close(true)}>
                <Check size={15} /> {req.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export const useConfirm = () => useContext(ConfirmContext);
