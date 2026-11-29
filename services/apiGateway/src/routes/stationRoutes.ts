import { Router, json } from 'express';
import { AppError, asyncHandler, requireAuth, requireRole, ValidationError } from '@rumbo/shared';
import { authenticate } from '../middleware/authenticate.js';
import { clients } from '../lib/infrastructure.js';
import { stationPython as python } from '../lib/stationPython.js';

interface Measurement {
  id: string; capturadaEn: string; simulado: boolean; escenario: string;
  completa?: true; pesoKg: number; largoCm: number; anchoCm: number; altoCm: number; estable: boolean;
}
interface WeightReading {
  completa: false; pesoKg: number; estable: boolean; estadoMedidas: string;
}
interface Quote {
  sugerencia: { medio: string } | null;
  opciones: Array<{ medioId: string; factible: boolean }>;
}
const measurements = new Map<string, { userId: string; expires: number; data: Measurement }>();

export const stationRoutes = Router();
stationRoutes.use(authenticate('sesion'), requireRole('CLIENTE'));
// Cuadros locales efímeros: no se guardan ni se incluyen en la bitácora.
stationRoutes.post('/en-vivo/analizar', json({ limit: '512kb' }), asyncHandler(async (req, res) => {
  const image = req.body?.imagen;
  if (typeof image !== 'string' || !image.length || image.length > 450000 || !/^[A-Za-z0-9+/]*={0,2}$/.test(image)) {
    throw new ValidationError('Cuadro de cámara inválido');
  }
  res.setHeader('Cache-Control', 'no-store');
  res.json(await python({ accion: 'analizar_camara', imagen: image, vista: req.body?.vista, deviceId: req.body?.deviceId, sesion: requireAuth(req).userId }));
}));
stationRoutes.use(json({ limit: '16kb' }));
stationRoutes.post('/control', asyncHandler(async (req, res) => {
  const commands = ['estado', 'puerto', 'tara', 'calibrar_peso', 'calibrar_camaras'];
  if (!commands.includes(req.body?.comando)) throw new ValidationError('Comando de estación inválido');
  const result = await python({ ...req.body, accion: 'control', sesion: requireAuth(req).userId });
  if (req.body.comando !== 'estado') measurements.clear();
  res.setHeader('Cache-Control', 'no-store'); res.json(result);
}));
stationRoutes.post('/medir', asyncHandler(async (req, res) => {
  if (req.body?.escenario !== undefined && !['sobre', 'chica', 'mediana', 'grande'].includes(req.body.escenario)) throw new ValidationError('Elige un paquete de muestra');
  for (const [id, item] of measurements) if (item.expires < Date.now()) measurements.delete(id);
  if (measurements.size >= 500) throw new AppError(429, 'ESTACION_OCUPADA', 'Hay demasiadas mediciones activas');
  const data = await python<Measurement | WeightReading>({ accion: 'medir', escenario: req.body.escenario, sesion: requireAuth(req).userId });
  if (data.completa === false) {
    if (!Number.isFinite(data.pesoKg)) throw new ValidationError('Peso recibido inválido');
    const userId = requireAuth(req).userId;
    for (const [id, entry] of measurements) if (entry.userId === userId) measurements.delete(id);
    res.setHeader('Cache-Control', 'no-store'); res.json(data); return;
  }
  if (!data.estable || ![data.pesoKg, data.largoCm, data.anchoCm, data.altoCm].every(v => Number.isFinite(v) && v > 0)) {
    throw new ValidationError('La medición no es estable o válida; vuelve a medir');
  }
  measurements.set(data.id, { userId: requireAuth(req).userId, expires: Date.now() + 15000, data });
  res.json(data);
}));
stationRoutes.post('/cotizar', asyncHandler(async (req, res) => {
  const input = req.body?.cotizacion;
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError('Faltan los datos del envío');
  if (req.body?.modo !== undefined && !['manual', 'sensores'].includes(req.body.modo)) {
    throw new ValidationError('Modo de medición inválido');
  }
  let data: Pick<Measurement, 'pesoKg' | 'largoCm' | 'anchoCm' | 'altoCm'>;
  let measurementId: string | null = null;
  const manual = req.body?.modo === 'manual';
  if (manual) {
    const limits = { pesoKg: 500, largoCm: 300, anchoCm: 300, altoCm: 300 };
    for (const [key, max] of Object.entries(limits)) {
      if (typeof input[key] !== 'number' || !Number.isFinite(input[key]) || input[key] <= 0 || input[key] > max) {
        throw new ValidationError('Revisa el peso y las dimensiones de la prueba manual');
      }
    }
    data = { pesoKg: input.pesoKg, largoCm: input.largoCm, anchoCm: input.anchoCm, altoCm: input.altoCm };
  } else {
    const entry = measurements.get(req.body?.medicionId);
    if (!entry || entry.expires < Date.now() || entry.userId !== requireAuth(req).userId) {
      throw new ValidationError('La medición expiró o no te pertenece; vuelve a medir');
    }
    data = entry.data; measurementId = entry.data.id;
  }
  const { pesoKg, largoCm, anchoCm, altoCm } = data;
  const quote = await clients.dispatch.post<Quote>('/api/cotizaciones', {
    ...input, pesoKg, largoCm, anchoCm, altoCm,
  }, { context: requireAuth(req), timeoutMs: 12000 });
  const medium = quote.sugerencia?.medio;
  const factible = medium && quote.opciones.some(o => o.medioId === medium && o.factible);
  // La cotización sigue disponible aunque falle la salida física.
  let pantalla: unknown = null; let errorPantalla: string | null = null;
  try { pantalla = await python({ accion: 'pantalla', medio: factible ? medium : null, medicion: data }); }
  catch { errorPantalla = 'La cotización está lista, pero no se pudo enviar a la pantalla del Arduino'; }
  res.json({ cotizacion: quote, pantalla, errorPantalla, medicionId: measurementId, origenMedicion: manual ? 'manual' : 'sensores' });
}));
