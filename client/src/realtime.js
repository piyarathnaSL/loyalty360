// Live updates pushed by the server from a MongoDB change stream (Server-Sent Events).
// EventSource cannot send headers, so the login token goes in the query string.
import { useEffect, useRef, useState } from 'react';
import { getToken } from './api.js';

export function useRealtime(onTx) {
  const [connected, setConnected] = useState(false);
  const handler = useRef(onTx);
  handler.current = onTx;

  useEffect(() => {
    const token = getToken();
    if (!token || typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`/api/realtime/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener('hello', () => setConnected(true));
    es.addEventListener('tx', (e) => {
      try {
        handler.current?.(JSON.parse(e.data));
      } catch { /* ignore a bad message */ }
    });
    es.onerror = () => setConnected(false); // EventSource reconnects by itself
    es.onopen = () => setConnected(true);
    return () => es.close();
  }, []);

  return connected;
}
