import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, PackagePlus, Package } from 'lucide-react';
import { MedioIcon } from '@/components/map/MedioIcon';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/Feedback';
import { api } from '@/lib/apiClient';
import { money, relative, time } from '@/lib/format';
import { medioColor, medioNombre } from '@/lib/medios';
import type { BffSection, PedidoApp, Paginated } from '@/types/api';
import { StatusBadge } from '../components/StatusBadge';

interface ClienteInicio {
  usuario: { nombre: string };
  activos: BffSection<Paginated<PedidoApp>>;
  recientes: BffSection<Paginated<PedidoApp>>;
  resumen: BffSection<Record<string, number>>;
}

export function PedidoMiniCard({ pedido }: { pedido: PedidoApp }) {
  return (
    <Link
      to={`/app/pedidos/${pedido.folio}`}
      className="order-row"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md" style={{ backgroundColor: `${medioColor(pedido.medio)}1A` }}>
        <MedioIcon medio={pedido.medio} className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="font-mono text-xs font-bold text-slate-500">{pedido.folio}</p>
          <StatusBadge status={pedido.estado} />
        </div>
        <p className="mt-0.5 truncate text-sm font-semibold text-slate-800">{pedido.destino}</p>
        <p className="text-xs text-slate-500">
          {pedido.eta ? `Llega aprox. ${time(pedido.eta)}` : relative(pedido.creado)} · {medioNombre(pedido.medio)}
        </p>
      </div>
      <span className="text-sm font-bold text-ink-900">{money(pedido.total)}</span>
    </Link>
  );
}

/** Inicio del cliente: UNA petición al BFF en lugar de doce. */
export function ClienteInicioPage() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['bff', 'cliente'],
    queryFn: () => api.get<ClienteInicio>('/bff/app/inicio').then((r) => r.data),
    refetchInterval: 30_000,
  });

  if (error) return <ErrorState message={(error as Error).message} onRetry={() => void refetch()} />;

  const activos = data?.activos.data?.items ?? [];
  const resumen = data?.resumen.data ?? {};
  const entregados = resumen.ENTREGADO ?? 0;

  return (
    <div className="space-y-6 animate-fade-up">
      <section className="grid border-y border-slate-300 lg:grid-cols-[1.4fr_1fr]">
        <div className="py-7 pr-6 lg:py-9">
          <p className="section-label">Portal de envíos / Morelia</p>
          <h1 className="mt-3 text-[34px] font-medium leading-tight tracking-tight text-ink-900 sm:text-[42px]">Hola, {data?.usuario.nombre.split(' ')[0] ?? '…'}<span className="text-brand-500">.</span></h1>
          <p className="mt-2 text-sm text-slate-600">Aquí empieza tu próximo envío.</p>
          <div className="mt-7 grid max-w-lg grid-cols-3 divide-x divide-slate-300">
            {[
              ['En curso', activos.length],
              ['Entregados', entregados],
              ['Por pagar', resumen.PENDIENTE_PAGO ?? 0],
            ].map(([label, value], i) => <div key={label} className={i === 0 ? 'pr-3' : 'px-4'}>
              <p className="font-mono text-3xl font-medium text-ink-900">{isLoading ? '—' : value}</p>
              <p className="mt-1 text-xs text-slate-500">{label}</p>
            </div>)}
          </div>
        </div>
        <Link to="/app/nuevo" className="group my-5 flex flex-col justify-between rounded-md bg-ink-900 p-6 text-white transition-colors hover:bg-ink-800 lg:my-6">
          <div className="flex items-start justify-between"><Package className="h-9 w-9 text-brand-300" strokeWidth={1.3} /><ArrowUpRight className="h-6 w-6 text-slate-300 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></div>
          <div className="mt-6"><p className="text-xl font-medium">Preparar un envío</p><p className="mt-1 text-xs leading-relaxed text-slate-300">Origen, paquete y transporte.<br />Te acompañamos hasta la entrega.</p></div>
          <span className="mt-5 flex items-center gap-2 border-t border-white/20 pt-3 text-xs font-medium text-brand-200"><PackagePlus className="h-4 w-4" /> Comenzar</span>
        </Link>
      </section>

      <section>
        <div className="section-heading">
          <h2 className="font-bold text-ink-900">En curso</h2>
          <Link to="/app/pedidos" className="flex items-center gap-1 text-xs font-semibold text-brand-600">
            Ver todos <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {isLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : !data?.activos.ok ? (
          <ErrorState message="El módulo de pedidos no responde en este momento" />
        ) : activos.length === 0 ? (
          <EmptyState title="No tienes envíos en curso" description="Crea uno y síguelo en el mapa en tiempo real." />
        ) : (
          <div className="space-y-2.5">
            {activos.map((pedido) => (
              <PedidoMiniCard key={pedido.folio} pedido={pedido} />
            ))}
          </div>
        )}
      </section>

      {(data?.recientes.data?.items.length ?? 0) > 0 && (
        <section>
          <h2 className="section-heading font-semibold text-ink-900">Entregados recientemente</h2>
          <div className="space-y-2.5">
            {data!.recientes.data!.items.map((pedido) => (
              <PedidoMiniCard key={pedido.folio} pedido={pedido} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
