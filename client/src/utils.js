export const fmt = (n) => Number(n || 0).toLocaleString('en-US');

// Amounts are stored in minor units (cents), the way Polar sends them
export const money = (cents, currency = 'lkr') =>
  currency.toLowerCase() === 'lkr'
    ? `LKR ${((cents || 0) / 100).toLocaleString('en-US')}`
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format((cents || 0) / 100);

export const lkr = (n) => `LKR ${Number(n || 0).toLocaleString('en-US')}`;

export const date = (d) =>
  d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const dateTime = (d) =>
  d
    ? new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';

export function timeAgo(d) {
  const s = Math.floor((Date.now() - new Date(d).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  return date(d);
}

// Formats a phone number while typing: 0771234567 -> 077 123 4567
export function formatPhoneInput(v) {
  const s = String(v);
  if (s.startsWith('+')) {
    const d = s.slice(1).replace(/\D/g, '').slice(0, 15);
    if (d.startsWith('94')) return `+94 ${d.slice(2, 4)} ${d.slice(4, 7)} ${d.slice(7, 11)}`.trim().replace(/\s+/g, ' ');
    return `+${d}`;
  }
  const d = s.replace(/\D/g, '').slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)} ${d.slice(3)}`;
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
}

// +94771234567 -> 077 123 4567
export function displayPhone(p) {
  if (!p) return '';
  if (p.startsWith('+94') && p.length === 12) return `0${p.slice(3, 5)} ${p.slice(5, 8)} ${p.slice(8)}`;
  return p;
}

export const TX_LABEL = {
  purchase: 'Purchase',
  checkin: 'QR check-in',
  welcome: 'Welcome bonus',
  birthday: 'Birthday bonus',
  campaign: 'Campaign bonus',
  spin: 'Lucky Spin',
  adjust: 'Adjustment',
  reverse: 'Redemption cancelled',
};

export function txLabel(t) {
  if (t.type === 'redeem') return `Redeemed ${t.note || 'reward'}`;
  if (t.type === 'expire') return 'Points expired';
  if (t.type === 'adjust') return t.note || 'Adjustment';
  return TX_LABEL[t.source] || 'Points';
}

export const TIER_COLORS = ['#a1a1aa', '#eab308', '#e4e4e7', '#fde68a', '#ca8a04', '#71717a'];

export function tierColor(tiers, name) {
  const i = (tiers || []).findIndex((t) => t.name === name);
  return TIER_COLORS[i < 0 ? 0 : i % TIER_COLORS.length];
}
