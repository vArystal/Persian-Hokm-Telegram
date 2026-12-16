/** Civil Solar Hijri dates, computed in Iran, never guessed Gregorian anniversaries.
 * ICU's Persian calendar handles leap Esfand and Nowruz year boundaries.
 * Chaharshanbe Suri is the Tuesday preceding the final Wednesday of Esfand.
 */
const DAY = 86_400_000;
const formatter = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', { timeZone: 'Asia/Tehran', year: 'numeric', month: 'numeric', day: 'numeric' });
export function iranDate(now = new Date()) {
  const parts = formatter.formatToParts(now);
  const n = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return { year: n('year'), month: n('month'), day: n('day') };
}
const years = new Map<number, Map<string, Date>>();
export function iranMidnight(year: number, month: number, day: number): Date {
  if (!years.has(year)) {
    const dates = new Map<string, Date>();
    // This search covers both Gregorian years occupied by a Solar Hijri year.
    for (let t = Date.UTC(year + 621, 2, 15, 20, 30); t < Date.UTC(year + 622, 3, 1); t += DAY) {
      const d = new Date(t), p = iranDate(d);
      if (p.year === year) dates.set(`${p.month}/${p.day}`, d);
    }
    years.set(year, dates);
  }
  const value = years.get(year)!.get(`${month}/${day}`);
  if (!value) throw new Error(`Invalid Iranian date: ${year}/${month}/${day}`);
  return new Date(value);
}
/**
 * Solar Hijri week-of-year for season naming. Week 1 starts on 1 Farvardin;
 * weeks are plain 7-day blocks from there (not Gregorian ISO weeks), so the
 * label a player sees always matches the Persian calendar.
 */
export function iranWeekOfYear(now = new Date()): { year: number; week: number } {
  const { year } = iranDate(now);
  const yearStart = iranMidnight(year, 1, 1);
  const days = Math.floor((now.getTime() - yearStart.getTime()) / DAY);
  return { year, week: Math.max(1, Math.floor(days / 7) + 1) };
}

const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
/** Latin digits → Persian digits for user-facing Persian labels. */
export function faDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => FA_DIGITS[Number(digit)]);
}

export const FESTIVALS = [
  { key: 'nowruz', name: 'نوروز', title: 'جام هفت‌سین', subtitle: 'بهار تازه، دست تازه؛ کنار سفره‌ی هفت‌سین رقابت کن.', motif: 'هفت‌سین و شکوفه', dateRule: '۱ تا ۱۲ فروردین', month: 1, day: 1, duration: 12 },
  { key: 'sizdah', name: 'سیزده‌به‌در', title: 'جام باغ ایرانی', subtitle: 'یک روز زیر آسمان بهار؛ سبزه، باغ و رفاقت.', motif: 'سبزه و باغ', dateRule: '۱۳ فروردین', month: 1, day: 13, duration: 1 },
  { key: 'tirgan', name: 'تیرگان', title: 'جام آب و آرش', subtitle: 'آبیِ تابستان، موج‌های روشن و یاد آرش کمانگیر.', motif: 'آب و کمان آرش', dateRule: '۱۳ تیر', month: 4, day: 13, duration: 1 },
  { key: 'yalda', name: 'یلدا', title: 'جام پادشاهی یلدا', subtitle: 'بلندترین شب، گرم‌ترین رقابت؛ انار، حافظ و حکم.', motif: 'انار و هندوانه', dateRule: '۳۰ آذر، شب ورود به دی', month: 9, day: 30, duration: 1 },
  { key: 'sadeh', name: 'جشن سده', title: 'جام آتش سده', subtitle: 'گرمای آتش در دل زمستان؛ حلقه‌ای از نور و رقابت.', motif: 'آتش و حلقه‌ی نور', dateRule: '۱۰ بهمن', month: 11, day: 10, duration: 1 },
  { key: 'chaharshanbe', name: 'چهارشنبه‌سوری', title: 'جام سرخی آتش', subtitle: 'زردی من از تو، سرخی تو از من؛ آخرین سه‌شنبه‌ی جشن سال.', motif: 'جرقه و آتش', dateRule: 'سه‌شنبه‌شب پیش از آخرین چهارشنبه‌ی اسفند', month: 12, day: 1, duration: 1 },
] as const;
export type Festival = { key: string; name: string; title: string; subtitle: string; motif: string; dateRule: string; year: number; startsAt: string; endsAt: string; status: string };
export function festivalsForYear(year: number, now = new Date()): Festival[] {
  return FESTIVALS.map(f => {
    let start = iranMidnight(year, f.month, f.day);
    if (f.key === 'chaharshanbe') {
      const nextYear = iranMidnight(year + 1, 1, 1);
      let lastWednesday = new Date(nextYear.getTime() - DAY);
      // UTC timestamp is 20:30 the previous civil day; noon identifies the local weekday.
      while (new Date(lastWednesday.getTime() + 12 * 3600_000).getUTCDay() !== 3) lastWednesday = new Date(lastWednesday.getTime() - DAY);
      start = new Date(lastWednesday.getTime() - DAY);
    }
    const end = new Date(start.getTime() + f.duration * DAY);
    return { key: f.key, name: f.name, title: f.title, subtitle: f.subtitle, motif: f.motif, dateRule: f.dateRule, year, startsAt: start.toISOString(), endsAt: end.toISOString(), status: now < start ? 'upcoming' : now >= end ? 'finished' : 'active' };
  }).sort((a,b) => a.startsAt.localeCompare(b.startsAt));
}
export function festivalCalendar(now = new Date()) {
  const date = iranDate(now);
  const all = [...festivalsForYear(date.year, now), ...festivalsForYear(date.year + 1, now)];
  const active = all.find(f => f.status === 'active');
  const upcoming = all.find(f => f.status === 'upcoming');
  return { today: new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', dateStyle: 'long' }).format(now), timeZone: 'Asia/Tehran', active, upcoming, events: all };
}
