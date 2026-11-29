import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { AppError, ServiceUnavailableError } from '@rumbo/shared';

const script = fileURLToPath(new URL('../../../../station/agent.py', import.meta.url));
let worker: ChildProcessWithoutNullStreams | null = null;
const pending = new Map<string, { resolve: (value: any) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }>();

export function closeStation() {
  const old = worker; worker = null;
  old?.kill();
  for (const item of pending.values()) {
    clearTimeout(item.timer);
    item.reject(new ServiceUnavailableError('Se perdió la conexión con Python. La estación reintentará conectarse.'));
  }
  pending.clear();
}
process.once('exit', () => worker?.kill());

export function stationPython<T>(input: unknown): Promise<T> {
  if (pending.size >= 8) throw new AppError(429, 'ESTACION_OCUPADA', 'La estación está ocupada; espera un momento');
  if (!worker) {
    const child = spawn(process.env.STATION_PYTHON || 'python', ['-u', script, '--serve'], {
      windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    worker = child;
    child.stderr.resume();
    child.stdin.on('error', () => { if (worker === child) closeStation(); });
    child.on('error', () => { if (worker === child) closeStation(); });
    child.on('close', () => { if (worker === child) closeStation(); });
    const lines = createInterface({ input: child.stdout });
    lines.on('line', line => {
      try {
        if (line.length > 64000) { closeStation(); return; }
        const message = JSON.parse(line);
        const item = pending.get(message.id);
        if (!item) return;
        pending.delete(message.id); clearTimeout(item.timer);
        if (message.error) item.reject(new ServiceUnavailableError(String(message.error).slice(0, 400)));
        else item.resolve(message.data);
      } catch { closeStation(); }
    });
  }
  return new Promise<T>((resolve, reject) => {
    const id = randomUUID();
    const timer = setTimeout(() => closeStation(), 15000);
    pending.set(id, { resolve, reject, timer });
    worker!.stdin.write(JSON.stringify({ id, request: input }) + '\n');
  });
}
