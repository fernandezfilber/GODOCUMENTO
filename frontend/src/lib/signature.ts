export function canvasHasSignature(canvas: HTMLCanvasElement): boolean {
  const context = canvas.getContext("2d");
  if (!context) return false;

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let alphaIndex = 3; alphaIndex < pixels.length; alphaIndex += 4) {
    if (pixels[alphaIndex] !== 0) return true;
  }
  return false;
}
