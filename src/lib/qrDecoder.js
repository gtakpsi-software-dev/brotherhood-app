const MAX_SIDE = 640;

const sizeOf = (source) => [
  source.videoWidth || source.naturalWidth || source.width || 0,
  source.videoHeight || source.naturalHeight || source.height || 0,
];

const nativeDecoder = async () => {
  if (typeof window === "undefined" || !("BarcodeDetector" in window)) return null;
  try {
    const formats = await window.BarcodeDetector.getSupportedFormats();
    if (!formats.includes("qr_code")) return null;
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    return {
      kind: "native",
      detect: async (source) => (await detector.detect(source))[0]?.rawValue || null,
    };
  } catch {
    return null;
  }
};

const jsqrDecoder = async () => {
  const { default: jsQR } = await import("jsqr");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  return {
    kind: "jsqr",
    detect: async (source) => {
      const [width, height] = sizeOf(source);
      if (!width || !height) return null;
      const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
      const w = Math.round(width * scale);
      const h = Math.round(height * scale);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      context.drawImage(source, 0, 0, w, h);
      const { data } = context.getImageData(0, 0, w, h);
      return jsQR(data, w, h, { inversionAttempts: "dontInvert" })?.data || null;
    },
  };
};

export const loadQrDecoder = async () => (await nativeDecoder()) || jsqrDecoder();
