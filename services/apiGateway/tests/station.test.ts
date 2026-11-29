import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import jwt from 'jsonwebtoken';
import type { Server } from 'node:http';
import { createLogger, errorHandler } from '@rumbo/shared';

const { quote } = vi.hoisted(() => ({ quote: vi.fn() }));
vi.mock('../src/lib/infrastructure.js', () => ({ clients: { dispatch: { post: quote } } }));
import * as stationBridge from '../src/lib/stationPython.js';
import { closeStation } from '../src/lib/stationPython.js';
import { stationRoutes } from '../src/routes/stationRoutes.js';

let server: Server;
let base: string;
function token(user = 'cliente-1', role = 'CLIENTE') {
  return jwt.sign({ sub: user, role, email: 'demo@example.com', name: 'Demo' }, process.env.JWT_ACCESS_SECRET!, {
    issuer: 'rumbo-auth', audience: 'rumbo', expiresIn: '5m',
  });
}
async function post(path: string, body: unknown, auth: string | null = token()) {
  return fetch(`${base}${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(12000),
  });
}
beforeAll(async () => {
  process.env.STATION_MODE = 'simulated';
  const app = express(); app.use('/station', stationRoutes); app.use(errorHandler(createLogger('station-test')));
  server = await new Promise<Server>(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/station`;
  quote.mockResolvedValue({ sugerencia: { medio: 'motocicleta' }, opciones: [{ medioId: 'motocicleta', factible: true }] });
});
afterAll(() => { closeStation(); delete process.env.STATION_MODE; return new Promise<void>(resolve => server.close(() => resolve())); });

describe('Estación: gateway + proceso Python real (despacho sustituido)', () => {
  it('requiere sesión de cliente y un escenario permitido', async () => {
    expect((await post('/medir', { escenario: 'chica' }, null)).status).toBe(401);
    expect((await post('/medir', { escenario: 'chica' }, token('admin', 'ADMIN'))).status).toBe(403);
    expect((await post('/medir', { escenario: 'otro' })).status).toBe(400);
  });
  it('recibe de Python medidas calculadas de los cuatro escenarios', async () => {
    for (const [escenario, weight] of [['sobre', 0.3], ['chica', 1.5], ['mediana', 6], ['grande', 9]] as const) {
      const response = await post('/medir', { escenario });
      expect(response.status).toBe(200);
      const m = await response.json();
      expect(Math.abs(m.pesoKg - weight)).toBeLessThan(0.003);
      expect(m.lecturas.adc).toHaveLength(15);
      expect(m.simulado).toBe(true); expect(m.estable).toBe(true);
      expect(m.volumenL).toBeCloseTo(m.largoCm * m.anchoCm * m.altoCm / 1000, 2);
    }
  }, 15000);
  it('impide usar mediciones ajenas y toma las medidas del servidor al cotizar', async () => {
    const m = await (await post('/medir', { escenario: 'chica' })).json();
    const request = { medicionId: m.id, cotizacion: { pesoKg: 999, largoCm: 999, anchoCm: 999, altoCm: 999 } };
    expect((await post('/cotizar', request, token('otro-cliente'))).status).toBe(400);
    const response = await post('/cotizar', request);
    expect(response.status).toBe(200);
    expect(quote.mock.lastCall?.[1]).toMatchObject({ pesoKg: m.pesoKg, largoCm: m.largoCm, anchoCm: m.anchoCm, altoCm: m.altoCm });
    const result = await response.json();
    expect(result.pantalla.mensajeSerial).toBe('MEDIO,motocicleta');
    expect(result.pantalla.lineas).toEqual(['RECOMENDADO:', 'MOTOCICLETA']);
  });
  it('no muestra un transporte cuando el cotizador no tiene opción factible', async () => {
    const m = await (await post('/medir', { escenario: 'grande' })).json();
    quote.mockResolvedValueOnce({ sugerencia: null, opciones: [] });
    const r = await post('/cotizar', { medicionId: m.id, cotizacion: {} });
    expect((await r.json()).pantalla.lineas).toEqual(['REVISAR ENVIO', 'SIN OPCION']);
  });
  it('reporta Python ausente y permite una captura posterior', async () => {
    const previous = process.env.STATION_PYTHON;
    closeStation();
    process.env.STATION_PYTHON = 'rumbo-python-inexistente';
    try { expect((await post('/medir', { escenario: 'chica' })).status).toBe(503); }
    finally { closeStation(); if (previous === undefined) delete process.env.STATION_PYTHON; else process.env.STATION_PYTHON = previous; }
    expect((await post('/medir', { escenario: 'chica' })).status).toBe(200);
  });
  it('protege los controles y rechaza comandos desconocidos', async () => {
    expect((await post('/control', { comando: 'estado' }, null)).status).toBe(401);
    expect((await post('/control', { comando: 'estado' }, token('admin', 'ADMIN'))).status).toBe(403);
    expect((await post('/control', { comando: 'ejecutar' })).status).toBe(400);
  });
  it('rechaza mediciones expiradas en vez de cotizar con datos antiguos', async () => {
    const m = await (await post('/medir', {})).json();
    const realNow = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(realNow + 16000);
    try {
      expect((await post('/cotizar', { medicionId: m.id, cotizacion: {} })).status).toBe(400);
    } finally { clock.mockRestore(); }
  });
  it('modo real nunca inventa valores si faltan calibración o puerto', async () => {
    closeStation();
    const directory = mkdtempSync(join(tmpdir(), 'rumbo-station-'));
    const previousConfig = process.env.STATION_CONFIG;
    process.env.STATION_CONFIG = join(directory, 'config.json');
    process.env.STATION_MODE = 'real';
    try {
      const status = await (await post('/control', { comando: 'estado' })).json();
      expect(status.modo).toBe('real');
      expect(status.basculaCalibrada).toBe(false);
      const response = await post('/medir', {});
      expect(response.status).toBe(503);
      const result = await response.json();
      expect(result.error.message).toContain('Calibra');
      expect(result.pesoKg).toBeUndefined();
    } finally {
      closeStation();
      process.env.STATION_MODE = 'simulated';
      if (previousConfig === undefined) delete process.env.STATION_CONFIG;
      else process.env.STATION_CONFIG = previousConfig;
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('envía a pantalla el medio devuelto por la IA para el mismo paquete', async () => {
    const m = await (await post('/medir', {})).json();
    for (const medio of ['motocicleta', 'bicicleta', 'camioneta', 'dron']) {
      quote.mockResolvedValueOnce({
        sugerencia: { medio, motivo: 'Resultado del proveedor de IA' },
        opciones: [{ medioId: medio, factible: true }],
      });
      const response = await post('/cotizar', { medicionId: m.id, cotizacion: {} });
      expect(response.status).toBe(200);
      const result = await response.json();
      expect(result.cotizacion.sugerencia.medio).toBe(medio);
      expect(result.pantalla.lineas[1]).toBe(medio.toUpperCase());
      expect(quote.mock.lastCall?.[1]).toMatchObject({
        pesoKg: m.pesoKg, largoCm: m.largoCm, anchoCm: m.anchoCm, altoCm: m.altoCm,
      });
    }
    quote.mockResolvedValueOnce({
      sugerencia: { medio: 'dron' }, opciones: [{ medioId: 'dron', factible: false }],
    });
    const result = await (await post('/cotizar', { medicionId: m.id, cotizacion: {} })).json();
    expect(result.pantalla.lineas[1]).toBe('SIN OPCION');
  });

  it('devuelve peso parcial sin cámaras y no permite cotizarlo', async () => {
    const reading = { completa: false, id: 'peso-parcial', pesoKg: 0.5, estable: true,
      estadoMedidas: 'Peso recibido. Falta calibrar las cámaras' };
    const spy = vi.spyOn(stationBridge, 'stationPython').mockResolvedValueOnce(reading);
    try {
      const response = await post('/medir', {});
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject(reading);
      expect((await post('/cotizar', { medicionId: reading.id, cotizacion: {} })).status).toBe(400);
    } finally { spy.mockRestore(); }
  });

  it('cotiza valores manuales y envía esos mismos datos con el vehículo a pantalla', async () => {
    const values = { pesoKg: 12, largoCm: 40, anchoCm: 30, altoCm: 20 };
    quote.mockResolvedValueOnce({ sugerencia: { medio: 'camioneta' }, opciones: [{ medioId: 'camioneta', factible: true }] });
    const spy = vi.spyOn(stationBridge, 'stationPython').mockResolvedValueOnce({ confirmado: true, simulado: false });
    try {
      const response = await post('/cotizar', { modo: 'manual', cotizacion: values });
      expect(response.status).toBe(200);
      expect(quote.mock.lastCall?.[1]).toMatchObject(values);
      expect(spy).toHaveBeenCalledWith({ accion: 'pantalla', medio: 'camioneta', medicion: values });
      expect(await response.json()).toMatchObject({ origenMedicion: 'manual', medicionId: null, pantalla: { confirmado: true } });
    } finally { spy.mockRestore(); }
  });
  it('valida los campos manuales y mantiene la sesión obligatoria', async () => {
    const valid = { pesoKg: 1, largoCm: 20, anchoCm: 10, altoCm: 5 };
    expect((await post('/cotizar', { modo: 'manual', cotizacion: valid }, null)).status).toBe(401);
    for (const values of [{ ...valid, pesoKg: -1 }, { ...valid, largoCm: 0 }, { ...valid, anchoCm: 301 }, { ...valid, pesoKg: '1' }]) {
      expect((await post('/cotizar', { modo: 'manual', cotizacion: values })).status).toBe(400);
    }
  });

});
