import assert from 'node:assert/strict';
import { openCamera } from '../apps/web/src/features/pedidos/components/cameraStream';
const pending: Array<{ resolve: (value: any) => void; reject: (error: Error) => void }> = [];
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  mediaDevices: { getUserMedia: () => new Promise((resolve, reject) => pending.push({resolve, reject})) },
}});
const turn = () => new Promise(resolve => setImmediate(resolve));
const camera = () => { const track = { stops: 0, stop() { this.stops++; } }; return { track, getTracks: () => [track] }; };
async function main() {
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(openCamera({video:true}, cancelled.signal), {name:'AbortError'});
  assert.equal(pending.length, 0, 'A cancelled effect must not open hardware');
  const a = new AbortController(), b = new AbortController();
  const first = openCamera({video:true}, a.signal);
  const firstRejected = assert.rejects(first, {name:'AbortError'});
  const second = openCamera({video:true}, b.signal);
  await turn(); assert.equal(pending.length, 1, 'Startup must be serialized');
  const abandoned = camera(); a.abort(); pending[0].resolve(abandoned);
  await firstRejected; await turn();
  assert.equal(abandoned.track.stops, 1, 'A late stream must be released');
  assert.equal(pending.length, 2, 'The next camera can start after cancellation');
  const live = camera(); pending[1].resolve(live); await second;
  assert.equal(live.track.stops, 0); b.abort(); assert.equal(live.track.stops, 1);
  const c = new AbortController(), d = new AbortController();
  const failed = openCamera({video:true}, c.signal);
  const failedChecked = assert.rejects(failed, {name:'NotReadableError'});
  const recovery = openCamera({video:true}, d.signal);
  await turn(); pending[2].reject(Object.assign(new Error('busy'), {name:'NotReadableError'}));
  await failedChecked; await turn();
  const recovered = camera(); pending[3].resolve(recovered); await recovery; d.abort();
  assert.equal(recovered.track.stops, 1);
  console.log('OK: cancelled requests, serialized startup, late stream cleanup, unmount cleanup, recovery after failure');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
