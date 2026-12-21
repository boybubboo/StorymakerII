import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Check,
  Circle,
  Cpu,
  Crosshair,
  GripHorizontal,
  Mic,
  MicOff,
  Sparkles,
  Square,
  Sun,
  Timer,
  Upload,
  X,
} from 'lucide-react';
import type { FaceParams, MouthShape } from '../../three/animation/voiceDirector';
import type { AudioClipMeta } from '../../types/maker';
import type { StoryFaceHeadPose } from '../../types/story';
import {
  DEFAULT_LIVE_FACE_INVERT,
  LocalGnmFaceTracker,
  type GnmOnnxModelInfo,
  type LiveFaceCalibrationProfile,
  type LiveFaceCaptureFrame,
  type LiveFaceInvertOptions,
  type LiveFaceRigTuning,
} from '../../three/facialRig/gnmFaceTracker';
import { analyzeUploadedAudio, saveAudioRecord } from '../../utils/audio/audioVault';
import { uid } from '../../utils/terrain';

export interface RecordedLiveFaceFrame {
  time: number;
  faceParams: Partial<FaceParams>;
  mouthShape: Partial<MouthShape>;
  faceHeadPose: StoryFaceHeadPose;
}

export interface RecordedLiveFaceVoice {
  audioClipId: string;
  name: string;
  startTimeNorm: number;
  durationSec: number;
}

interface StoryLiveFaceCamOverlayProps {
  characterId: string;
  characterName: string;
  playheadRef: React.MutableRefObject<number>;
  sceneDuration: number;
  isPlaying: boolean;
  liveFaceCaptureRef: React.MutableRefObject<LiveFaceCaptureFrame | null>;
  onSetIsPlaying: (playing: boolean) => void;
  onCommitRecordedFrames: (
    charId: string,
    frames: RecordedLiveFaceFrame[],
    voiceRecording?: RecordedLiveFaceVoice
  ) => void;
  tuning?: LiveFaceRigTuning;
  calibration?: LiveFaceCalibrationProfile | null;
  recenterRequestNonce?: number;
  onZeroNeutralFace?: (baselines: Record<string, number>) => void;
  onToggleLowLightBoost?: () => void;
  onClose: () => void;
}

const PREFS_STORAGE_KEY = 'maker_live_face_cam_prefs_v1';

const MIRROR_PRESET: LiveFaceInvertOptions = {
  turnLR: false,
  tiltFB: false,
  tiltLR: false,
  eyeGaze: false,
  mirrorFace: false,
};

const ACTOR_PRESET: LiveFaceInvertOptions = {
  turnLR: true,
  tiltFB: false,
  tiltLR: true,
  eyeGaze: true,
  mirrorFace: true,
};

interface StoredLiveFacePrefs {
  invert: LiveFaceInvertOptions;
  recordVoice: boolean;
  countdownEnabled: boolean;
}

function loadLiveFacePrefs(): StoredLiveFacePrefs {
  const fallback: StoredLiveFacePrefs = {
    invert: { ...DEFAULT_LIVE_FACE_INVERT },
    recordVoice: true,
    countdownEnabled: true,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<StoredLiveFacePrefs>;
    const inv = parsed.invert;
    return {
      invert: {
        turnLR: Boolean(inv?.turnLR ?? fallback.invert.turnLR),
        tiltFB: Boolean(inv?.tiltFB ?? fallback.invert.tiltFB),
        tiltLR: Boolean(inv?.tiltLR ?? fallback.invert.tiltLR),
        eyeGaze: Boolean(inv?.eyeGaze ?? fallback.invert.eyeGaze),
        mirrorFace: Boolean(inv?.mirrorFace ?? fallback.invert.mirrorFace),
      },
      recordVoice:
        typeof parsed.recordVoice === 'boolean' ? parsed.recordVoice : fallback.recordVoice,
      countdownEnabled:
        typeof parsed.countdownEnabled === 'boolean'
          ? parsed.countdownEnabled
          : fallback.countdownEnabled,
    };
  } catch {
    return fallback;
  }
}

function saveLiveFacePrefs(prefs: StoredLiveFacePrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function invertOptionsEqual(a: LiveFaceInvertOptions, b: LiveFaceInvertOptions): boolean {
  return (
    a.turnLR === b.turnLR &&
    a.tiltFB === b.tiltFB &&
    a.tiltLR === b.tiltLR &&
    a.eyeGaze === b.eyeGaze &&
    a.mirrorFace === b.mirrorFace
  );
}

function pickSupportedAudioMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

function playCountdownPip(freqHz: number): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freqHz;
    gain.gain.setValueAtTime(0.055, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.075);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 150);
  } catch {
    // Audio feedback is purely optional
  }
}

export const StoryLiveFaceCamOverlay: React.FC<StoryLiveFaceCamOverlayProps> = ({
  characterId,
  characterName,
  playheadRef,
  sceneDuration,
  isPlaying,
  liveFaceCaptureRef,
  onSetIsPlaying,
  onCommitRecordedFrames,
  tuning,
  calibration = null,
  recenterRequestNonce = 0,
  onZeroNeutralFace,
  onToggleLowLightBoost,
  onClose,
}) => {
  const initialPrefsRef = useRef<StoredLiveFacePrefs | null>(null);
  if (!initialPrefsRef.current) {
    initialPrefsRef.current = loadLiveFacePrefs();
  }

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const trackerRef = useRef<LocalGnmFaceTracker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Voice recording & live VU meter refs
  const micStreamRef = useRef<MediaStream | null>(null);
  const micAudioCtxRef = useRef<AudioContext | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micAnalyserBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const micMeterFillRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const countdownTimerRef = useRef<number | null>(null);

  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [hasFace, setHasFace] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [micActiveInTake, setMicActiveInTake] = useState(false);
  const [micWarning, setMicWarning] = useState<string | null>(null);
  const [showMeshDots, setShowMeshDots] = useState(true);
  const [onnxModel, setOnnxModel] = useState<GnmOnnxModelInfo | null>(null);
  const [onnxLoading, setOnnxLoading] = useState(false);
  const [onnxError, setOnnxError] = useState<string | null>(null);
  const [recordedCount, setRecordedCount] = useState(0);
  const [invertMenuOpen, setInvertMenuOpen] = useState(false);
  const [zeroState, setZeroState] = useState<'idle' | 'sampling' | 'done'>('idle');
  const zeroDoneTimerRef = useRef<number | null>(null);
  const zeroRafRef = useRef<number>(0);

  const [invertOpts, setInvertOpts] = useState<LiveFaceInvertOptions>(
    () => initialPrefsRef.current!.invert
  );
  const [recordVoice, setRecordVoice] = useState<boolean>(
    () => initialPrefsRef.current!.recordVoice
  );
  const [countdownEnabled, setCountdownEnabled] = useState<boolean>(
    () => initialPrefsRef.current!.countdownEnabled
  );

  // Draggable corner mirror offset (anchored bottom-right by default)
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  // Mutable recording refs so 60fps loop stays allocation-light
  const recordingRef = useRef(false);
  const committingRef = useRef(false);
  const recordedFramesRef = useRef<RecordedLiveFaceFrame[]>([]);
  const lastRecTimeRef = useRef(-1);
  const recStartPlayheadRef = useRef(0);
  const recStartWallMsRef = useRef(0);
  const showMeshDotsRef = useRef(showMeshDots);
  showMeshDotsRef.current = showMeshDots;
  const invertOptsRef = useRef(invertOpts);
  invertOptsRef.current = invertOpts;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const sceneDurationRef = useRef(sceneDuration);
  sceneDurationRef.current = sceneDuration;
  const tuningRef = useRef<LiveFaceRigTuning | undefined>(tuning);
  tuningRef.current = tuning;
  const calibrationRef = useRef<LiveFaceCalibrationProfile | null>(calibration);
  calibrationRef.current = calibration;

  useEffect(() => {
    if (recenterRequestNonce > 0) {
      trackerRef.current?.recenterNeutralPose();
    }
  }, [recenterRequestNonce]);

  // Persist user preferences automatically across sessions
  useEffect(() => {
    saveLiveFacePrefs({
      invert: invertOpts,
      recordVoice,
      countdownEnabled,
    });
  }, [invertOpts, recordVoice, countdownEnabled]);

  const cleanupMicResources = () => {
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    if (micAudioCtxRef.current) {
      void micAudioCtxRef.current.close().catch(() => {});
      micAudioCtxRef.current = null;
    }
    micAnalyserRef.current = null;
    micAnalyserBufRef.current = null;
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    setMicActiveInTake(false);
  };

  const cancelCountdown = () => {
    if (countdownTimerRef.current !== null) {
      window.clearTimeout(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
    cleanupMicResources();
  };

  const stopRecordingAndCommit = async (closeAfter: boolean) => {
    if (committingRef.current) return;
    committingRef.current = true;
    setIsCommitting(true);

    recordingRef.current = false;
    setIsRecording(false);
    onSetIsPlaying(false);

    const frames = recordedFramesRef.current;
    recordedFramesRef.current = [];
    lastRecTimeRef.current = -1;
    setRecordedCount(0);

    const startTimeNorm = recStartPlayheadRef.current;
    const elapsedSec = Math.max(0.15, (performance.now() - recStartWallMsRef.current) / 1000);

    let voiceRecording: RecordedLiveFaceVoice | undefined;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        const blob = await new Promise<Blob | null>((resolve) => {
          const fallbackTimer = window.setTimeout(() => {
            resolve(
              audioChunksRef.current.length > 0
                ? new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' })
                : null
            );
          }, 1500);
          recorder.onstop = () => {
            window.clearTimeout(fallbackTimer);
            resolve(
              audioChunksRef.current.length > 0
                ? new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' })
                : null
            );
          };
          try {
            recorder.stop();
          } catch {
            window.clearTimeout(fallbackTimer);
            resolve(null);
          }
        });

        if (blob && blob.size > 0) {
          const buf = await blob.arrayBuffer();
          const analysis = await analyzeUploadedAudio(buf, blob.type || 'audio/webm');
          const durationSec = Math.max(0.15, analysis.durationSec || elapsedSec);
          const audioClipId = `audio_${uid()}`;
          const timeTag = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });
          const clipName = `${characterName} Voice (${timeTag})`;
          const meta: AudioClipMeta = {
            id: audioClipId,
            name: clipName,
            kind: 'sfx',
            category: 'custom',
            source: 'recorded',
            mimeType: blob.type || 'audio/webm',
            byteSize: buf.byteLength,
            durationSec,
            loop: false,
            trimStartSec: 0,
            trimEndSec: durationSec,
            fadeInSec: 0.015,
            fadeOutSec: 0.03,
            fadeCurve: 'smooth',
            loopCrossfadeSec: 0,
            volume: 1,
            waveformPeaks: analysis.peaks,
            createdAt: new Date().toISOString(),
          };
          await saveAudioRecord(meta, buf);
          voiceRecording = {
            audioClipId,
            name: clipName,
            startTimeNorm,
            durationSec,
          };
        }
      } catch {
        // If audio encode fails, still commit facial animation frames cleanly
      }
    }

    cleanupMicResources();

    if (frames.length > 0 || voiceRecording) {
      onCommitRecordedFrames(characterId, frames, voiceRecording);
    }

    committingRef.current = false;
    setIsCommitting(false);

    if (closeAfter) {
      liveFaceCaptureRef.current = null;
      onClose();
    }
  };

  // Auto-commit cleanly if the timeline hits the end and stops playback while recording
  const prevIsPlayingRef = useRef(isPlaying);
  useEffect(() => {
    const wasPlaying = prevIsPlayingRef.current;
    prevIsPlayingRef.current = isPlaying;
    if (wasPlaying && !isPlaying && recordingRef.current && !committingRef.current) {
      void stopRecordingAndCommit(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying]);

  useEffect(() => {
    let cancelled = false;
    let rafId = 0;

    const startCameraAndTracker = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Webcam access is not available in this browser.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 480 },
            height: { ideal: 360 },
            frameRate: { ideal: 30, max: 60 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => {});
        }

        const tracker = new LocalGnmFaceTracker();
        trackerRef.current = tracker;
        await tracker.init();

        if (cancelled) {
          tracker.dispose();
          return;
        }

        setStatus('ready');

        let lastFaceUiState = false;
        const loop = (nowMs: number) => {
          if (cancelled) return;
          const vid = videoRef.current;
          const trk = trackerRef.current;
          if (vid && trk) {
            const frame = trk.processVideoFrame(vid, nowMs, {
              smoothing: tuningRef.current?.smoothing ?? 0.34,
              expressionGain: 1.0,
              headGain: 1.0,
              invert: invertOptsRef.current,
              tuning: tuningRef.current,
              calibration: calibrationRef.current,
            });
            if (frame) {
              liveFaceCaptureRef.current = frame;
              if (frame.hasFace !== lastFaceUiState) {
                lastFaceUiState = frame.hasFace;
                setHasFace(frame.hasFace);
              }

              // Draw lightweight mirrored landmark dots on the corner canvas
              const canvas = canvasRef.current;
              if (canvas) {
                const ctx = canvas.getContext('2d');
                if (ctx) {
                  ctx.clearRect(0, 0, canvas.width, canvas.height);
                  if (showMeshDotsRef.current && frame.hasFace && frame.landmarks2D) {
                    ctx.fillStyle = recordingRef.current
                      ? 'rgba(248, 113, 113, 0.85)'
                      : 'rgba(134, 239, 172, 0.82)';
                    for (let i = 0; i < frame.landmarks2D.length; i++) {
                      const pt = frame.landmarks2D[i];
                      // Mirrored horizontally to match scale-x-[-1] video
                      const px = (1 - pt.x) * canvas.width;
                      const py = pt.y * canvas.height;
                      ctx.fillRect(px - 1, py - 1, 2, 2);
                    }
                  }
                }
              }

              // Update tiny live mic VU meter DOM bar without React re-renders
              if (
                recordingRef.current &&
                micAnalyserRef.current &&
                micAnalyserBufRef.current &&
                micMeterFillRef.current
              ) {
                micAnalyserRef.current.getByteTimeDomainData(micAnalyserBufRef.current);
                let sumSq = 0;
                const buf = micAnalyserBufRef.current;
                for (let i = 0; i < buf.length; i++) {
                  const norm = (buf[i] - 128) / 128;
                  sumSq += norm * norm;
                }
                const rms = Math.sqrt(sumSq / buf.length);
                const pct = Math.min(100, Math.max(8, Math.round(rms * 380)));
                micMeterFillRef.current.style.width = `${pct}%`;
              }

              // Sample smoothed keyframes (~15 fps) onto the Live Face Cam animation layer while recording
              if (recordingRef.current && isPlayingRef.current && frame.hasFace) {
                const recT = Number(playheadRef.current.toFixed(3));
                const dur = Math.max(1, sceneDurationRef.current);
                const secSinceLast =
                  lastRecTimeRef.current < 0
                    ? 999
                    : Math.abs(recT - lastRecTimeRef.current) * dur;
                if (secSinceLast >= 0.065) {
                  lastRecTimeRef.current = recT;
                  recordedFramesRef.current.push({
                    time: recT,
                    faceParams: { ...frame.faceParams },
                    mouthShape: {
                      ...frame.mouthShape,
                      morphOverrides: frame.mouthShape.morphOverrides
                        ? { ...frame.mouthShape.morphOverrides }
                        : undefined,
                    },
                    faceHeadPose: { ...frame.headPose },
                  });
                  setRecordedCount(recordedFramesRef.current.length);
                }
              }
            }
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch (err) {
        if (cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Could not start webcam or local face tracking.';
        setErrorMsg(msg);
        setStatus('error');
      }
    };

    void startCameraAndTracker();

    return () => {
      cancelled = true;
      if (countdownTimerRef.current !== null) {
        window.clearTimeout(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      if (rafId) cancelAnimationFrame(rafId);
      liveFaceCaptureRef.current = null;
      if (trackerRef.current) {
        trackerRef.current.dispose();
        trackerRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      cleanupMicResources();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    setOffset({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handleDragPointerUp = () => {
    dragRef.current = null;
  };

  const prepareMicIfNeeded = async (): Promise<boolean> => {
    setMicWarning(null);
    if (!recordVoice) {
      cleanupMicResources();
      return false;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicWarning('Mic unavailable — recording face only');
      return false;
    }
    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = micStream;

      // Setup lightweight analyser for live voice level meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(micStream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        micAudioCtxRef.current = audioCtx;
        micAnalyserRef.current = analyser;
        micAnalyserBufRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      }

      const preferredMime = pickSupportedAudioMime();
      const recorder = preferredMime
        ? new MediaRecorder(micStream, { mimeType: preferredMime })
        : new MediaRecorder(micStream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      mediaRecorderRef.current = recorder;
      setMicActiveInTake(true);
      return true;
    } catch {
      cleanupMicResources();
      setMicWarning('Mic permission declined — recording face only');
      return false;
    }
  };

  const beginRecordingNow = () => {
    recordedFramesRef.current = [];
    lastRecTimeRef.current = -1;
    setRecordedCount(0);
    recStartPlayheadRef.current = playheadRef.current;
    recStartWallMsRef.current = performance.now();

    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'inactive') {
      try {
        mediaRecorderRef.current.start(200);
      } catch {
        cleanupMicResources();
      }
    }

    recordingRef.current = true;
    setIsRecording(true);
    onSetIsPlaying(true);
  };

  const handleToggleRecord = async () => {
    if (isCommitting) return;

    // Cancel active countdown
    if (countdown !== null) {
      cancelCountdown();
      return;
    }

    // Stop active recording and commit take
    if (recordingRef.current) {
      await stopRecordingAndCommit(true);
      return;
    }

    // Warm up microphone before countdown starts so permission prompt doesn't cut into countdown
    await prepareMicIfNeeded();

    if (!countdownEnabled) {
      beginRecordingNow();
      return;
    }

    const runStep = (step: number) => {
      setCountdown(step);
      playCountdownPip(step === 1 ? 740 : 580);
      countdownTimerRef.current = window.setTimeout(() => {
        if (step > 1) {
          runStep(step - 1);
        } else {
          countdownTimerRef.current = null;
          setCountdown(null);
          beginRecordingNow();
        }
      }, 850);
    };
    runStep(3);
  };

  const handleLoadOnnxFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !trackerRef.current) return;
    setOnnxLoading(true);
    setOnnxError(null);
    try {
      const info = await trackerRef.current.loadCustomGnmOnnxModel(file);
      setOnnxModel(info);
    } catch (err) {
      setOnnxError(
        err instanceof Error ? err.message : 'Could not load ONNX model in WebGPU/WASM.'
      );
    } finally {
      setOnnxLoading(false);
    }
  };

  const handleZeroNeutralFace = () => {
    if (zeroState === 'sampling') return;
    trackerRef.current?.recenterNeutralPose();
    if (!onZeroNeutralFace) {
      setZeroState('done');
      if (zeroDoneTimerRef.current !== null) window.clearTimeout(zeroDoneTimerRef.current);
      zeroDoneTimerRef.current = window.setTimeout(() => setZeroState('idle'), 1200);
      return;
    }

    setZeroState('sampling');
    const samples: Record<string, number[]> = {};
    const startMs = performance.now();
    const durationMs = 320;

    const collect = (now: number) => {
      const raw = liveFaceCaptureRef.current?.rawBlendshapes;
      if (liveFaceCaptureRef.current?.hasFace && raw) {
        for (const [k, v] of Object.entries(raw)) {
          if (typeof v === 'number' && Number.isFinite(v)) {
            if (!samples[k]) samples[k] = [];
            samples[k].push(v);
          }
        }
      }
      if (now - startMs < durationMs) {
        zeroRafRef.current = requestAnimationFrame(collect);
        return;
      }

      const baselines: Record<string, number> = {};
      for (const [k, arr] of Object.entries(samples)) {
        if (arr.length === 0) continue;
        arr.sort((a, b) => a - b);
        const mid = arr[Math.floor(arr.length * 0.5)];
        baselines[k] = Math.round(mid * 1000) / 1000;
      }
      if (Object.keys(baselines).length > 0) {
        onZeroNeutralFace(baselines);
      }
      setZeroState('done');
      if (zeroDoneTimerRef.current !== null) window.clearTimeout(zeroDoneTimerRef.current);
      zeroDoneTimerRef.current = window.setTimeout(() => setZeroState('idle'), 1300);
    };

    zeroRafRef.current = requestAnimationFrame(collect);
  };

  useEffect(() => {
    return () => {
      if (zeroRafRef.current) cancelAnimationFrame(zeroRafRef.current);
      if (zeroDoneTimerRef.current !== null) window.clearTimeout(zeroDoneTimerRef.current);
    };
  }, []);

  const isMirrorPreset = invertOptionsEqual(invertOpts, MIRROR_PRESET);
  const isActorPreset = invertOptionsEqual(invertOpts, ACTOR_PRESET);
  const anyAxisInverted = Object.values(invertOpts).some(Boolean);

  return (
    <div
      aria-label="Live Face Cam"
      style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0)` }}
      className="pointer-events-auto absolute bottom-3 right-3 z-30 w-[264px] rounded-2xl overflow-hidden bg-[#0A1710]/92 backdrop-blur-md border border-[#365B43] shadow-[0_14px_34px_rgba(0,0,0,0.55)] text-[#F3F5FA] select-none"
    >
      {/* Slim draggable header */}
      <div
        onPointerDown={handleDragPointerDown}
        onPointerMove={handleDragPointerMove}
        onPointerUp={handleDragPointerUp}
        onPointerCancel={handleDragPointerUp}
        className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 bg-[#0F2217]/90 border-b border-[#2A4936] cursor-grab active:cursor-grabbing"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              isRecording
                ? 'bg-[#EF4444] animate-pulse shadow-[0_0_8px_#EF4444]'
                : countdown !== null
                ? 'bg-[#F3C454] animate-pulse shadow-[0_0_8px_#F3C454]'
                : hasFace
                ? 'bg-[#22C55E] shadow-[0_0_8px_#22C55E]'
                : 'bg-[#F3C454]'
            }`}
          />
          <GripHorizontal size={11} className="text-[#7EA38B] shrink-0" />
          <span className="text-[11px] font-bold truncate text-[#E7F4EB]">
            {characterName}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleLowLightBoost && (
            <button
              type="button"
              onClick={onToggleLowLightBoost}
              title={
                tuning?.lowLightBoost
                  ? 'Low-Light Boost is ON (click to turn off)'
                  : 'Turn on Low-Light Boost for dim rooms'
              }
              aria-label={
                tuning?.lowLightBoost ? 'Disable Low-Light Boost' : 'Enable Low-Light Boost'
              }
              className={`p-1 rounded-md border transition-colors ${
                tuning?.lowLightBoost
                  ? 'bg-[#31260F] border-[#F3C454] text-[#F3C454] shadow-[0_0_8px_rgba(243,196,84,0.35)]'
                  : 'bg-[#152B1E] border-[#2A4E38] text-[#84A992] hover:text-[#F3C454] hover:border-[#F3C454]/60'
              }`}
            >
              <Sun size={11} />
            </button>
          )}
          <span
            className="px-1.5 py-0.5 rounded-md text-[9px] font-extrabold uppercase tracking-wide bg-[#152B1E] text-[#86EFAC] border border-[#2A4E38]"
            title={
              onnxModel
                ? `GNM ONNX (${onnxModel.fileName}) on ${onnxModel.provider.toUpperCase()}`
                : 'Local browser GPU Face Landmarker + OpenXR/ARKit blendshapes'
            }
          >
            {onnxModel
              ? `GNM · ${onnxModel.provider === 'webgpu' ? 'WebGPU' : 'WASM'}`
              : 'Local GPU'}
          </span>
          <button
            type="button"
            onClick={() => {
              if (countdown !== null) {
                cancelCountdown();
              }
              if (recordingRef.current) {
                void stopRecordingAndCommit(true);
              } else {
                liveFaceCaptureRef.current = null;
                onClose();
              }
            }}
            title="Close Live Face Cam"
            aria-label="Close Live Face Cam"
            className="p-0.5 rounded-md text-[#A6C4B0] hover:text-white hover:bg-[#1B3726] transition-colors"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {/* Mirrored webcam preview + subtle landmark overlay */}
      <div className="relative aspect-[4/3] w-full bg-[#050C08] overflow-hidden">
        <video
          ref={videoRef}
          playsInline
          muted
          className={`w-full h-full object-cover scale-x-[-1] transition-[filter] duration-150 ${
            tuning?.lowLightBoost ? 'brightness-125 contrast-125' : ''
          }`}
        />
        <canvas
          ref={canvasRef}
          width={264}
          height={198}
          className="pointer-events-none absolute inset-0 w-full h-full"
        />

        {status === 'loading' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#07120C]/85 px-4 text-center">
            <Camera size={18} className="text-[#86EFAC] animate-pulse" />
            <span className="text-[11px] font-semibold text-[#D6EBDD]">
              Starting local face tracker…
            </span>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-[#07120C]/92 px-4 text-center">
            <Camera size={18} className="text-[#F3C454]" />
            <span className="text-[11px] font-semibold text-[#FDE68A] leading-snug">
              {errorMsg ?? 'Camera unavailable'}
            </span>
          </div>
        )}

        {/* 3-2-1 Countdown Overlay */}
        {countdown !== null && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-[#06110B]/62 backdrop-blur-[2px]">
            <div className="w-16 h-16 rounded-full border-2 border-[#F3C454]/80 bg-[#0A1910]/85 flex items-center justify-center shadow-[0_0_24px_rgba(243,196,84,0.35)]">
              <span className="text-4xl font-black text-[#F3C454] leading-none tabular-nums">
                {countdown}
              </span>
            </div>
            <span className="mt-2 px-2 py-0.5 rounded-full bg-[#0A1910]/85 border border-[#2D553D] text-[10px] font-bold text-[#D7EDE0]">
              {micActiveInTake ? 'Get ready · Face + Voice' : 'Get ready · Face only'}
            </span>
          </div>
        )}

        {status === 'ready' && !hasFace && countdown === null && (
          <div className="pointer-events-none absolute inset-x-2 bottom-2 px-2 py-1 rounded-lg bg-[#08140D]/82 border border-[#F3C454]/50 text-center text-[10px] font-semibold text-[#F3C454]">
            Center your face in view
          </div>
        )}

        {isRecording && (
          <div className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#7F1D1D]/90 border border-[#EF4444]/80 text-[10px] font-black text-white flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
            <span>REC · {recordedCount}f</span>
            {micActiveInTake && (
              <span className="inline-flex items-center gap-1 pl-1 border-l border-white/25">
                <Mic size={9} className="text-[#86EFAC]" />
                <span className="w-7 h-1.5 rounded-full bg-black/45 overflow-hidden inline-block">
                  <div
                    ref={micMeterFillRef}
                    className="h-full bg-[#86EFAC] rounded-full transition-[width] duration-75"
                    style={{ width: '12%' }}
                  />
                </span>
              </span>
            )}
          </div>
        )}

        {status === 'ready' && countdown === null && (
          <button
            type="button"
            onClick={() => setShowMeshDots((v) => !v)}
            title={showMeshDots ? 'Hide landmark dots' : 'Show landmark dots'}
            className={`absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[9px] font-bold border transition-colors ${
              showMeshDots
                ? 'bg-[#0C1D13]/82 text-[#86EFAC] border-[#2D583F]'
                : 'bg-[#0C1D13]/70 text-[#9CB0A3] border-[#264130]'
            }`}
          >
            <Sparkles size={10} className="inline mr-0.5" />
            Mesh
          </button>
        )}

        {micWarning && (
          <div className="pointer-events-none absolute inset-x-2 bottom-2 px-2 py-1 rounded-lg bg-[#2A1D0A]/90 border border-[#F3C454]/60 text-center text-[9px] font-semibold text-[#FDE68A]">
            {micWarning}
          </div>
        )}
      </div>

      {/* Compact contextual control strip */}
      <div className="p-2 space-y-1.5 bg-[#0B1911]">
        {/* Row 1: Primary action bar */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={status !== 'ready' || !hasFace || zeroState === 'sampling'}
            onClick={handleZeroNeutralFace}
            title="Zero Neutral Face & Head — sets your current relaxed face, closed mouth, and head angle as neutral zero"
            className={`h-7 px-2 rounded-lg disabled:opacity-40 border text-[10px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 ${
              zeroState === 'done'
                ? 'bg-[#153623] border-[#22C55E] text-[#86EFAC]'
                : zeroState === 'sampling'
                ? 'bg-[#263C2B] border-[#F3C454] text-[#F3C454]'
                : 'bg-[#14291D] hover:bg-[#1C3828] border-[#2E543D] text-[#D7EDE0]'
            }`}
          >
            {zeroState === 'done' ? (
              <Check size={11} className="text-[#86EFAC]" />
            ) : (
              <Crosshair size={11} className="text-[#86EFAC]" />
            )}
            <span>
              {zeroState === 'done'
                ? 'Zeroed'
                : zeroState === 'sampling'
                ? 'Zeroing…'
                : 'Zero'}
            </span>
          </button>

          <button
            type="button"
            disabled={status !== 'ready'}
            onClick={() => setInvertMenuOpen((v) => !v)}
            title="Switch Mirror / Actor mode or invert individual tracking axes"
            className={`h-7 px-2 rounded-lg disabled:opacity-40 border text-[10px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 ${
              invertMenuOpen || anyAxisInverted
                ? 'bg-[#263C2B] border-[#F3C454]/80 text-[#F3C454]'
                : 'bg-[#14291D] hover:bg-[#1C3828] border-[#2E543D] text-[#D7EDE0]'
            }`}
          >
            <ArrowLeftRight size={11} />
            <span>{isActorPreset ? 'Actor' : 'Invert'}</span>
          </button>

          <button
            type="button"
            disabled={status !== 'ready' || isCommitting}
            onClick={() => void handleToggleRecord()}
            className={`flex-1 h-7 px-2 rounded-lg text-[11px] font-black inline-flex items-center justify-center gap-1.5 border transition-colors disabled:opacity-40 ${
              isRecording
                ? 'bg-[#EF4444] hover:bg-[#DC2626] text-white border-[#FCA5A5]'
                : countdown !== null
                ? 'bg-[#F3C454] hover:bg-[#EAB308] text-[#0A1710] border-[#FDE68A]'
                : 'bg-[#22C55E] hover:bg-[#16A34A] text-[#052010] border-[#86EFAC]'
            }`}
          >
            {isCommitting ? (
              <span>Saving…</span>
            ) : isRecording ? (
              <>
                <Square size={10} fill="currentColor" />
                <span>Stop</span>
              </>
            ) : countdown !== null ? (
              <span>Cancel ({countdown})</span>
            ) : (
              <>
                <Circle size={10} fill="currentColor" />
                <span>Record</span>
              </>
            )}
          </button>
        </div>

        {/* Row 2: Slim recording capture toggles (Voice + Face & Countdown) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={status !== 'ready' || isRecording || countdown !== null}
            onClick={() => {
              setMicWarning(null);
              setRecordVoice((v) => !v);
            }}
            title={
              recordVoice
                ? 'Recording voice + facial performance together onto the Story timeline'
                : 'Recording facial animation only (microphone muted)'
            }
            className={`flex-1 h-6 px-2 rounded-lg disabled:opacity-45 border text-[10px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
              recordVoice
                ? 'bg-[#132C1E] border-[#387551] text-[#86EFAC]'
                : 'bg-[#101F16] border-[#243D2D] text-[#8FA899] hover:text-[#D7EDE0]'
            }`}
          >
            {recordVoice ? <Mic size={11} /> : <MicOff size={11} />}
            <span>{recordVoice ? 'Face + Voice' : 'Face Only'}</span>
          </button>

          <button
            type="button"
            disabled={status !== 'ready' || isRecording || countdown !== null}
            onClick={() => setCountdownEnabled((v) => !v)}
            title={
              countdownEnabled
                ? '3-2-1 countdown before recording begins'
                : 'Start recording immediately without countdown'
            }
            className={`h-6 px-2 rounded-lg disabled:opacity-45 border text-[10px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 ${
              countdownEnabled
                ? 'bg-[#132C1E] border-[#387551] text-[#86EFAC]'
                : 'bg-[#101F16] border-[#243D2D] text-[#8FA899] hover:text-[#D7EDE0]'
            }`}
          >
            <Timer size={10} />
            <span>{countdownEnabled ? '3s' : '0s'}</span>
          </button>
        </div>

        {/* Collapsible Mirror / Actor & per-axis Invert drawer */}
        {invertMenuOpen && (
          <div className="p-2 rounded-lg bg-[#08130D] border border-[#244330] space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              {/* Segmented Mirror / Actor preset toggle */}
              <div className="inline-flex rounded-md bg-[#0F2217] p-0.5 border border-[#244330]">
                <button
                  type="button"
                  onClick={() => setInvertOpts({ ...MIRROR_PRESET })}
                  title="Character mirrors you like looking in a mirror"
                  className={`px-2 py-0.5 rounded text-[9px] font-extrabold transition-colors ${
                    isMirrorPreset
                      ? 'bg-[#22C55E] text-[#052010]'
                      : 'text-[#95B8A1] hover:text-white'
                  }`}
                >
                  Mirror
                </button>
                <button
                  type="button"
                  onClick={() => setInvertOpts({ ...ACTOR_PRESET })}
                  title="Character moves its own anatomical left/right in 3D space"
                  className={`px-2 py-0.5 rounded text-[9px] font-extrabold transition-colors ${
                    isActorPreset
                      ? 'bg-[#F3C454] text-[#0A1710]'
                      : 'text-[#95B8A1] hover:text-white'
                  }`}
                >
                  Actor
                </button>
              </div>

              <button
                type="button"
                onClick={() =>
                  setInvertOpts((prev) => {
                    const anyOn =
                      prev.turnLR || prev.tiltFB || prev.tiltLR || prev.eyeGaze || prev.mirrorFace;
                    return anyOn
                      ? { ...MIRROR_PRESET }
                      : {
                          turnLR: true,
                          tiltFB: true,
                          tiltLR: true,
                          eyeGaze: true,
                          mirrorFace: true,
                        };
                  })
                }
                className="text-[9px] font-bold text-[#F3C454] hover:underline"
              >
                {anyAxisInverted ? 'Reset' : 'Flip All'}
              </button>
            </div>

            <div className="text-[9px] text-[#7FA68D] leading-tight">
              {isMirrorPreset
                ? 'Mirrors your movement like a bathroom mirror'
                : isActorPreset
                ? "Drives the character's own anatomical left & right"
                : 'Custom axis inversion · saved automatically'}
            </div>

            <div className="grid grid-cols-5 gap-1">
              {(
                [
                  { key: 'turnLR', label: 'Turn' },
                  { key: 'tiltFB', label: 'Nod' },
                  { key: 'tiltLR', label: 'Tilt' },
                  { key: 'eyeGaze', label: 'Eyes' },
                  { key: 'mirrorFace', label: 'L/R' },
                ] as const
              ).map((item) => {
                const active = invertOpts[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setInvertOpts((prev) => ({
                        ...prev,
                        [item.key]: !prev[item.key],
                      }))
                    }
                    className={`py-1 rounded-md text-[9px] font-extrabold border transition-colors ${
                      active
                        ? 'bg-[#F3C454] text-[#0A1710] border-[#F3C454]'
                        : 'bg-[#122419] text-[#B8D7C3] border-[#284935] hover:border-[#F3C454]/60'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Optional local GNM ONNX WebGPU predictor slot */}
        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[#1E3A29]">
          <input
            ref={fileInputRef}
            type="file"
            accept=".onnx"
            onChange={handleLoadOnnxFile}
            className="hidden"
          />
          {onnxModel ? (
            <>
              <div className="flex items-center gap-1 min-w-0 text-[10px] text-[#A8D5B9]">
                <Cpu size={11} className="text-[#F3C454] shrink-0" />
                <span className="truncate" title={onnxModel.fileName}>
                  {onnxModel.fileName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  trackerRef.current?.unloadCustomGnmOnnxModel();
                  setOnnxModel(null);
                  setOnnxError(null);
                }}
                className="text-[10px] font-bold text-[#F3C454] hover:underline shrink-0"
              >
                Reset
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={status !== 'ready' || onnxLoading}
              onClick={() => fileInputRef.current?.click()}
              title="Load a locally converted GNM OpenXR blendshape predictor (.onnx) to run on WebGPU"
              className="w-full h-6 px-2 rounded-lg bg-[#102218] hover:bg-[#173223] disabled:opacity-40 border border-dashed border-[#345C44] text-[#B8D7C3] hover:text-[#F3C454] text-[10px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Upload size={10} />
              <span>{onnxLoading ? 'Loading GNM ONNX…' : 'Load GNM .onnx (WebGPU)'}</span>
            </button>
          )}
        </div>

        {onnxError && (
          <div className="text-[10px] font-medium text-[#FCA5A5] leading-tight">
            {onnxError}
          </div>
        )}
      </div>
    </div>
  );
};
