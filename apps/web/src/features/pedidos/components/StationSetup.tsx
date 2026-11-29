import { useEffect, useState } from 'react';
import { api, errorMessage } from '@/lib/apiClient';

interface Status {
  modo: string; puerto?: string; puertos: { puerto: string; nombre: string }[];
  taraLista?: boolean; basculaCalibrada?: boolean; camarasCalibradas?: boolean;
}
export function StationSetup({ onBusy }: { onBusy: (busy: boolean) => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [port, setPort] = useState('');
  const [mass, setMass] = useState('');
  const [box, setBox] = useState({ largoCm: '', anchoCm: '', altoCm: '', alturaCamaraCm: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const run = async (comando: string, values: object = {}) => {
    const mutation = comando !== 'estado';
    setBusy(true); setMessage('');
    if (mutation) onBusy(true);
    try {
      const { data } = await api.post<Status>('/estacion/control', { comando, ...values });
      setStatus(data); setPort(data.puerto || '');
      if (mutation) setMessage('Configuración guardada. La recepción se actualiza automáticamente.');
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); if (mutation) onBusy(false); }
  };
  useEffect(() => {
    const controller = new AbortController();
    void api.post<Status>('/estacion/control', { comando: 'estado' }, { signal: controller.signal })
      .then(({ data }) => { setStatus(data); setPort(data.puerto || ''); })
      .catch(error => { if (!controller.signal.aborted) setMessage(errorMessage(error)); });
    return () => controller.abort();
  }, []);
  const button = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40';
  return <details className="rounded-xl border border-slate-200 p-3 text-xs text-slate-700">
    <summary className="cursor-pointer font-semibold">Configurar estación y calibración</summary>
    <div className="mt-3 space-y-4">
      {status && <p>{status.modo === 'simulated' ? 'SIMULACIÓN' : 'Hardware real'} · Báscula {status.basculaCalibrada ? 'calibrada' : 'sin calibrar'} · Cámaras {status.camarasCalibradas ? 'calibradas' : 'sin calibrar'}</p>}
      <div className="flex flex-wrap gap-2">
        <label className="flex-1">Arduino USB
          <select value={port} onChange={e => setPort(e.target.value)} className="mt-1 block w-full rounded border p-2">
            <option value="">Selecciona puerto</option>
            {status?.puertos.map(p => <option key={p.puerto} value={p.puerto}>{p.puerto} · {p.nombre}</option>)}
          </select>
        </label>
        <button type="button" className={button} disabled={busy} onClick={() => void run('estado')}>Actualizar puertos</button>
        <button type="button" className={button} disabled={busy || !port} onClick={() => void run('puerto', { puerto: port })}>Conectar</button>
      </div>
      <div className="space-y-2">
        <p>1. Deja la plataforma vacía y quieta.</p>
        <button type="button" className={button} disabled={busy} onClick={() => void run('tara')}>Hacer tara</button>
        <p>2. Coloca una masa de peso conocido para calibrar la báscula.</p>
        <div className="flex gap-2">
          <input aria-label="Masa conocida en kg" type="number" min="0.001" max="10" step="0.001" placeholder="Peso conocido en kg" value={mass} onChange={e => setMass(e.target.value)} className="w-40 rounded border p-2" />
          <button type="button" className={button} disabled={busy || !status?.taraLista || !Number(mass)} onClick={() => void run('calibrar_peso', { masaKg: Number(mass) })}>Calibrar peso</button>
        </div>
      </div>
      <div className="space-y-2">
        <p>3. Fija ambas cámaras, centra una caja conocida y espera su contorno en las dos vistas.</p>
        <div className="grid grid-cols-2 gap-2">
          {([['largoCm', 'Largo real (cm)'], ['anchoCm', 'Ancho real (cm)'], ['altoCm', 'Alto real (cm)'], ['alturaCamaraCm', 'Lente superior a plataforma (cm)']] as const).map(([key, label]) =>
            <label key={key}>{label}<input type="number" min="0.1" step="0.1" value={box[key]} onChange={e => setBox({ ...box, [key]: e.target.value })} className="mt-1 block w-full rounded border p-2" /></label>)}
        </div>
        <button type="button" className={button} disabled={busy || Object.values(box).some(v => !Number(v))} onClick={() => void run('calibrar_camaras', Object.fromEntries(Object.entries(box).map(([k, v]) => [k, Number(v)])))}>Calibrar cámaras</button>
        <p className="text-slate-500">Medición aproximada para la maqueta: superior perpendicular, lateral nivelada y cara frontal a la misma distancia que al calibrar. Si mueves cámaras o cambias resolución, recalibra. Verifica con otra caja.</p>
      </div>
      {busy && <p role="status">Comunicando con la estación…</p>}
      {message && <p role="status" className="text-teal-700">{message}</p>}
    </div>
  </details>;
}
