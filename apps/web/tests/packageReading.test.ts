import { describe, expect, it } from 'vitest';
import { sameQuotedPackage } from '../src/features/pedidos/components/packageReading';

const reference = [0.401, 11.3, 9.5, 3.3];
const reading = { pesoKg: 0.401, estable: true, largoCm: 11.3, anchoCm: 9.5, altoCm: 3.3 };
describe('Live data after quoting', () => {
  it('accepts ordinary sensor jitter without changing the quoted form', () => {
    expect(sameQuotedPackage(reference, { ...reading, pesoKg: 0.405, largoCm: 11.1 })).toBe(true);
  });
  it('rejects a removed or heavier parcel even if its last dimensions match', () => {
    for (const pesoKg of [0, 0.557, NaN]) expect(sameQuotedPackage(reference, { ...reading, pesoKg })).toBe(false);
  });
  it('rejects changed dimensions and unstable readings', () => {
    expect(sameQuotedPackage(reference, { ...reading, altoCm: 8 })).toBe(false);
    expect(sameQuotedPackage(reference, { ...reading, estable: false })).toBe(false);
  });
  it('preserves the quote on a brief missing contour without accepting new dimensions', () => {
    expect(sameQuotedPackage(reference, { pesoKg: 0.401, estable: true, completa: false })).toBe(true);
    expect(sameQuotedPackage(reference, { pesoKg: 0.557, estable: true, completa: false })).toBe(false);
    expect(sameQuotedPackage(reference, { pesoKg: 0.401, estable: true })).toBe(false);
  });
});
