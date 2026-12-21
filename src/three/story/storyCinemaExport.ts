export type StoryRenderResolutionId = '720p' | '1080p' | '1440p' | '4k';
export type StoryRenderFormat = 'webm' | 'mp4' | 'pngZip';
export type StoryRenderQualityId = 'standard' | 'high' | 'master';
export type StoryRenderSupersample = 1 | 1.5 | 2;
export type StoryRenderMotionBlurSamples = 1 | 2 | 4;
export type StoryRenderRangeMode = 'full' | 'custom';

export interface StoryRenderExportSettings {
  resolution: StoryRenderResolutionId;
  fps: 24 | 30 | 60;
  format: StoryRenderFormat;
  quality: StoryRenderQualityId;
  supersample: StoryRenderSupersample;
  motionBlurSamples: StoryRenderMotionBlurSamples;
  rangeMode: StoryRenderRangeMode;
  /** Normalized 0..1 start position when rangeMode is 'custom' */
  rangeStart: number;
  /** Normalized 0..1 end position when rangeMode is 'custom' */
  rangeEnd: number;
  /** Warmup frames before capturing a single still so temporal passes settle */
  stillWarmupFrames: number;
}

export interface StoryRenderProgress {
  phase: 'preparing' | 'rendering' | 'encoding' | 'zipping';
  currentFrame: number;
  totalFrames: number;
  percent: number;
  elapsedSec: number;
  etaSec: number;
  width: number;
  height: number;
}

export interface StoryRenderResult {
  url: string;
  filename: string;
  format: StoryRenderFormat;
  mimeType: string;
  width: number;
  height: number;
  fps: number;
  frameCount: number;
  durationSec: number;
  sizeBytes: number;
  elapsedSec: number;
  usedFallbackMime?: boolean;
}

export interface StoryStillPreviewResult {
  dataUrl: string;
  width: number;
  height: number;
  internalWidth: number;
  internalHeight: number;
  renderMs: number;
  supersample: StoryRenderSupersample;
  samples: StoryRenderMotionBlurSamples;
  capturedAt: number;
  playheadSec: number;
}

export interface StoryExportDimensions {
  width: number;
  height: number;
  internalWidth: number;
  internalHeight: number;
  aspect: number;
  clampedByGpu: boolean;
}

export interface StoryMimeSelection {
  mimeType: string;
  extension: 'webm' | 'mp4';
  usedFallback: boolean;
}

const RESOLUTION_LONG_EDGE: Record<StoryRenderResolutionId, number> = {
  '720p': 1280,
  '1080p': 1920,
  '1440p': 2560,
  '4k': 3840,
};

const QUALITY_BITRATE_BPS: Record<StoryRenderQualityId, number> = {
  standard: 8_000_000,
  high: 16_000_000,
  master: 32_000_000,
};

export function createDefaultStoryRenderExport(): StoryRenderExportSettings {
  return {
    resolution: '1080p',
    fps: 24,
    format: 'webm',
    quality: 'high',
    supersample: 1,
    motionBlurSamples: 1,
    rangeMode: 'full',
    rangeStart: 0,
    rangeEnd: 1,
    stillWarmupFrames: 3,
  };
}

function roundToEven(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

/**
 * Computes even output dimensions matching the Story framing aspect ratio
 * and internal SSAA render dimensions clamped safely to the GPU texture limit.
 */
export function computeStoryExportDimensions(
  resolution: StoryRenderResolutionId,
  targetAspect: number | null | undefined,
  fallbackAspect: number,
  supersample: StoryRenderSupersample = 1,
  maxTextureSize = 3840,
): StoryExportDimensions {
  const safeMax = Math.max(640, Math.min(8192, Math.floor(maxTextureSize)));
  const safeAspect =
    typeof targetAspect === 'number' && Number.isFinite(targetAspect) && targetAspect > 0.1
      ? targetAspect
      : Number.isFinite(fallbackAspect) && fallbackAspect > 0.1
        ? fallbackAspect
        : 16 / 9;

  const longEdge = RESOLUTION_LONG_EDGE[resolution] ?? 1920;
  let width: number;
  let height: number;
  if (safeAspect >= 1) {
    width = longEdge;
    height = longEdge / safeAspect;
  } else {
    height = longEdge;
    width = longEdge * safeAspect;
  }

  let clampedByGpu = false;
  if (width > safeMax || height > safeMax) {
    const scale = Math.min(safeMax / width, safeMax / height);
    width *= scale;
    height *= scale;
    clampedByGpu = true;
  }

  const outW = roundToEven(width);
  const outH = roundToEven(height);

  let internalW = outW * supersample;
  let internalH = outH * supersample;
  if (internalW > safeMax || internalH > safeMax) {
    const scale = Math.min(safeMax / internalW, safeMax / internalH);
    internalW *= scale;
    internalH *= scale;
    clampedByGpu = true;
  }

  return {
    width: outW,
    height: outH,
    internalWidth: Math.max(outW, roundToEven(internalW)),
    internalHeight: Math.max(outH, roundToEven(internalH)),
    aspect: outW / outH,
    clampedByGpu,
  };
}

export function getVideoBitrate(quality: StoryRenderQualityId): number {
  return QUALITY_BITRATE_BPS[quality] ?? QUALITY_BITRATE_BPS.high;
}

export function pickSupportedVideoMime(preferredFormat: 'webm' | 'mp4'): StoryMimeSelection {
  const hasRecorder = typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function';

  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1',
    'video/mp4',
  ];
  const webmCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];

  const primary = preferredFormat === 'mp4' ? mp4Candidates : webmCandidates;
  const fallback = preferredFormat === 'mp4' ? webmCandidates : mp4Candidates;

  if (hasRecorder) {
    for (const mime of primary) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return {
          mimeType: mime,
          extension: preferredFormat,
          usedFallback: false,
        };
      }
    }
    for (const mime of fallback) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return {
          mimeType: mime,
          extension: preferredFormat === 'mp4' ? 'webm' : 'mp4',
          usedFallback: true,
        };
      }
    }
  }

  return {
    mimeType: 'video/webm',
    extension: 'webm',
    usedFallback: preferredFormat === 'mp4',
  };
}

export function resolveExportRange(
  settings: Pick<StoryRenderExportSettings, 'rangeMode' | 'rangeStart' | 'rangeEnd'>,
  clipDurationSec: number,
): { startSec: number; endSec: number; durationSec: number } {
  const safeDuration = Math.max(0.25, Number.isFinite(clipDurationSec) ? clipDurationSec : 5);
  if (settings.rangeMode !== 'custom') {
    return { startSec: 0, endSec: safeDuration, durationSec: safeDuration };
  }
  const a = Math.max(0, Math.min(1, settings.rangeStart));
  const b = Math.max(0, Math.min(1, settings.rangeEnd));
  const startNorm = Math.min(a, b);
  const endNorm = Math.max(a, b);
  const startSec = startNorm * safeDuration;
  const endSec = Math.max(startSec + 1 / 24, endNorm * safeDuration);
  return {
    startSec,
    endSec: Math.min(safeDuration, endSec),
    durationSec: Math.max(1 / 24, Math.min(safeDuration, endSec) - startSec),
  };
}

export function estimateExportSizeMb(
  settings: StoryRenderExportSettings,
  clipDurationSec: number,
): number {
  const { durationSec } = resolveExportRange(settings, clipDurationSec);
  if (settings.format === 'pngZip') {
    const frames = Math.max(1, Math.round(durationSec * settings.fps));
    const longEdge = RESOLUTION_LONG_EDGE[settings.resolution] ?? 1920;
    const perFrameMb = (longEdge / 1920) ** 2 * 1.45;
    return Math.max(0.1, frames * perFrameMb);
  }
  const bitrateBps = getVideoBitrate(settings.quality);
  return Math.max(0.1, (bitrateBps * durationSec) / 8 / (1024 * 1024));
}

export function formatDurationCompact(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  if (mins <= 0) return `${rem}s`;
  return `${mins}m ${String(rem).padStart(2, '0')}s`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function downloadBlobUrl(url: string, filename: string): void {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function buildStoryExportFilename(prefix: string, ext: string): string {
  const safePrefix = prefix
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'story-render';
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `${safePrefix}-${stamp}.${ext}`;
}
