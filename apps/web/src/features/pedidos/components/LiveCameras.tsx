import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff } from 'lucide-react';
import { api, errorMessage } from '@/lib/apiClient';
import { openCamera } from './cameraStream';

interface Analysis {
  anchoImagen: number; altoImagen: number; calibrada: false; detectado: boolean;
  metodo?: string | null; puntos: number[][]; ladoMayorPx?: number; ladoMenorPx?: number;
}
const cameraError = (error: unknown) => {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') return 'Permite el acceso a la cámara en tu navegador para ver el video.';
  if (name === 'NotReadableError') return 'No se pudo iniciar la cámara. Cierra otras pestañas o aplicaciones que la usen; si persiste, prueba otro puerto USB y reconecta.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'La cámara no está disponible. Revisa su conexión o selecciona otra.';
  return errorMessage(error);
};

function CameraView({ deviceId, title, retry }: { deviceId: string; title: string; retry: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState('Conectando cámara…');
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 640, height: 480 });
  useEffect(() => {
    setLive(false); setAnalysis(null); setError(null); setStatus('Conectando cámara…');
    if (!deviceId) return;
    let active = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const abort = new AbortController();
    const canvas = document.createElement('canvas');
    const videoElement = video.current;
    const tick = async () => {
      if (!active) return;
      const element = video.current;
      // Keep analysis active while the connected station is open, even if the
      // operator switches to another window to calibrate or inspect readings.
      if (element && element.readyState >= 2 && element.videoWidth) {
        const scale = Math.min(1, 640 / element.videoWidth, 480 / element.videoHeight);
        canvas.width = Math.round(element.videoWidth * scale); canvas.height = Math.round(element.videoHeight * scale);
        canvas.getContext('2d')!.drawImage(element, 0, 0, canvas.width, canvas.height);
        try {
          const { data } = await api.post<Analysis>('/estacion/en-vivo/analizar', {
            imagen: canvas.toDataURL('image/jpeg', 0.65).split(',')[1],
            vista: title === 'Superior' ? 'superior' : 'lateral', deviceId,
          }, { signal: abort.signal, timeout: 10000 });
          if (active) { setAnalysis(data); setError(null); setStatus(data.detectado ? (data.metodo === 'color_carton' ? 'Cartón detectado · medidas en píxeles' : 'Contorno candidato · medidas en píxeles') : 'Buscando una cara rectangular del paquete…'); }
        } catch (failure) {
          if (active) { setAnalysis(null); setError(errorMessage(failure)); setStatus('Video en vivo · análisis no disponible'); }
        }
      }
      if (active) timer = setTimeout(tick, 1600);
    };
    void (async () => {
      try {
        stream = await openCamera({ audio: false, video: {
          deviceId: { exact: deviceId }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 15, max: 15 },
        } }, abort.signal);
        if (!active) { stream.getTracks().forEach(track => track.stop()); return; }
        const element = videoElement;
        if (!element) { stream.getTracks().forEach(track => track.stop()); return; }
        element.srcObject = stream;
        await element.play();
        if (!active) return;
        setLive(true);
        setSize({ width: element.videoWidth || 640, height: element.videoHeight || 480 });
        setStatus('Video en vivo · preparando análisis');
        stream.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (active) { setLive(false); setAnalysis(null); setStatus('Cámara desconectada'); clearTimeout(timer); abort.abort(); }
        });
        void tick();
      } catch (failure) { stream?.getTracks().forEach(track => track.stop()); if (active) { setLive(false); setStatus('Sin video'); setError(cameraError(failure)); } }
    })();
    return () => { active = false; clearTimeout(timer); abort.abort(); stream?.getTracks().forEach(track => track.stop()); if (videoElement) videoElement.srcObject = null; };
  }, [deviceId, retry, title]);
  return <div className="overflow-hidden rounded-md border border-slate-200 bg-slate-900 text-white">
    <p className="flex items-center gap-2 px-3 py-2 text-xs"><Camera className="h-3.5 w-3.5" />{title}<span className="ml-auto text-[10px] text-teal-300">{live ? 'EN VIVO' : deviceId ? 'SIN VIDEO' : 'PENDIENTE'}</span></p>
    {deviceId ? <>
      <div className="relative bg-black" style={{ aspectRatio: `${size.width}/${size.height}` }}>
        <video ref={video} autoPlay muted playsInline className="absolute inset-0 h-full w-full object-contain" aria-label={`Video en vivo de cámara ${title.toLowerCase()}`} />
        {analysis?.detectado && <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${analysis.anchoImagen} ${analysis.altoImagen}`} aria-label="Contorno detectado por Python">
          <polygon points={analysis.puntos.map(p => p.join(',')).join(' ')} fill="#14b8a61a" stroke="#5eead4" strokeWidth="2" />
          {analysis.puntos.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="4" fill="#fbbf24" />)}
        </svg>}
        {analysis?.detectado && <p className="absolute bottom-2 left-2 rounded bg-black/80 px-2 py-1 font-mono text-xs text-teal-200">{analysis.ladoMayorPx} × {analysis.ladoMenorPx} px</p>}
      </div>
      <div className="space-y-1 p-3 text-[11px]"><p className="text-slate-300">{status}</p>{error && <p role="alert" className="text-amber-300">{error}</p>}</div>
    </> : <div className="flex aspect-video flex-col items-center justify-center gap-2 px-3 text-center text-xs text-slate-400"><CameraOff className="h-7 w-7" /><p>Segunda cámara pendiente</p><p>Conéctala y selecciónala abajo.</p></div>}
  </div>;
}

export function LiveCameras() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [primary, setPrimary] = useState('');
  const [secondary, setSecondary] = useState('');
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    let permissionStream: MediaStream | null = null;
    const abort = new AbortController();
    const enumerate = async () => {
      const list = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      if (active) setDevices(list);
      return list;
    };
    const changed = () => { void enumerate().catch(() => {}); };
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Abre Rumbo en localhost o HTTPS para usar la cámara.');
        let list = await enumerate();
        if (!active) return;
        if (!list.some(device => device.label)) {
          try {
            permissionStream = await openCamera({ video: true, audio: false }, abort.signal);
            if (!active) return;
            list = await enumerate();
          } finally {
            permissionStream?.getTracks().forEach(track => track.stop());
          }
        }
        if (!active) return;
        let saved = ''; try { saved = localStorage.getItem('rumbo-camara-superior') || ''; } catch { /* configuración opcional */ }
        const physical = list.filter(d => !/OBS|virtual|manycam|snap camera/i.test(d.label));
        const selected = physical.find(d => d.deviceId === saved)
          || physical.find(d => /GENERAL WEBCAM/i.test(d.label))
          || physical.find(d => /C170/i.test(d.label)) || physical[0];
        setPrimary(selected?.deviceId || '');
        let lateral = ''; try { lateral = localStorage.getItem('rumbo-camara-lateral') || ''; } catch { /* opcional */ }
        const remaining = physical.filter(d => d.deviceId !== selected?.deviceId);
        const side = remaining.find(d => d.deviceId === lateral)
          || remaining.find(d => /C170/i.test(d.label)) || remaining[0];
        setSecondary(side?.deviceId || '');
        setReady(true); setError(null);
        navigator.mediaDevices.addEventListener('devicechange', changed);
      } catch (failure) { if (active) { setError(cameraError(failure)); setReady(false); } }
    })();
    return () => { active = false; abort.abort(); permissionStream?.getTracks().forEach(track => track.stop()); navigator.mediaDevices?.removeEventListener('devicechange', changed); };
  }, [retry]);
  return <div className="space-y-3">
    {!ready && <p className="text-xs text-slate-600">{error || 'Solicitando acceso a la cámara…'}</p>}
    {ready && <div className="grid gap-3 sm:grid-cols-2"><CameraView deviceId={primary} title="Superior" retry={retry} /><CameraView deviceId={secondary} title="Lateral" retry={retry} /></div>}
    <details className="text-xs text-slate-600"><summary className="cursor-pointer font-semibold">Cámaras y estado de medición</summary>
      <div className="mt-2 space-y-3 rounded-md border border-slate-200 bg-slate-50 p-3">
        {ready && <div className="grid gap-3 sm:grid-cols-2">
          <label>Cámara superior<select className="mt-1 block w-full rounded border border-slate-200 bg-white p-2" value={primary} onChange={e => { setPrimary(e.target.value); try { localStorage.setItem('rumbo-camara-superior', e.target.value); } catch { /* opcional */ } }}><option value="">Sin cámara</option>{devices.filter(d => d.deviceId !== secondary).map((d,i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Cámara ${i+1}`}</option>)}</select></label>
          <label>Cámara lateral<select className="mt-1 block w-full rounded border border-slate-200 bg-white p-2" value={secondary} onChange={e => { setSecondary(e.target.value); try { localStorage.setItem('rumbo-camara-lateral', e.target.value); } catch { /* opcional */ } }}><option value="">Sin cámara</option>{devices.filter(d => d.deviceId !== primary).map((d,i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Cámara ${i+1}`}</option>)}</select></label>
        </div>}
        <button type="button" className="font-semibold text-teal-700 underline" onClick={() => { setReady(false); setPrimary(''); setSecondary(''); setRetry(v => v+1); }}>Reconectar cámaras</button>
      </div>
    </details>
  </div>;
}
