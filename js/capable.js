// Whether this browser would draw 3D on a graphics card: About's reactor and the
// hero's blocks. In software, building either stalls the page for seconds and it
// then draws a few frames a second, which starves everything else on the page;
// the still is the better one there. Two questions, because browsers differ: a
// context asked for "without a major performance caveat" is refused by some
// when they could only draw in software, and the rest name a software
// renderer when asked what is drawing.
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

export function capable() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    // The probe's context is handed straight back: a page gets only so many.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !SOFTWARE.test(renderer);
  } catch {
    return false;
  }
}

// Whether the portrait is live blocks (js/blocks.js), in the hero and in
// Contact: on the wide layout, where a graphics card would draw them.
// ?blocks=force starts them whatever draws them, ?blocks=off never does.
const ASKED = new URLSearchParams(window.location.search).get('blocks');

export function wantsBlocks(wide) {
  return wide && ASKED !== 'off' && (ASKED === 'force' || capable());
}
