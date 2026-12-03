interface LiveReading {
  pesoKg: number; estable: boolean; completa?: boolean;
  largoCm?: number; anchoCm?: number; altoCm?: number;
}

/** Compare live samples with the package used to calculate the quote. */
export function sameQuotedPackage(reference: readonly unknown[], reading: LiveReading): boolean {
  const values = reference.map(Number);
  if (values.length !== 4 || values.some(v => !Number.isFinite(v) || v <= 0) ||
      !reading.estable || !Number.isFinite(reading.pesoKg) || reading.pesoKg <= 0) return false;
  if (Math.abs(reading.pesoKg - values[0]) > Math.max(0.01, values[0] * 0.02)) return false;
  // A brief loss of a contour does not manufacture new dimensions or alter the
  // package already quoted; a new complete reading must still match it.
  if (reading.completa === false) return true;
  return [reading.largoCm, reading.anchoCm, reading.altoCm].every((v, i) =>
    typeof v === 'number' && Number.isFinite(v) && Math.abs(v - values[i + 1]) <= Math.max(0.6, values[i + 1] * 0.05));
}
