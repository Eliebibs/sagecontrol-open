export interface FramePainter {
    paint(jpeg: ArrayBuffer, size?: { width: number; height: number }): void;
    dispose(): void;
    readonly offThread: boolean;
}

const WORKER_SOURCE = `
let decoding = false;
let pending = null;

async function decode(frame) {
  decoding = true;
  try {
    const bitmap = await createImageBitmap(new Blob([frame.buf], { type: 'image/jpeg' }));
    self.postMessage({ type: 'bitmap', bitmap: bitmap, size: frame.size }, [bitmap]);
  } catch (e) {
    self.postMessage({ type: 'fallback', buf: frame.buf, size: frame.size }, [frame.buf]);
  }
  decoding = false;
  if (pending) { const next = pending; pending = null; decode(next); }
}

self.onmessage = (event) => {
  const msg = event.data;
  if (msg && msg.type === 'frame') {
    if (decoding) { pending = msg; return; }
    decode(msg);
  }
};
`;

export function createFramePainter(
    onBitmap: (bitmap: ImageBitmap, size?: { width: number; height: number }) => void,
    onFallback?: (jpeg: ArrayBuffer, size?: { width: number; height: number }) => void,
    onWorkerError?: () => void,
): FramePainter | null {
    if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') return null;

    let url = '';
    try {
        url = URL.createObjectURL(new Blob([WORKER_SOURCE], { type: 'text/javascript' }));
        const worker = new Worker(url);
        let failed = false;
        let disposed = false;
        const fail = () => {
            if (disposed || failed) return;
            failed = true;
            worker.terminate();
            onWorkerError?.();
        };
        worker.onerror = fail;
        worker.onmessage = (event: MessageEvent) => {
            const msg = event.data as { type?: string; bitmap?: ImageBitmap; buf?: ArrayBuffer; size?: { width: number; height: number } };
            if (disposed) { msg.bitmap?.close(); return; }
            if (msg?.type === 'bitmap' && msg.bitmap) onBitmap(msg.bitmap, msg.size);
            if (msg?.type === 'fallback' && msg.buf) {
                failed = true;
                worker.terminate();
                onFallback?.(msg.buf, msg.size);
            }
        };

        return {
            offThread: true,
            paint(jpeg: ArrayBuffer, size?: { width: number; height: number }) {
                if (disposed) return;
                if (failed) { onFallback?.(jpeg, size); return; }
                try { worker.postMessage({ type: 'frame', buf: jpeg, size }, [jpeg]); }
                catch { fail(); }
            },
            dispose() {
                disposed = true;
                worker.terminate();
                if (url) URL.revokeObjectURL(url);
            },
        };
    } catch {
        if (url) URL.revokeObjectURL(url);
        return null;
    }
}
