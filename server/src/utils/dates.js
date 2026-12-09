import { config } from '../config.js';

// Date parts in Sri Lanka time, so jobs and charts match the business's day.
export function localParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: config.timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return { year: get('year'), month: get('month'), day: get('day') };
}

export function localDateKey(date = new Date()) {
  const { year, month, day } = localParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export const monthKey = (date = new Date()) => localDateKey(date).slice(0, 7);

export const daysFromNow = (days) => new Date(Date.now() + days * 864e5);
