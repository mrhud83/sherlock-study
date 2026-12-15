// Dev only: render the ink pipeline into an offscreen target and read the pixels back, top row first.
// (Reading the canvas itself gives a stale frame when the page is hidden or not yet composited.)
import * as THREE from 'three/webgpu';

let rt = null;
export function advanceFrame(renderer) {
  const nf = renderer._nodes?.nodeFrame;
  if (nf) { nf.update(); renderer.info.frame = nf.frameId; }
}
export async function grab({ renderer, ink }, w, h) {
  if (!rt || rt.width !== w || rt.height !== h) {
    rt?.dispose();
    rt = new THREE.RenderTarget(w, h, { type: THREE.UnsignedByteType, depthBuffer: false });
  }
  // outside the animation loop the frame counter stands still, and passes drawn once a frame
  // (the scene pass) would hand back the last frame's picture: move it on, as the loop does
  advanceFrame(renderer);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  ink.pipeline.render();
  renderer.setRenderTarget(prev);
  const px = await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h);
  return new Uint8ClampedArray(px.buffer, px.byteOffset, w * h * 4);
}

// the pixels as a PNG data URL; flipY when the backend reads bottom row first
export function toPNG(px, w, h, flipY = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  const img = new ImageData(w, h);
  for (let y = 0; y < h; y++) {
    const src = (flipY ? h - 1 - y : y) * w * 4;
    img.data.set(px.subarray(src, src + w * 4), y * w * 4);
  }
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  x.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
}
