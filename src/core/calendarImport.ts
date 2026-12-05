import { t } from '../i18n';
import type { ScheduleEvent } from './types';

export type CalendarDraft = Pick<ScheduleEvent, 'title' | 'date' | 'time' | 'endTime' | 'place' | 'memo'> & { calendarKey: string };
type Property = { value: string; params: string };

function unescapeText(value: string) {
  return value.replace(/\\([nN,;\\])/g, (_, escape: string) => /n/i.test(escape) ? '\n' : escape).trim();
}

function clockParts(date: Date, timeZone?: string) {
  const format = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  return Object.fromEntries(format.formatToParts(date).map(({ type, value }) => [type, value]));
}

function calendarDate(property: Property) {
  const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(property.value.trim());
  if (!match) return;
  const [, y, m, d, hh, mm, ss = '00', utc] = match;
  const date = y + '-' + m + '-' + d;
  const day = new Date(date + 'T00:00:00Z');
  if (!Number.isFinite(day.valueOf()) || day.toISOString().slice(0, 10) !== date) return;
  if (!hh || !mm) return { date };
  if (+hh > 23 || +mm > 59 || +ss > 59) return;
  const timeZone = /(?:^|;)TZID=(?:"([^"]+)"|([^;]+))/i.exec(property.params)?.slice(1).find(Boolean);
  if (!utc && !timeZone) return { date, time: hh + ':' + mm };
  const wall = Date.parse(date + 'T' + hh + ':' + mm + ':' + ss + 'Z');
  let instant = wall;
  if (!utc && timeZone) {
    for (let iteration = 0; iteration < 3; iteration++) {
      const parts = clockParts(new Date(instant), timeZone);
      const shown = Date.parse(parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute + ':' + parts.second + 'Z');
      if (shown === wall) break;
      instant += wall - shown;
    }
    const parts = clockParts(new Date(instant), timeZone);
    if (parts.year + '-' + parts.month + '-' + parts.day !== date || parts.hour !== hh || parts.minute !== mm) return;
  }
  const parts = clockParts(new Date(instant));
  return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute };
}

function draftOf(fields: Map<string, Property>): CalendarDraft | undefined {
  if (['RRULE', 'RDATE', 'EXDATE', 'RECURRENCE-ID'].some((key) => fields.has(key))) return;
  if (fields.get('STATUS')?.value.toUpperCase() === 'CANCELLED') return;
  const start = fields.get('DTSTART');
  if (!start) return;
  const from = calendarDate(start);
  if (!from) return;
  const end = fields.get('DTEND');
  const to = end && calendarDate(end);
  if (end && !to) return;
  const title = unescapeText(fields.get('SUMMARY')?.value ?? '') || t('タイトルなしの予定');
  const place = unescapeText(fields.get('LOCATION')?.value ?? '');
  const description = unescapeText(fields.get('DESCRIPTION')?.value ?? '');
  const multiDay = to && (from.time ? from.date !== to.date
    : Date.parse(to.date) - Date.parse(from.date) > 86_400_000);
  const endNote = multiDay && to && t(from.time ? '終了：{dateTime}' : '終日の終了日（この日は含まない）：{dateTime}', {
    dateTime: [to.date, to.time].filter(Boolean).join(' '),
  });
  const calendarKey = fields.get('UID')?.value.trim() || JSON.stringify([title, start.value, start.params, place]);
  return {
    ...from, title, calendarKey,
    ...(from.time && to?.date === from.date && to.time && to.time > from.time ? { endTime: to.time } : {}),
    ...(place ? { place } : {}),
    ...((description || endNote) ? { memo: [description, endNote].filter(Boolean).join('\n\n') } : {}),
  };
}

export function readCalendar(text: string) {
  const lines = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  if (!lines.some((line) => line.trim().toUpperCase() === 'BEGIN:VCALENDAR')) throw new Error('Invalid calendar');
  const drafts = new Map<string, CalendarDraft>();
  let skipped = 0;
  let fields: Map<string, Property> | undefined;
  let depth = 0;
  for (const line of lines) {
    const marker = line.trim().toUpperCase();
    if (marker === 'BEGIN:VEVENT') { fields = new Map(); depth = 0; continue; }
    if (!fields) continue;
    if (marker === 'END:VEVENT') {
      let entry: CalendarDraft | undefined;
      try { entry = draftOf(fields); } catch (error) { if (!(error instanceof RangeError)) throw error; }
      if (entry) drafts.set(entry.calendarKey, entry);
      else skipped++;
      fields = undefined;
      continue;
    }
    if (marker.startsWith('BEGIN:')) { depth++; continue; }
    if (marker.startsWith('END:')) { depth--; continue; }
    if (depth) continue;
    const match = /^([A-Z-]+)((?:;(?:"[^"]*"|[^":])*)?):(.*)$/i.exec(line);
    if (match) fields.set(match[1].toUpperCase(), { params: match[2], value: match[3] });
  }
  if (fields) skipped++;
  return { drafts: [...drafts.values()].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '')), skipped };
}
