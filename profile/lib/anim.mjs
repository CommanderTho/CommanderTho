/**
 * CSS-only, loop-synchronised keyframe generators.
 *
 * Every animated element shares the card's cycle duration. Elements are grouped
 * into 24 buckets; each bucket gets its own keyframes so builds ripple while the
 * clear/build phases stay synchronised. At 0% and 100% (and with reduced motion)
 * every element sits in its finished state.
 */

export const DEFAULT_PHASES = {
  holdEnd: 62.5,
  clearSpan: 4.6,
  clearDur: 0.8,
  buildStart: 69.5,
  buildSpan: 20,
};

export function pct(value) {
  return `${Number(value.toFixed(3))}%`;
}

export function quantize(fraction, count = 24) {
  const f = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  return Math.round(f * (count - 1));
}

function windowFor(bucket, count, phases, buildDur, hideDur) {
  const f = count === 1 ? 0 : bucket / (count - 1);
  const hideStart = phases.holdEnd + phases.clearSpan * f;
  const hideEnd = hideStart + hideDur;
  const showStart = phases.buildStart + phases.buildSpan * f;
  const showMid = showStart + buildDur * 0.55;
  const showEnd = showStart + buildDur;
  if (hideEnd >= phases.buildStart) {
    throw new Error('Animation phases overlap: tighten clearSpan/clearDur or move buildStart later');
  }
  if (showEnd >= 99) {
    throw new Error(`Animation bucket ${bucket} finishes too late (${showEnd.toFixed(2)}%)`);
  }
  return { f, hideStart, hideEnd, showStart, showMid, showEnd };
}

/**
 * Pop: clears in a ripple, then scales/pops back in from small to full size.
 */
export function makePop(options = {}) {
  const {
    prefix = 'p',
    count = 24,
    phases = DEFAULT_PHASES,
    hideDur = phases.clearDur,
    buildDur = 1.55,
    fromScale = 0.25,
    overshoot = 1.12,
    fadeOnly = false,
  } = options;
  const rules = [];
  const frames = [];
  for (let b = 0; b < count; b += 1) {
    const w = windowFor(b, count, phases, buildDur, hideDur);
    const cls = `${prefix}-${b}`;
    frames.push(`@keyframes ${cls}{
0%,${pct(w.hideStart)}{opacity:1;transform:scale(1);animation-timing-function:ease-in}
${pct(w.hideEnd)}{opacity:0;transform:scale(${fromScale});animation-timing-function:linear}
${pct(w.showStart)}{opacity:0;transform:scale(${fromScale});animation-timing-function:ease-out}
${pct(w.showMid)}{opacity:1;transform:scale(${overshoot});animation-timing-function:ease-in-out}
${pct(w.showEnd)},100%{opacity:1;transform:scale(1)}
}`);
    rules.push(`.${cls}{animation:${cls} var(--cycle) linear infinite both}`);
  }
  return {
    count,
    prefix,
    css: `${rules.join('\n')}\n${frames.join('\n')}`,
    cls(fraction) {
      const b = quantize(fraction, count);
      return `anim ${prefix}-${b}`;
    },
    bucket(fraction) {
      return quantize(fraction, count);
    },
  };
}

/**
 * Fade/slide: used for text rows appearing beside popping squares.
 */
export function makeFade(options = {}) {
  const {
    prefix = 'f',
    count = 16,
    phases = DEFAULT_PHASES,
    hideDur = 0.65,
    buildDur = 1.8,
    shiftX = -8,
    shiftY = 0,
  } = options;
  const rules = [];
  const frames = [];
  for (let b = 0; b < count; b += 1) {
    const w = windowFor(b, count, phases, buildDur, hideDur);
    const cls = `${prefix}-${b}`;
    frames.push(`@keyframes ${cls}{
0%,${pct(w.hideStart)}{opacity:1;transform:translate(0px,0px);animation-timing-function:ease-in}
${pct(w.hideEnd)}{opacity:0;transform:translate(${shiftX}px,${shiftY}px);animation-timing-function:linear}
${pct(w.showStart)}{opacity:0;transform:translate(${shiftX}px,${shiftY}px);animation-timing-function:cubic-bezier(.2,.75,.3,1)}
${pct(w.showEnd)},100%{opacity:1;transform:translate(0px,0px)}
}`);
    rules.push(`.${cls}{animation:${cls} var(--cycle) linear infinite both}`);
  }
  return {
    count,
    prefix,
    css: `${rules.join('\n')}\n${frames.join('\n')}`,
    cls(fraction) {
      return `anim ${prefix}-${quantize(fraction, count)}`;
    },
    bucket(fraction) {
      return quantize(fraction, count);
    },
  };
}

/**
 * Drop: blocks fall into place from above with a tiny bounce.
 */
export function makeDrop(options = {}) {
  const {
    prefix = 'd',
    count = 24,
    phases = DEFAULT_PHASES,
    hideDur = phases.clearDur,
    buildDur = 1.9,
    dropFrom = -16,
    overshoot = 2.5,
  } = options;
  const rules = [];
  const frames = [];
  for (let b = 0; b < count; b += 1) {
    const w = windowFor(b, count, phases, buildDur, hideDur);
    const cls = `${prefix}-${b}`;
    frames.push(`@keyframes ${cls}{
0%,${pct(w.hideStart)}{opacity:1;transform:translateY(0px);animation-timing-function:ease-in}
${pct(w.hideEnd)}{opacity:0;transform:translateY(${dropFrom * 0.55}px);animation-timing-function:linear}
${pct(w.showStart)}{opacity:0;transform:translateY(${dropFrom}px);animation-timing-function:cubic-bezier(.25,.7,.35,1)}
${pct(w.showMid)}{opacity:1;transform:translateY(${overshoot}px);animation-timing-function:ease-out}
${pct(w.showEnd)},100%{opacity:1;transform:translateY(0px)}
}`);
    rules.push(`.${cls}{animation:${cls} var(--cycle) linear infinite both}`);
  }
  return {
    count,
    prefix,
    css: `${rules.join('\n')}\n${frames.join('\n')}`,
    cls(fraction) {
      return `anim ${prefix}-${quantize(fraction, count)}`;
    },
    bucket(fraction) {
      return quantize(fraction, count);
    },
  };
}

/**
 * Flip: card-like horizontal flip used by stack tiles and the link button.
 */
export function makeFlip(options = {}) {
  const {
    prefix = 'flip',
    count = 16,
    phases = DEFAULT_PHASES,
    hideDur = 0.9,
    buildDur = 2.3,
    overshoot = 1.06,
  } = options;
  const rules = [];
  const frames = [];
  for (let b = 0; b < count; b += 1) {
    const w = windowFor(b, count, phases, buildDur, hideDur);
    const cls = `${prefix}-${b}`;
    frames.push(`@keyframes ${cls}{
0%,${pct(w.hideStart)}{opacity:1;transform:scaleX(1);animation-timing-function:ease-in}
${pct(w.hideEnd)}{opacity:0;transform:scaleX(.04);animation-timing-function:linear}
${pct(w.showStart)}{opacity:0;transform:scaleX(.04);animation-timing-function:cubic-bezier(.2,.75,.3,1)}
${pct(w.showMid)}{opacity:1;transform:scaleX(${overshoot});animation-timing-function:ease-in-out}
${pct(w.showEnd)},100%{opacity:1;transform:scaleX(1)}
}`);
    rules.push(`.${cls}{animation:${cls} var(--cycle) linear infinite both}`);
  }
  return {
    count,
    prefix,
    css: `${rules.join('\n')}\n${frames.join('\n')}`,
    cls(fraction) {
      return `anim ${prefix}-${quantize(fraction, count)}`;
    },
  };
}

/** Shared SVG CSS preamble. */
export function baseCss(durationSeconds) {
  return `svg{--cycle:${durationSeconds}s}
text{font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.anim{transform-box:fill-box;transform-origin:center}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
}
