/**
 * Deterministic 9:16 vertical short-form video & ad safe-zone bounds
 * (canonical 1080x1920 reference canvas) plus CTA / overlay overlap check.
 */

export const REFERENCE_WIDTH = 1080;
export const REFERENCE_HEIGHT = 1920;

const PRESETS = Object.freeze([
  {
    id: 'tiktok-ad',
    name: 'TikTok In-Feed Ad',
    platform: 'TikTok',
    margins: { top: 150, bottom: 460, left: 64, right: 160 },
    cautionInsetPx: 40,
    hudNotes: {
      top: 'Status bar, Live/Search icons, Following / For You / Shop tabs.',
      bottom: 'Sponsored badge, ad caption, Shop Now CTA bar, audio ticker, navigation bar.',
      right: 'Profile avatar + follow button, like, comment, bookmark, share, spinning audio disc.',
      left: 'Left bezel buffer and safe gutter for ad text.',
    },
  },
  {
    id: 'tiktok-organic',
    name: 'TikTok Organic',
    platform: 'TikTok',
    margins: { top: 180, bottom: 360, left: 64, right: 160 },
    cautionInsetPx: 36,
    hudNotes: {
      top: 'Status bar, Search, Following / For You / Shop header.',
      bottom: 'Creator handle, 2-line caption, audio ticker, anchor tag, bottom tab bar.',
      right: 'Profile avatar, like, comment, bookmark, share, spinning audio disc.',
      left: 'Edge gutter protecting text on curved/notched screens.',
    },
  },
  {
    id: 'instagram-reels',
    name: 'Instagram Reels',
    platform: 'Instagram',
    margins: { top: 220, bottom: 420, left: 60, right: 150 },
    cautionInsetPx: 40,
    hudNotes: {
      top: 'Status bar, Reels dropdown title, camera icon.',
      bottom: 'Account handle + Follow pill, caption lines, CTA/Shop link, audio row.',
      right: 'Like, comment, share, menu dots, square audio cover.',
      left: 'Horizontal edge breathing room.',
    },
  },
  {
    id: 'youtube-shorts',
    name: 'YouTube Shorts',
    platform: 'YouTube',
    margins: { top: 170, bottom: 380, left: 56, right: 144 },
    cautionInsetPx: 36,
    hudNotes: {
      top: 'Status bar, Search, Cast/More icons, Shorts header.',
      bottom: 'Channel handle + Subscribe pill, title lines, sound ticker, progress scrub bar.',
      right: 'Like, dislike, comment, share, remix, audio thumbnail.',
      left: 'Horizontal edge margin.',
    },
  },
]);

function round4(n) {
  return Math.round(n * 10_000) / 10_000;
}

function scalePreset(preset, width, height) {
  const sx = width / REFERENCE_WIDTH;
  const sy = height / REFERENCE_HEIGHT;
  const top = Math.round(preset.margins.top * sy);
  const bottom = Math.round(preset.margins.bottom * sy);
  const left = Math.round(preset.margins.left * sx);
  const right = Math.round(preset.margins.right * sx);
  const insetX = Math.round(preset.cautionInsetPx * sx);
  const insetY = Math.round(preset.cautionInsetPx * sy);

  const safeRect = {
    x: left,
    y: top,
    width: Math.max(0, width - left - right),
    height: Math.max(0, height - top - bottom),
  };

  const cautionRect = {
    x: left + insetX,
    y: top + insetY,
    width: Math.max(0, safeRect.width - insetX * 2),
    height: Math.max(0, safeRect.height - insetY * 2),
  };

  return {
    id: preset.id,
    name: preset.name,
    platform: preset.platform,
    canvas: { width, height },
    marginsPx: { top, bottom, left, right },
    marginsRatio: {
      top: round4(preset.margins.top / REFERENCE_HEIGHT),
      bottom: round4(preset.margins.bottom / REFERENCE_HEIGHT),
      left: round4(preset.margins.left / REFERENCE_WIDTH),
      right: round4(preset.margins.right / REFERENCE_WIDTH),
    },
    safeRect,
    safeRectRatio: {
      x: round4(safeRect.x / width),
      y: round4(safeRect.y / height),
      width: round4(safeRect.width / width),
      height: round4(safeRect.height / height),
    },
    cautionRect,
    hudNotes: preset.hudNotes,
  };
}

function evaluateRect(scaled, rect) {
  const { width: cw, height: ch } = scaled.canvas;
  const rRight = rect.x + rect.width;
  const rBottom = rect.y + rect.height;

  const outOfBounds = {
    leftPx: Math.max(0, -rect.x),
    topPx: Math.max(0, -rect.y),
    rightPx: Math.max(0, rRight - cw),
    bottomPx: Math.max(0, rBottom - ch),
  };
  const isOutOfBounds = Object.values(outOfBounds).some((v) => v > 0);

  const sRight = scaled.safeRect.x + scaled.safeRect.width;
  const sBottom = scaled.safeRect.y + scaled.safeRect.height;
  const dangerOverlapPx = {
    top: Math.max(0, scaled.safeRect.y - rect.y),
    bottom: Math.max(0, rBottom - sBottom),
    left: Math.max(0, scaled.safeRect.x - rect.x),
    right: Math.max(0, rRight - sRight),
  };
  const overlapsDanger = Object.entries(dangerOverlapPx)
    .filter(([, px]) => px > 0)
    .map(([edge]) => edge);

  const cRight = scaled.cautionRect.x + scaled.cautionRect.width;
  const cBottom = scaled.cautionRect.y + scaled.cautionRect.height;
  const cautionOverlapPx = {
    top: Math.max(0, scaled.cautionRect.y - rect.y),
    bottom: Math.max(0, rBottom - cBottom),
    left: Math.max(0, scaled.cautionRect.x - rect.x),
    right: Math.max(0, rRight - cRight),
  };
  const overlapsCaution = Object.entries(cautionOverlapPx)
    .filter(([, px]) => px > 0)
    .map(([edge]) => edge);

  let status = 'safe';
  if (isOutOfBounds) status = 'out_of_bounds';
  else if (overlapsDanger.length > 0) status = 'danger';
  else if (overlapsCaution.length > 0) status = 'caution';

  const fitsSafeWidth = rect.width <= scaled.safeRect.width;
  const fitsSafeHeight = rect.height <= scaled.safeRect.height;

  return {
    label: rect.label ?? null,
    status,
    safe: status === 'safe' || status === 'caution',
    strictlyInsideCaution: status === 'safe',
    fitsSafeBox: fitsSafeWidth && fitsSafeHeight,
    overlappingDangerEdges: overlapsDanger,
    dangerOverlapPx,
    overlappingCautionEdges: overlapsCaution,
    outOfBoundsPx: outOfBounds,
    suggestedShiftPx: {
      dx: dangerOverlapPx.left > 0 && dangerOverlapPx.right === 0
        ? dangerOverlapPx.left
        : dangerOverlapPx.right > 0 && dangerOverlapPx.left === 0
          ? -dangerOverlapPx.right
          : 0,
      dy: dangerOverlapPx.top > 0 && dangerOverlapPx.bottom === 0
        ? dangerOverlapPx.top
        : dangerOverlapPx.bottom > 0 && dangerOverlapPx.top === 0
          ? -dangerOverlapPx.bottom
          : 0,
    },
  };
}

/**
 * Return safe-zone bounds for one or all 9:16 vertical ad/video platforms,
 * with optional overlap verification for a CTA/text rectangle.
 * @param {{
 *   preset?: 'all'|'tiktok-ad'|'tiktok-organic'|'instagram-reels'|'youtube-shorts',
 *   canvasWidth?: number,
 *   canvasHeight?: number,
 *   checkRect?: { x: number, y: number, width: number, height: number, label?: string },
 * }} [params]
 */
export function getAdSafeZones({
  preset = 'all',
  canvasWidth = REFERENCE_WIDTH,
  canvasHeight = REFERENCE_HEIGHT,
  checkRect,
} = {}) {
  const selected = preset === 'all' ? PRESETS : PRESETS.filter((p) => p.id === preset);
  const presets = selected.map((p) => {
    const scaled = scalePreset(p, canvasWidth, canvasHeight);
    if (checkRect) {
      scaled.rectCheck = evaluateRect(scaled, checkRect);
    }
    return scaled;
  });

  const result = {
    referenceCanvas: { width: REFERENCE_WIDTH, height: REFERENCE_HEIGHT },
    canvas: { width: canvasWidth, height: canvasHeight },
    presets,
  };

  if (presets.length > 1) {
    const maxTop = Math.max(...presets.map((p) => p.marginsPx.top));
    const maxBottom = Math.max(...presets.map((p) => p.marginsPx.bottom));
    const maxLeft = Math.max(...presets.map((p) => p.marginsPx.left));
    const maxRight = Math.max(...presets.map((p) => p.marginsPx.right));
    result.universalSafeRect = {
      x: maxLeft,
      y: maxTop,
      width: Math.max(0, canvasWidth - maxLeft - maxRight),
      height: Math.max(0, canvasHeight - maxTop - maxBottom),
      marginsPx: { top: maxTop, bottom: maxBottom, left: maxLeft, right: maxRight },
    };
  }

  return result;
}
