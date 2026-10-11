import { Check, Info, X } from 'lucide-react';
import { useT } from '../i18n';

export function Feedback({ kind, message, onClose }: { kind: 'success' | 'error'; message: string; onClose: () => void }) {
  const t = useT();
  return (
    <div data-testid="status-feedback" className={`fixed bottom-5 left-5 z-50 flex max-w-sm items-center gap-3 rounded-2xl border px-4 py-3 text-sm shadow-xl ${kind === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
      {kind === 'success' ? <Check size={17} /> : <Info size={17} />}
      <span className="flex-1">{message}</span>
      <button data-testid="button-close-feedback" onClick={onClose} aria-label={t('common.close')} className="p-1 -m-1"><X size={16} /></button>
    </div>
  );
}
