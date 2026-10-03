import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Handshake, TrendingUp } from 'lucide-react';
import { useGetMyPartnership, useInvitePartner, useAcceptPartnerInvitation, useDeclinePartnerInvitation, useDissolvePartnership, getGetMyPartnershipQueryKey, getListPartnerRankingsQueryKey } from '@workspace/api-client-react';
import { useT } from '@/i18n';
import { Skeleton } from './Skeleton';
import { errorText, formatNumber } from '../lib/format';


export function PartnerCard({ onFeedback }: { onFeedback: (kind: 'success' | 'error', message: string) => void }) {
  const t = useT();
  const qc = useQueryClient();
  const partnersQuery = useGetMyPartnership();
  const invite = useInvitePartner();
  const accept = useAcceptPartnerInvitation();
  const decline = useDeclinePartnerInvitation();
  const dissolve = useDissolvePartnership();
  const [name, setName] = useState('');
  const state = partnersQuery.data;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: getGetMyPartnershipQueryKey() });
    qc.invalidateQueries({ queryKey: getListPartnerRankingsQueryKey() });
  };
  const doInvite = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    invite.mutate({ data: { query: trimmed } }, {
      onSuccess: (result) => {
        refresh();
        setName('');
        onFeedback('success', t('partner.invited', { name: result.toName }));
      },
      onError: (error) => onFeedback('error', errorText(error)),
    });
  };
  const doAccept = (id: string) => accept.mutate({ id }, { onSuccess: refresh, onError: (error) => onFeedback('error', errorText(error)) });
  const doDecline = (id: string) => decline.mutate({ id }, { onSuccess: refresh, onError: (error) => onFeedback('error', errorText(error)) });
  const doDissolve = () => dissolve.mutate(undefined, {
    onSuccess: () => { refresh(); onFeedback('success', t('partner.dissolve')); },
    onError: (error) => onFeedback('error', errorText(error)),
  });
  const inbound = state?.invitations.inbound ?? [];
  const outbound = state?.invitations.outbound ?? [];
  return (
    <section data-testid="section-partner" className="carpet-night relative overflow-hidden rounded-2xl border border-[hsl(42_82%_58%/.3)] p-5 text-[hsl(42_45%_93%)]">
      <div className="pattern-khatam pointer-events-none absolute inset-0 opacity-[.07]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-[hsl(42_88%_62%/.65)] to-transparent" />
      <div className="float-soft pointer-events-none absolute -left-6 -top-6 text-[hsl(42_82%_58%/.1)]"><Handshake size={110} strokeWidth={1} /></div>
      <div className="relative">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <div className="mb-1 text-[10px] font-extrabold tracking-[.18em] text-[hsl(42_82%_58%)]">{t('partner.kicker')}</div>
            <h2 className="font-display text-2xl">{t('partner.title')}</h2>
          </div>
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[hsl(42_82%_58%/.15)] text-[hsl(42_88%_62%)]"><Handshake size={21} /></div>
        </div>
        {partnersQuery.isLoading ? <Skeleton className="h-36" /> : state?.partnership ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[hsl(42_82%_58%/.45)] bg-[hsl(42_82%_58%/.1)] p-3">
              <div className="text-lg font-extrabold" data-testid="partner-name">{state.partnership.partnerName}</div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span className="flex items-center gap-1.5 font-extrabold"><TrendingUp size={14} className="text-[hsl(42_88%_62%)]" /> {t('partner.rating')}: {formatNumber(state.partnership.partnerRating)}</span>
                <span className="font-extrabold">{t('partner.record')}: {formatNumber(state.partnership.wins)}–{formatNumber(state.partnership.losses)}</span>
                <span className="font-extrabold" data-testid="partner-win-rate">{t('partner.win_rate')}: {formatNumber(Math.round(state.partnership.winRate * 100))}٪</span>
              </div>
            </div>
            <p className="text-[11px] leading-5 text-[hsl(42_45%_93%/.6)]">{t('partner.hint')}</p>
            <button data-testid="button-dissolve-partner" disabled={dissolve.isPending} onClick={doDissolve} className="rounded-xl border border-[hsl(42_45%_93%/.2)] px-4 py-2 text-xs font-extrabold text-[hsl(0_70%_68%)] disabled:cursor-not-allowed disabled:opacity-45">{dissolve.isPending ? '…' : t('partner.dissolve')}</button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-[11px] leading-5 text-[hsl(42_45%_93%/.6)]">{t('partner.empty')}</p>
            <label className="mb-2 block text-[11px] font-bold text-[hsl(42_45%_93%/.6)]">{t('partner.invite_label')}</label>
            <div className="flex gap-2">
              <input data-testid="input-invite-partner" value={name} onChange={(event) => setName(event.target.value)} placeholder="…" maxLength={40} className="h-10 flex-1 rounded-xl border border-[hsl(42_45%_93%/.15)] bg-[hsl(351_60%_8%/.6)] px-3 text-sm text-[hsl(42_45%_93%)] outline-none focus:ring-2 focus:ring-[hsl(42_88%_62%)]" />
              <button data-testid="button-invite-partner" disabled={!name.trim() || invite.isPending} onClick={doInvite} className="rounded-xl bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-4 py-2 text-xs font-extrabold text-[hsl(350_55%_12%)] disabled:cursor-not-allowed disabled:opacity-45">{invite.isPending ? '…' : t('partner.invite_button')}</button>
            </div>
            {(inbound.length > 0 || outbound.length > 0) && (
              <div className="space-y-3 border-t border-[hsl(42_45%_93%/.12)] pt-4">
                {inbound.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-extrabold text-[hsl(42_88%_62%)]">{t('partner.inbound')}</div>
                    <div className="space-y-1.5">{inbound.map((row) => (
                      <div key={row.id} className="flex items-center justify-between rounded-xl bg-[hsl(42_45%_93%/.08)] px-3 py-2 text-xs">
                        <span className="font-extrabold">{row.fromName}</span>
                        <span className="flex gap-1.5">
                          <button data-testid={`button-accept-${row.id}`} disabled={accept.isPending} onClick={() => doAccept(row.id)} className="rounded-lg bg-gradient-to-b from-[hsl(42_88%_62%)] to-[hsl(36_84%_50%)] px-3 py-1 text-[11px] font-extrabold text-[hsl(350_55%_12%)] disabled:opacity-45">{t('partner.accept')}</button>
                          <button data-testid={`button-decline-${row.id}`} disabled={decline.isPending} onClick={() => doDecline(row.id)} className="rounded-lg border border-[hsl(42_45%_93%/.2)] px-3 py-1 text-[11px] font-extrabold text-[hsl(42_45%_93%/.85)] disabled:opacity-45">{t('partner.decline')}</button>
                        </span>
                      </div>
                    ))}</div>
                  </div>
                )}
                {outbound.length > 0 && (
                  <div>
                    <div className="mb-1.5 text-[11px] font-extrabold text-[hsl(42_45%_93%/.6)]">{t('partner.outbound')}</div>
                    <div className="space-y-1.5">{outbound.map((row) => (
                      <div key={row.id} className="flex items-center justify-between rounded-xl bg-[hsl(42_45%_93%/.08)] px-3 py-2 text-xs">
                        <span className="font-extrabold">{row.toName}</span>
                        <button data-testid={`button-cancel-${row.id}`} disabled={decline.isPending} onClick={() => doDecline(row.id)} className="rounded-lg border border-[hsl(42_45%_93%/.2)] px-3 py-1 text-[11px] font-extrabold text-[hsl(42_45%_93%/.85)] disabled:opacity-45">{t('partner.decline')}</button>
                      </div>
                    ))}</div>
                  </div>
                )}
              </div>
            )}
            <p className="text-[10px] leading-5 text-[hsl(42_45%_93%/.5)]">{t('partner.hint')}</p>
          </div>
        )}
      </div>
    </section>
  );
}
