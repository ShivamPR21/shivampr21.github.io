// All pixels stay in browser memory. The caller owns the decoded string.
type Decoder = typeof import('jsqr').default;

function session(signal: AbortSignal) {
  const aborted = () => new DOMException('QR scan cancelled.', 'AbortError');
  if (signal.aborted || document.hidden) throw aborted();
  let closed = false;
  let cancel!: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    cancel = () => reject(aborted());
  });
  const onVisibility = () => { if (document.hidden) cancel(); };
  signal.addEventListener('abort', cancel);
  window.addEventListener('pagehide', cancel);
  document.addEventListener('visibilitychange', onVisibility);
  return {
    get closed() { return closed; },
    wait<T>(task: Promise<T>) { return Promise.race([task, interrupted]); },
    close() {
      closed = true;
      signal.removeEventListener('abort', cancel);
      window.removeEventListener('pagehide', cancel);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}

function decode(decoder: Decoder, canvas: HTMLCanvasElement, source: HTMLImageElement | HTMLVideoElement,
                width: number, height: number, limit: number) {
  const ratio = Math.min(1, limit / Math.max(width, height));
  const w = Math.max(1, Math.round(width * ratio));
  const h = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new DOMException('Canvas unavailable.', 'NotSupportedError');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, w, h);
  context.drawImage(source, 0, 0, w, h);
  const { data } = context.getImageData(0, 0, w, h);
  try {
    return decoder(data, w, h, { inversionAttempts: 'attemptBoth' })?.data;
  } finally {
    data.fill(0);
    context.clearRect(0, 0, w, h);
  }
}

export async function readQRFile(file: File, signal: AbortSignal): Promise<string> {
  if (!/^image\/(png|jpe?g)$/i.test(file.type) && (file.type || !/\.(png|jpe?g)$/i.test(file.name))) {
    throw new DOMException('Choose a PNG or JPEG image.', 'NotSupportedError');
  }
  const image = new Image();
  const canvas = document.createElement('canvas');
  const scan = session(signal);
  let url: string | undefined;
  try {
    // An image element also works on Safari versions without createImageBitmap.
    url = URL.createObjectURL(file);
    const loaded = new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new DOMException('Could not read that image.', 'NotReadableError'));
    });
    image.src = url;
    const [{ default: jsQR }] = await scan.wait(Promise.all([import('jsqr'), loaded]));
    const result = decode(jsQR, canvas, image, image.naturalWidth, image.naturalHeight, 2048);
    if (!result) throw new DOMException('No QR code found in this image.', 'NotFoundError');
    return result;
  } finally {
    scan.close();
    image.onload = image.onerror = null;
    image.removeAttribute('src');
    if (url) URL.revokeObjectURL(url);
    canvas.width = canvas.height = 0;
  }
}

export async function scanQR(video: HTMLVideoElement, signal: AbortSignal): Promise<string> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new DOMException('Camera unavailable. Choose a QR image instead.', 'NotSupportedError');
  }
  const canvas = document.createElement('canvas');
  const scan = session(signal);
  const stop = (stream: MediaStream) => stream.getTracks().forEach(track => track.stop());
  let stream: MediaStream | undefined;
  let timer: number | undefined;
  try {
    // Request the camera while the initiating gesture is still active. The
    // browser permission prompt itself cannot be cancelled with AbortSignal.
    const camera = navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    }).then(opened => {
      if (scan.closed) stop(opened);
      else stream = opened;
      return opened;
    });
    const [live, { default: jsQR }] = await scan.wait(Promise.all([camera, import('jsqr')]));
    video.muted = true;
    video.playsInline = true;
    video.srcObject = live;
    return await scan.wait(new Promise<string>((resolve, reject) => {
      // Some browsers leave play() pending when the camera stops before
      // delivering its first frame. Monitor the track during startup too.
      Promise.resolve(video.play()).catch(reject);
      let lastFrame = performance.now();
      function frame() {
        if (scan.closed) return;
        try {
          if (!live.active || video.error || video.srcObject !== live) {
            throw new DOMException('Camera stream interrupted.', 'NotReadableError');
          }
          if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
            lastFrame = performance.now();
            const value = decode(jsQR, canvas, video, video.videoWidth, video.videoHeight, 1024);
            if (value) { resolve(value); return; }
          } else if (performance.now() - lastFrame > 12000) {
            throw new DOMException('No camera frames received. Choose a QR image instead.', 'NotReadableError');
          }
          timer = window.setTimeout(frame, 140);
        } catch (error) { reject(error); }
      }
      frame();
    }));
  } finally {
    scan.close();
    clearTimeout(timer);
    if (stream) {
      stop(stream);
      if (video.srcObject === stream) {
        video.pause();
        video.srcObject = null;
      }
    }
    canvas.width = canvas.height = 0;
  }
}
