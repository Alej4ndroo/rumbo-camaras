// Serialize device startup; streams remain live together after opening.
let opening: Promise<void> = Promise.resolve();

export function openCamera(constraints: MediaStreamConstraints, signal: AbortSignal): Promise<MediaStream> {
  const request = opening.then(async () => {
    signal.throwIfAborted();
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    const stop = () => stream.getTracks().forEach(track => track.stop());
    if (signal.aborted) {
      stop();
      signal.throwIfAborted();
    }
    signal.addEventListener('abort', stop, { once: true });
    return stream;
  });
  opening = request.then(() => undefined, () => undefined);
  return request;
}
