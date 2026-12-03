import type { ReactNode } from 'react';
import { ArrowUpRight, Package, Route, Ruler } from 'lucide-react';
import { Logo } from './Logo';

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return <div className="grid min-h-full lg:grid-cols-[minmax(360px,0.9fr)_1.1fr]">
    <aside className="hidden flex-col justify-between bg-ink-900 px-10 py-9 text-white lg:flex xl:px-16">
      <div className="flex items-center justify-between"><Logo dark /><span className="font-mono text-[10px] tracking-widest text-slate-300">MICH. / MX</span></div>
      <div className="my-14 max-w-lg">
        <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-brand-300">Servicio de paquetería local</p>
        <h2 className="mt-5 text-[48px] font-medium leading-[1.08] tracking-tight xl:text-[56px]">Cada entrega<br />tiene su rumbo<span className="text-brand-400">.</span></h2>
        <p className="mt-5 max-w-sm text-sm leading-relaxed text-slate-300">Pesa tu paquete, compara el transporte y sigue el recorrido hasta su destino.</p>
        <div className="auth-parcel mt-12 bg-[#f2f1eb] p-5 text-ink-900">
          <div className="flex items-start justify-between border-b border-slate-300 pb-4">
            <div><p className="font-mono text-[10px] tracking-widest text-slate-500">GUÍA DE ENVÍO</p><p className="mt-1 text-xl font-semibold">Morelia → Tu destino</p></div>
            <ArrowUpRight className="h-8 w-8 text-brand-500" />
          </div>
          <div className="grid grid-cols-3 divide-x divide-slate-300 py-5 text-center">
            {[{ icon: Ruler, label: 'Pesar y medir' }, { icon: Route, label: 'Elegir transporte' }, { icon: Package, label: 'Entregar' }].map(({ icon: Icon, label }, i) => <div key={label}>
              <Icon className="mx-auto h-5 w-5 text-slate-600" /><p className="mt-2 text-[11px]">{String(i + 1).padStart(2, '0')} / {label}</p>
            </div>)}
          </div>
          <svg viewBox="0 0 340 25" className="h-7 w-full border-t border-slate-300 pt-2" aria-hidden="true">
            {Array.from({ length: 75 }, (_, i) => <rect key={i} x={i * 4.6} y="0" width={i % 3 === 0 ? 3 : 1} height="22" fill="currentColor" />)}
          </svg>
        </div>
      </div>
      <p className="border-t border-white/15 pt-5 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-300">Rumbo · Del origen a la entrega</p>
    </aside>
    <main className="flex flex-col px-6 py-8 sm:px-10">
      <div className="mb-10 lg:hidden"><Logo /></div>
      <div className="my-auto w-full max-w-[380px] self-center py-6">
        <p className="section-label mb-4">Tu cuenta Rumbo</p>
        <h1 className="text-[32px] font-semibold leading-tight tracking-tight text-ink-900">{title}</h1>
        {subtitle && <p className="mt-3 text-sm leading-relaxed text-slate-500">{subtitle}</p>}
        <div className="mt-8">{children}</div>
      </div>
      <p className="mt-10 text-center font-mono text-[10px] uppercase tracking-widest text-slate-500">Paquetería local · Morelia, Michoacán</p>
    </main>
  </div>;
}
