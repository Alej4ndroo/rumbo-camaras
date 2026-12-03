import { cn } from '@/lib/cn';

export function Logo({ dark, compact }: { dark?: boolean; compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 40 40" className="h-9 w-9 shrink-0" aria-hidden="true">
        <rect width="40" height="40" rx="4" fill={dark ? '#FFFFFF12' : '#1B303B'} />
        <path d="M10 28 L19 11 L30 28" fill="none" stroke="#E77B45" strokeWidth="3.5" strokeLinecap="square" strokeLinejoin="round" />
        <rect x="27" y="25" width="6" height="6" fill="#EAE7D8" />
      </svg>
      {!compact && <div className="leading-none">
        <p className={cn('text-[23px] font-semibold tracking-[-0.06em]', dark ? 'text-white' : 'text-ink-900')}>rumbo<span className="text-brand-400">.</span></p>
        <p className={cn('mt-1 font-mono text-[8px] uppercase tracking-[0.18em]', dark ? 'text-slate-300' : 'text-slate-500')}>Entregas / Morelia</p>
      </div>}
    </div>
  );
}
