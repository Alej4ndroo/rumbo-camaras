import { Cpu } from 'lucide-react';
import { LiveCameras } from './LiveCameras';
import { StationSetup } from './StationSetup';
import { Notice } from '@/components/ui/Feedback';

export interface StationMeasurement {
  completa?: true; id: string; capturadaEn: string; simulado: boolean; escenario: string;
  pesoKg: number; largoCm: number; anchoCm: number; altoCm: number; volumenL: number; volumenCm3?: number;
  estable: boolean; dispositivos: string[]; mensajeSerial: string;
  errorPantalla?: string | null; advertencia?: string;
  lecturas: {
    adc: number[]; tara: number; cuentasPorKg: number;
    superior: { largoPx: number; anchoPx: number }; lateral: { altoPx: number };
    calibracion: { focalPx?: number; alturaCamaraCm: number; distanciaCaraLateralCm?: number };
  };
}
export interface StationWeightReading extends Pick<StationMeasurement, 'id' | 'capturadaEn' | 'simulado' | 'escenario' | 'pesoKg' | 'estable' | 'dispositivos' | 'mensajeSerial'> {
  completa: false; estadoMedidas: string; errorPantalla?: string | null;
  lecturas: { adc: number[]; tara: number; cuentasPorKg: number };
}
export type StationReading = StationMeasurement | StationWeightReading;
export interface StationDisplay { simulado: boolean; mensajeSerial: string; lineas: string[]; confirmado: boolean }

export function StationDisplayView({ display }: { display: StationDisplay }) {
  return <div className="rounded-2xl bg-ink-900 p-4 text-white">
    <p className="mb-3 flex items-center gap-2 text-xs text-slate-300"><Cpu className="h-4 w-4" /> Pantalla del Arduino · {display.simulado ? 'simulada' : display.confirmado ? 'recepción confirmada por USB' : 'sin confirmar'}</p>
    <div className="rounded-lg border-4 border-slate-600 bg-lime-100 px-4 py-3 font-mono text-sm font-bold tracking-wider text-lime-950" role="status">
      {display.lineas.map((line, i) => <p key={i}>{line}</p>)}
    </div>
    <p className="mt-2 break-all font-mono text-[11px] text-emerald-300">PC → Python → Arduino: {display.mensajeSerial}</p>
  </div>;
}
export function StationPanel({ measurement: m, loading, error, onConfigBusy }: {
  measurement: StationReading | null; loading: boolean; error: string | null; onConfigBusy: (busy: boolean) => void;
}) {
  return <section className="space-y-4" aria-label="Recepción de la estación">
    <LiveCameras />
    {loading && <p role="status" className="text-xs text-teal-700">Recibiendo peso y medidas…</p>}
    {error && <Notice tone="warning">{error}</Notice>}
    <StationSetup onBusy={onConfigBusy} />
    {m && !loading && <>
      <p className="text-xs text-teal-700">{m.simulado ? 'Datos simulados' : 'Peso recibido por USB'} · {m.estable ? 'Estable' : 'Estabilizando…'}{m.completa !== false && <> · Volumen {(m.volumenCm3 ?? m.volumenL * 1000).toFixed(1)} cm³</>}</p>
      {m.errorPantalla && <Notice tone="warning">Medición recibida; pantalla: {m.errorPantalla}</Notice>}
      <details className="text-xs text-slate-600"><summary className="cursor-pointer font-semibold">Detalles de recepción del peso y medidas</summary>
        <div className="mt-2 space-y-2 rounded-xl bg-white p-3">
          {m.dispositivos.map(d => <p key={d}>● {d}</p>)}
          <p>Peso = (mediana de {m.lecturas.adc.length} muestras ADC − {m.lecturas.tara}) / {m.lecturas.cuentasPorKg.toFixed(2)}.</p>
          {m.completa !== false && <>
            <p>Superior: {m.lecturas.superior.largoPx} × {m.lecturas.superior.anchoPx} px. Lateral: {m.lecturas.lateral.altoPx.toFixed(1)} px.</p>
            <p>{m.advertencia || 'Modelo simulado para pruebas.'}</p>
          </>}
          <p className="break-all font-mono">Arduino → Python: {m.mensajeSerial}</p>
        </div>
      </details>
    </>}
  </section>;
}
