import { useState, type ComponentType } from 'react';
import { Link, NavLink, Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router-dom';
import { Activity, BrainCircuit, ClipboardList, Dna, Home, LayoutDashboard, ListChecks, LogOut, Map, Menu, PackagePlus, Package, ScrollText, Settings2, Truck, Users, Workflow, X } from 'lucide-react';
import type { UserRole } from '@rumbo/shared/contracts';
import { homeFor, useAuth } from '@/features/auth/hooks/AuthProvider';
import { NotificationBell } from '@/features/notificaciones/components/NotificationBell';
import { useNotificationStream } from '@/features/notificaciones/hooks/useNotifications';
import { PageLoader } from '@/components/ui/Feedback';
import { cn } from '@/lib/cn';
import { Logo } from './Logo';

export function RequireRole({ role }: { role: UserRole }) {
  const { user, status } = useAuth();
  const location = useLocation();
  if (status === 'cargando') return <PageLoader label="Recuperando tu sesión…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (user.role !== role) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}
export function RootRedirect() {
  const { user, status } = useAuth();
  if (status === 'cargando') return <PageLoader />;
  return <Navigate to={user ? homeFor(user.role) : '/login'} replace />;
}
interface NavItem { to: string; label: string; icon: ComponentType<{ className?: string }>; end?: boolean }
const panelNav: Array<{ section: string; items: NavItem[] }> = [
  { section: 'Operación', items: [
    { to: '/panel', label: 'Resumen', icon: LayoutDashboard, end: true },
    { to: '/panel/pedidos', label: 'Pedidos', icon: Package },
    { to: '/panel/asignacion', label: 'Asignación', icon: Workflow },
    { to: '/panel/mapa', label: 'Mapa en vivo', icon: Map },
  ] },
  { section: 'Planeación', items: [
    { to: '/panel/simulacion', label: 'Algoritmo genético', icon: Dna },
    { to: '/panel/ia', label: 'Proveedores de IA', icon: BrainCircuit },
  ] },
  { section: 'Administración', items: [
    { to: '/panel/flota', label: 'Repartidores', icon: Truck },
    { to: '/panel/medios', label: 'Medios y tarifas', icon: Settings2 },
    { to: '/panel/usuarios', label: 'Usuarios', icon: Users },
  ] },
  { section: 'Sistema', items: [
    { to: '/panel/sistema', label: 'Estado de servicios', icon: Activity },
    { to: '/panel/bitacora', label: 'Bitácora', icon: ScrollText },
  ] },
];
function UserChip({ dark }: { dark?: boolean }) {
  const { user, logout } = useAuth();
  if (!user) return null;
  return <div className="flex items-center gap-3">
    <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-sm font-mono text-sm', dark ? 'bg-white/10 text-white' : 'bg-slate-100 text-ink-900')}>{user.name.charAt(0)}</div>
    <div className="min-w-0 flex-1">
      <p className={cn('truncate text-sm font-medium', dark ? 'text-white' : 'text-ink-900')}>{user.name}</p>
      <p className={cn('truncate text-[10px]', dark ? 'text-slate-300' : 'text-slate-500')}>{user.email}</p>
    </div>
    <button onClick={() => void logout()} className={cn('rounded-sm p-2', dark ? 'text-slate-300 hover:bg-white/10 hover:text-white' : 'text-slate-500 hover:bg-slate-100')} aria-label="Cerrar sesión"><LogOut className="h-4 w-4" /></button>
  </div>;
}
export function PanelLayout() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useNotificationStream(true);
  const current = panelNav.flatMap(group => group.items).find(item => item.end ? location.pathname === item.to : location.pathname.startsWith(item.to));
  const sidebar = <div className="flex h-full flex-col border-r border-ink-800 bg-ink-900 py-6">
    <div className="flex items-center justify-between px-6"><Link to="/panel" aria-label="Rumbo: resumen de operación"><Logo dark /></Link><button className="text-slate-300 lg:hidden" onClick={() => setOpen(false)} aria-label="Cerrar menú"><X className="h-5 w-5" /></button></div>
    <p className="mx-6 mt-6 border-t border-white/15 pt-4 font-mono text-[9px] uppercase tracking-[0.16em] text-slate-300">Centro de operaciones</p>
    <nav aria-label="Administración" className="scrollbar-thin mt-6 flex-1 space-y-5 overflow-y-auto">
      {panelNav.map((group, index) => <div key={group.section}>
        <p className="mb-2 px-6 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-300"><span className="mr-2 text-brand-300">0{index + 1}</span>{group.section}</p>
        {group.items.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)} className={({ isActive }) => cn('flex items-center gap-3 border-l-[3px] px-[21px] py-2.5 text-[13px] transition-colors', isActive ? 'border-brand-400 bg-white/10 font-medium text-white' : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white')}>
          <Icon className="h-4 w-4 shrink-0" />{label}
        </NavLink>)}
      </div>)}
    </nav>
    <div className="mx-5 mt-5 border-t border-white/15 pt-4"><UserChip dark /></div>
  </div>;
  return <div className="flex h-full">
    <aside className="hidden w-[236px] shrink-0 lg:block">{sidebar}</aside>
    {open && <div className="fixed inset-0 z-[1150] lg:hidden"><div className="absolute inset-0 bg-ink-950/60" onClick={() => setOpen(false)} /><div className="absolute inset-y-0 left-0 w-72">{sidebar}</div></div>}
    <div className="flex min-w-0 flex-1 flex-col">
      <header className="flex h-[65px] shrink-0 items-center justify-between border-b border-slate-300 bg-surface px-4 lg:px-8">
        <div className="flex items-center gap-3">
          <button className="rounded-sm p-2 text-slate-500 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Abrir menú"><Menu className="h-5 w-5" /></button>
          <p className="text-xs text-slate-500">Operación <span className="mx-2 text-slate-300">/</span><span className="font-medium text-ink-900">{current?.label ?? 'Detalle del pedido'}</span></p>
        </div>
        <div className="flex items-center gap-5"><span className="hidden font-mono text-[10px] uppercase tracking-widest text-slate-500 sm:block">Morelia, Mich.</span><NotificationBell /></div>
      </header>
      <main className="flex-1 overflow-y-auto px-4 py-6 lg:px-8 lg:py-8"><div className="mx-auto max-w-[1500px]"><Outlet /></div></main>
    </div>
  </div>;
}

export function MobileLayout({ variant }: { variant: 'cliente' | 'repartidor' }) {
  useNotificationStream(true);
  const nav: NavItem[] = variant === 'cliente' ? [
    { to: '/app', label: 'Inicio', icon: Home, end: true },
    { to: '/app/nuevo', label: 'Nuevo envío', icon: PackagePlus },
    { to: '/app/pedidos', label: 'Mis envíos', icon: ClipboardList },
  ] : [
    { to: '/repartidor', label: 'Mi ruta', icon: ListChecks, end: true },
    { to: '/repartidor/historial', label: 'Mis entregas', icon: ClipboardList },
  ];
  return <div className="flex min-h-full flex-col">
    <header className="sticky top-0 z-[1100] border-b border-slate-300 bg-surface">
      <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-3 px-4 py-3 md:py-0 lg:px-6">
        <Link to={variant === 'cliente' ? '/app' : '/repartidor'} aria-label="Rumbo: inicio"><Logo /></Link>
        <nav aria-label="Navegación principal" className="hidden self-stretch md:flex">{nav.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('app-tab', isActive && 'app-tab-active')}><Icon className="h-4 w-4" />{label}</NavLink>)}</nav>
        <div className="flex items-center gap-1"><NotificationBell /><MobileUserMenu /></div>
      </div>
    </header>
    <ScrollRestoration />
    <main className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-28 pt-6 md:pb-10 lg:px-6 lg:pt-9"><Outlet /></main>
    <footer className="mx-auto hidden w-full max-w-[1120px] justify-between border-t border-slate-300 px-6 py-5 font-mono text-[10px] uppercase tracking-wider text-slate-500 md:flex"><span>Rumbo · Entregas en Morelia</span><span>{variant === 'cliente' ? 'Portal de envíos' : 'Portal del repartidor'}</span></footer>
    <nav aria-label="Navegación móvil" className="fixed inset-x-0 bottom-0 z-[1100] border-t border-slate-300 bg-white pb-[max(env(safe-area-inset-bottom),0.5rem)] md:hidden">
      <div className="mx-auto flex max-w-lg justify-around">{nav.map(({ to, label, icon: Icon, end }) => <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('flex min-w-0 flex-1 flex-col items-center gap-1 border-t-2 px-2 py-3 text-[11px] font-medium transition-colors', isActive ? 'border-brand-500 text-brand-600' : 'border-transparent text-slate-500')}><Icon className="h-5 w-5" />{label}</NavLink>)}</div>
    </nav>
  </div>;
}
function MobileUserMenu() {
  const [open, setOpen] = useState(false);
  return <div className="relative">
    <button onClick={() => setOpen(v => !v)} className="rounded-sm p-2.5 text-slate-600 hover:bg-slate-100" aria-label="Cuenta" aria-expanded={open}><Menu className="h-5 w-5" /></button>
    {open && <><button className="fixed inset-0 z-[800] cursor-default" aria-label="Cerrar menú de cuenta" onClick={() => setOpen(false)} /><div className="absolute right-0 z-[900] mt-2 w-72 rounded-md border border-slate-300 bg-white p-4 shadow-pop"><UserChip /></div></>}
  </div>;
}
