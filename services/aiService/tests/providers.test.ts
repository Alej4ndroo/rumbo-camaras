import { describe, expect, it, vi } from 'vitest';
import { recommendRoute } from '../src/providers/routeAiProvider.js';
import { suggestXml } from '../src/providers/xmlBrainProvider.js';

describe('Proveedores externos simulados', () => {
  it('RouteAI responde en su dialecto JSON', () => {
    const response = recommendRoute({ parcel: { weight_kg: 1, volume_l: 3 }, trip: { distance_km: 6, straight_km: 4 }, traffic_level: 0.8, priority: 'MID', deadline_min: 90 });
    expect(['VAN', 'MOTO', 'BIKE', 'DRONE']).toContain(response.route_hint);
    expect(response.score).toBeGreaterThan(0);
  });

  it('XmlBrain recomienda camioneta para carga voluminosa, en XML', () => {
    const xml = suggestXml('<solicitud><paquete peso="40" volumen="200" fragil="false"/><viaje distancia="8" recta="6" trafico="0.4"/><prioridad>NORMAL</prioridad></solicitud>');
    expect(xml).toContain('<vehicle code="CAM"');
    expect(xml).toContain('<confidence>');
  });
});


describe('Pesos de demostración con paquetes reales pequeños', () => {
  it.each([[0.2, 'BIKE'], [0.201, 'MOTO'], [0.401, 'MOTO'], [0.5, 'MOTO'], [0.501, 'VAN'], [0.557, 'VAN']])(
    'RouteAI distingue %s kg como %s', (weight, expected) => {
      const noise = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      try {
        const response = recommendRoute({ parcel: { weight_kg: Number(weight), volume_l: 0.4 },
          trip: { distance_km: 2, straight_km: 1.5 }, traffic_level: 0.1, priority: 'LOW', deadline_min: 180 });
        expect(response.route_hint).toBe(expected);
      } finally { noise.mockRestore(); }
    });

  it('reserva el dron para una carga ligera urgente', () => {
    const noise = vi.spyOn(Math, 'random').mockReturnValue(0.5);
    try {
      const request = { parcel: { weight_kg: 0.15, volume_l: 0.4 }, trip: { distance_km: 2, straight_km: 1.5 },
        traffic_level: 0.1, priority: 'HIGH' as const, deadline_min: 30 };
      expect(recommendRoute(request).route_hint).toBe('DRONE');
      expect(recommendRoute({ ...request, parcel: { ...request.parcel, weight_kg: 0.151 } }).route_hint).not.toBe('DRONE');
    } finally { noise.mockRestore(); }
  });

  it.each([[0.2, 'BC'], [0.201, 'MC'], [0.5, 'MC'], [0.501, 'CAM'], [0.557, 'CAM']])(
    'XmlBrain aplica el mismo cambio de rango para %s kg', (weight, expected) => {
      const xml = suggestXml(`<solicitud><paquete peso="${weight}" volumen="0.4" fragil="false"/><viaje distancia="2" recta="1.5" trafico="0.1"/><prioridad>NORMAL</prioridad></solicitud>`);
      expect(xml).toContain(`<vehicle code="${expected}"`);
    });
});
