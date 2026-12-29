// Limit both dimensions by the same scale, keeping 2x PNG exports within
// the previous canvas budget even for long scans.
export function contain(width: number, height: number, maxWidth = 1200, maxHeight = 2200) {
  const k = Math.min(maxWidth / width, maxHeight / height);
  return { width: width * k, height: height * k };
}

export function drawAnswer(
  ctx: CanvasRenderingContext2D, image: HTMLImageElement,
  pageWidth: number, pageHeight: number, registered: boolean
) {
  // A filtered copy can differ by one pixel due to raster rounding.
  // Preserve its exact registration with the unfiltered source.
  const { width, height } = registered
    ? { width: pageWidth, height: pageHeight }
    : contain(image.naturalWidth, image.naturalHeight, pageWidth, pageHeight);
  ctx.drawImage(image, -width / 2, -height / 2, width, height);
}

export function fitScale(viewWidth: number, viewHeight: number, width: number, height: number) {
  return Math.min(Math.max(1, viewWidth - 80) / width, Math.max(1, viewHeight - 80) / height);
}
