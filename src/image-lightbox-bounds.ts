const maximumZoom = 5;
const maximumAndroidEdge = 4096;
const maximumAndroidPixels = 12 * 1024 * 1024;

export function lightboxZoomLimit(width: number, height: number, density: number, android: boolean) {
  if (!android) return maximumZoom;
  const pixelWidth = width * density;
  const pixelHeight = height * density;
  if (!(pixelWidth > 0 && pixelHeight > 0)) return 1;
  // Keep the scaled Android view inside a bounded drawing area on high-density screens.
  return Math.max(1, Math.min(maximumZoom, maximumAndroidEdge / Math.max(pixelWidth, pixelHeight),
    Math.sqrt(maximumAndroidPixels / (pixelWidth * pixelHeight))));
}

export function validPinch(scale: number, focalX: number, focalY: number) {
  'worklet';
  return Number.isFinite(scale) && scale > 0 && Number.isFinite(focalX) && Number.isFinite(focalY);
}

export function clampLightboxOffset(offset: number, imageSize: number, viewportSize: number, zoom: number, resistance = 0) {
  'worklet';
  if (!Number.isFinite(offset)) return 0;
  const limit = Math.max(0, (imageSize * zoom - viewportSize) / 2);
  const clamped = Math.max(-limit, Math.min(limit, offset));
  const overdrag = Math.max(-24, Math.min(24, (offset - clamped) * resistance));
  return clamped + overdrag;
}
