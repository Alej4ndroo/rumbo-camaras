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
export function StationPanel({ measurement: m, loading, error, onConfigBusy }: {
  measurement: StationReading | null; loading: boolean; error: string | null; onConfigBusy: (busy: boolean) => void;
}) {
  return <section className="space-y-4" aria-label="Recepción de la estación">
    <LiveCameras />
    {loading && <p role="status" className="text-xs text-teal-700">Recibiendo peso y medidas…</p>}
    {error && <Notice tone="warning">{error}</Notice>}
    <StationSetup onBusy={onConfigBusy} />
    {m?.errorPantalla && <Notice tone="warning">No se pudo actualizar la pantalla de la estación: {m.errorPantalla}</Notice>}
  </section>;
}
