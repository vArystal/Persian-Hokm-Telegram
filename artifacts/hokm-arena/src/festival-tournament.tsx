import { useState } from 'react';
import { Link } from 'wouter';
import { CalendarDays, Trophy } from 'lucide-react';
import type { TournamentView } from '@workspace/api-client-react';
import { useT } from './i18n';
const formatNumber = (value: number) => new Intl.NumberFormat('fa-IR').format(value);

export function FestivalArtwork({ theme }: { theme: string }) {
  return <svg data-testid={`festival-art-${theme}`} viewBox="0 0 240 180" aria-hidden="true" className="festival-art">
    <circle cx="120" cy="90" r="78" fill="none" stroke="currentColor" strokeWidth="1" opacity=".25" />
    <circle cx="120" cy="90" r="66" fill="none" stroke="currentColor" strokeDasharray="2 8" opacity=".35" />
    {theme === 'yalda' ? <g fill="currentColor"><path d="M94 53l6-15 13 8 12-13 12 13 13-8 4 15-30 7z"/><path d="M90 58c-43 29-20 91 34 91s77-62 34-91c-19 10-48 10-68 0z" opacity=".75"/>{[0,1,2,3,4].map(i => <circle key={i} cx={99+i*13} cy={100+(i%2)*15} r="4" className="festival-seed" />)}</g>
    : theme === 'nowruz' || theme === 'sizdah' ? <g fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"><path d="M75 133h90l-12 17H88z"/><path d="M120 130V70M102 130L88 75M137 130l15-60M112 130L110 51M128 130l9-86"/>{[88,110,137,152,120].map((x,i)=><path key={x} d={`M${x} ${[75,51,86,70,90][i]}q-23-28-25-8q3 18 25 8q23-28 25-8q-3 18-25 8`} strokeWidth="2"/>)}{theme==='nowruz' && <><ellipse cx="61" cy="135" rx="12" ry="16"/><path d="M174 121q18-16 23 0q-2 18-23 0l-8 10v-20z"/></>}</g>
    : theme === 'tirgan' ? <g fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round"><path d="M85 40q85 55 0 110l35-55zM86 40v110M60 95h120m-13-8 13 8-13 8"/>{[126,143,160].map(y=><path key={y} d={`M55 ${y}q16-12 32 0t32 0t32 0t32 0`} strokeWidth="2"/>)}</g>
    : theme === 'sadeh' || theme === 'chaharshanbe' ? <g fill="currentColor"><path d="M120 25c15 40-9 42 13 65 8-9 9-24 8-37 52 55 40 96-21 99-61-3-67-48-37-78-3 28 12 26 17 10 7-23 10-40 20-59z" opacity=".8"/><path d="M119 96c6 16 24 29 10 42-33 13-46-11-10-42z" className="festival-seed"/>{theme==='chaharshanbe'&&[57,82,160,183].map((x,i)=><path key={x} d={`M${x} ${40+i*11}v-9m-4 4h8`} stroke="currentColor" strokeWidth="2"/>)}</g>
    : <g fill="none" stroke="currentColor" strokeWidth="4"><path d="M90 55h60v38q0 30-30 30t-30-30zM90 65H70q0 40 26 38M150 65h20q0 40-26 38M120 123v25m-23 0h46"/></g>}
  </svg>;
}
const dateLabel = (iso: string) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran', dateStyle: 'long' }).format(new Date(iso));

export function FestivalTournament({ tournament, pending, onJoin, loading, error, retry }: { tournament?: TournamentView; pending: boolean; onJoin: () => void; loading: boolean; error: boolean; retry: () => void }) {
  const t = useT();
  const [preview, setPreview] = useState<string | null>(null);
  const actual = tournament?.theme ?? 'weekly';
  const selected = preview ?? actual;
  const calendar = tournament?.calendar;
  const events = calendar?.events ?? [];
  const event = events.find(e => e.key === selected && e.status !== 'finished') ?? events.find(e => e.key === selected);
  const live = selected === actual;
  const title = selected === 'weekly' ? t('festival.weekly_title') : event?.title ?? t('festival.default_title');
  const subtitle = selected === 'weekly' ? t('festival.weekly_subtitle') : event?.subtitle;
  const startsAt = live ? tournament?.startsAt : event?.startsAt;
  const endsAt = live ? tournament?.endsAt : event?.endsAt;
  return <section id="iran-tournaments" data-testid="festival-tournament" data-festival={selected} className="festival-panel relative overflow-hidden rounded-3xl p-5 sm:p-7">
    <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.05]" />
    <div className="festival-wash pointer-events-none absolute inset-0" />
    <div className="relative">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-bold text-[hsl(42_45%_93%/.65)]"><span className="flex items-center gap-1"><CalendarDays size={13}/> {t('festival.calendar_eyebrow')}</span><span data-testid="iran-today">{calendar?.today ?? t('festival.loading_calendar')} · {t('festival.tehran')}</span></div>
      <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label={t('festival.tabs_aria')}>
        {[{key:'weekly',name:t('festival.weekly_tab')}, ...events.filter((e,i,a)=>a.findIndex(x=>x.key===e.key)===i)].map(e=><button key={e.key} data-testid={`festival-tab-${e.key}`} aria-pressed={selected===e.key} onClick={()=>setPreview(e.key)} className={`festival-tab rounded-full px-3 py-2 text-[10px] font-bold ${selected===e.key?'festival-tab-selected':''}`}>{e.name}</button>)}
      </div>
      <div className="mt-5 grid items-center gap-2 sm:grid-cols-[1fr_160px]">
        <div><div className="festival-accent mb-2 text-[10px] font-extrabold tracking-wider">{live ? t('festival.live_now') : event?.status==='finished' ? t('festival.finished_preview') : t('festival.upcoming_preview')}</div><h2 className="font-display text-3xl">{title}</h2><p className="mt-2 text-xs leading-6 text-[hsl(42_45%_93%/.7)]">{subtitle}</p></div>
        <div className="mx-auto w-36 sm:w-40"><FestivalArtwork theme={selected}/></div>
      </div>
      <div data-testid="festival-date-range" className="mb-4 rounded-xl border border-[hsl(42_45%_93%/.14)] bg-[hsl(42_45%_93%/.04)] px-3 py-2 text-[11px] leading-6">
        {event && selected!=='weekly' && <div className="festival-accent font-bold">{event.dateRule} · {event.motif}</div>}
        {startsAt && endsAt && <div>{dateLabel(startsAt)} {t('common.until')} {dateLabel(new Date(Date.parse(endsAt)-1).toISOString())}</div>}
        <div className="text-[10px] text-[hsl(42_45%_93%/.55)]">{t('festival.tz_note')}</div>
      </div>
      <div className="mb-4 grid grid-cols-3 gap-2" data-testid="festival-rewards">
        {(tournament?.rewards ?? []).map(r=><div key={r.rank} className="festival-reward rounded-xl border p-3 text-center"><Trophy size={16} className="festival-accent mx-auto mb-1"/><div className="text-[10px] text-[hsl(42_45%_93%/.6)]">{t('rankings.rank_value', { n: formatNumber(r.rank) })}</div><div className="mt-1 text-sm font-extrabold">{formatNumber(r.coins)}</div><div className="text-[9px] text-[hsl(42_45%_93%/.6)]">{t('common.coins')}{!live && ' · ' + t('festival.reward_coins_current')}</div></div>)}
      </div>
      <p className="mb-3 text-[10px] leading-6 text-[hsl(42_45%_93%/.65)]">{t('festival.rules')}</p>
      {error && <button onClick={retry} className="mb-3 text-xs underline">{t('festival.retry')}</button>}
      <div className="flex flex-wrap items-center gap-2">
        <button data-testid="button-join-tournament" disabled={!live || loading || error || !tournament || !!tournament.joinedByMe || pending} onClick={onJoin} className="festival-action rounded-xl px-4 py-3 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-45">{!live?t('festival.join_off_window'):pending?t('festival.join_pending'):tournament?.joinedByMe?t('festival.joined'):t('festival.join', { n: formatNumber(tournament?.entryCoins??0) })}</button>
        {live && tournament?.joinedByMe && <Link data-testid="festival-play" href="/play" className="rounded-xl border border-[hsl(42_45%_93%/.3)] px-4 py-3 text-xs font-bold">{t('festival.play_earn')}</Link>}
        {live && <span className="text-[10px] text-[hsl(42_45%_93%/.6)]">{t('festival.my_points', { points: formatNumber(tournament?.myPoints??0), players: formatNumber(tournament?.joined??0) })}</span>}
      </div>
      {live && <div className="mt-4 space-y-1.5">{(tournament?.standings??[]).map((s,i)=><div key={s.playerId} data-testid={`tournament-standing-${i}`} className="flex justify-between rounded-xl bg-[hsl(42_45%_93%/.06)] px-3 py-2 text-xs"><span>{formatNumber(i+1)}. {s.displayName}</span><span className="festival-accent font-bold">{t('festival.standings_points', { n: formatNumber(s.points) })}</span></div>)}{!loading && !error && tournament && tournament.standings.length===0 && <div className="rounded-xl border border-dashed border-[hsl(42_45%_93%/.2)] p-4 text-center text-xs text-[hsl(42_45%_93%/.6)]">{t('festival.standings_empty')}</div>}</div>}
    </div>
  </section>;
}
