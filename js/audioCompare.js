/**
 * Local, 100% free, serverless Web Audio API comparison & waveform analyzer.
 * Compares user voice recording against the selected reciter's ayah audio using:
 * - Trimmed active reading duration & tempo ratio
 * - Resampled RMS energy envelope similarity (rhythm / flow)
 * - Sustained-segment comparison across start / middle / end regions (med proxy)
 * - Interior pause / breath gap detection (>= 0.28s)
 *
 * NOTE: Honestly measures timing, rhythm, sustained duration, and pauses —
 * NOT Arabic phoneme/mahreç/hareke accuracy.
 */

const ENVELOPE_BINS = 96;
const SIMILARITY_BINS = 48;
const SILENCE_THRESHOLD_REL = 0.09; // relative to peak RMS
const MIN_PAUSE_SEC = 0.28;

let _sharedCtx = null;

function getAudioContext() {
  if (!_sharedCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) throw new Error('Bu tarayıcı Web Audio API desteklemiyor.');
    _sharedCtx = new AC();
  }
  return _sharedCtx;
}

/**
 * Analyze a decoded AudioBuffer into compact waveform & acoustic metrics.
 * @param {AudioBuffer} audioBuffer
 */
export function analyzeAudioBuffer(audioBuffer) {
  const sr = audioBuffer.sampleRate;
  const totalDuration = audioBuffer.duration;
  const len = audioBuffer.length;

  // Mix down to mono
  const mono = new Float32Array(len);
  const channels = audioBuffer.numberOfChannels || 1;
  for (let c = 0; c < channels; c++) {
    const ch = audioBuffer.getChannelData(c);
    for (let i = 0; i < len; i++) {
      mono[i] += ch[i] / channels;
    }
  }

  // Compute short-window RMS frames (~25ms each) for accurate trimming & pause detection
  const frameSize = Math.max(256, Math.floor(sr * 0.025));
  const frameCount = Math.max(1, Math.floor(len / frameSize));
  const frameRms = new Float32Array(frameCount);
  let maxRms = 0;

  for (let f = 0; f < frameCount; f++) {
    const start = f * frameSize;
    const end = Math.min(len, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      sumSq += mono[i] * mono[i];
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    frameRms[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const silenceThr = Math.max(0.008, maxRms * SILENCE_THRESHOLD_REL);

  // Trim leading and trailing silence
  let firstActive = 0;
  let lastActive = frameCount - 1;
  while (firstActive < frameCount && frameRms[firstActive] < silenceThr) firstActive++;
  while (lastActive > firstActive && frameRms[lastActive] < silenceThr) lastActive--;

  // Fallback if recording is entirely quiet
  if (firstActive >= lastActive) {
    firstActive = 0;
    lastActive = frameCount - 1;
  }

  const frameSec = frameSize / sr;
  const trimStart = firstActive * frameSec;
  const trimEnd = Math.min(totalDuration, (lastActive + 1) * frameSec);
  const activeDuration = Math.max(0.1, trimEnd - trimStart);

  // Interior pause / breath detection & voiced ratio
  let activeFrames = 0;
  let pauseStart = -1;
  const pauses = [];
  for (let f = firstActive; f <= lastActive; f++) {
    if (frameRms[f] >= silenceThr) {
      activeFrames++;
      if (pauseStart !== -1) {
        const pDur = (f - pauseStart) * frameSec;
        if (pDur >= MIN_PAUSE_SEC) {
          pauses.push({
            startSec: pauseStart * frameSec,
            endSec: f * frameSec,
            durationSec: pDur,
            relStart: (pauseStart * frameSec - trimStart) / activeDuration,
            relEnd: (f * frameSec - trimStart) / activeDuration
          });
        }
        pauseStart = -1;
      }
    } else if (pauseStart === -1) {
      pauseStart = f;
    }
  }

  const spanFrames = Math.max(1, lastActive - firstActive + 1);
  const voicedRatio = activeFrames / spanFrames;

  // Resample normalized waveform peaks (for visual bars) & RMS envelope (for rhythm/med proxy)
  const peaks = new Array(ENVELOPE_BINS).fill(0);
  const envelope = new Array(SIMILARITY_BINS).fill(0);
  const activeSampleStart = Math.floor(trimStart * sr);
  const activeSampleEnd = Math.min(len, Math.ceil(trimEnd * sr));
  const activeSampleLen = Math.max(1, activeSampleEnd - activeSampleStart);

  let maxPeak = 0.001;
  for (let b = 0; b < ENVELOPE_BINS; b++) {
    const s0 = activeSampleStart + Math.floor((b / ENVELOPE_BINS) * activeSampleLen);
    const s1 = activeSampleStart + Math.floor(((b + 1) / ENVELOPE_BINS) * activeSampleLen);
    let pk = 0;
    for (let i = s0; i < s1; i += Math.max(1, Math.floor((s1 - s0) / 160))) {
      const a = Math.abs(mono[i] || 0);
      if (a > pk) pk = a;
    }
    peaks[b] = pk;
    if (pk > maxPeak) maxPeak = pk;
  }
  for (let b = 0; b < ENVELOPE_BINS; b++) {
    peaks[b] = peaks[b] / maxPeak;
  }

  let envMax = 0.0001;
  for (let b = 0; b < SIMILARITY_BINS; b++) {
    const f0 = firstActive + Math.floor((b / SIMILARITY_BINS) * spanFrames);
    const f1 = Math.min(frameCount, Math.max(f0 + 1, firstActive + Math.floor(((b + 1) / SIMILARITY_BINS) * spanFrames)));
    let sum = 0;
    for (let f = f0; f < f1; f++) sum += frameRms[f];
    const avg = sum / Math.max(1, f1 - f0);
    envelope[b] = avg;
    if (avg > envMax) envMax = avg;
  }
  for (let b = 0; b < SIMILARITY_BINS; b++) {
    envelope[b] = envelope[b] / envMax;
  }

  // Regional sustained energy ratios (Baş / Orta / Son) as a proxy for med / vowel continuity
  const regionSustained = [0, 0, 0];
  const third = Math.floor(SIMILARITY_BINS / 3);
  for (let r = 0; r < 3; r++) {
    const r0 = r * third;
    const r1 = r === 2 ? SIMILARITY_BINS : (r + 1) * third;
    let strongCount = 0;
    for (let i = r0; i < r1; i++) {
      if (envelope[i] >= 0.28) strongCount++;
    }
    regionSustained[r] = strongCount / Math.max(1, r1 - r0);
  }

  return {
    totalDuration,
    activeDuration,
    trimStart,
    trimEnd,
    sampleRate: sr,
    voicedRatio,
    pauses,
    pauseCount: pauses.length,
    peaks,
    envelope,
    regionSustained,
    isQuiet: maxRms < 0.015
  };
}

/**
 * Decode a local Blob (e.g., MediaRecorder output) into analysis metrics.
 */
export async function analyzeAudioBlob(blob) {
  const ctx = getAudioContext();
  const arrayBuffer = await blob.arrayBuffer();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  return analyzeAudioBuffer(audioBuffer);
}

/**
 * Fetch and decode the first CORS-accessible reciter URL from candidate list.
 */
export async function analyzeReciterUrls(urls) {
  const list = Array.isArray(urls) ? urls.filter(Boolean) : [];
  if (!list.length) return null;

  const ctx = getAudioContext();
  let lastErr = null;
  for (const url of list) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
      const resp = await fetch(url, { mode: 'cors', signal: ctrl.signal });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const buf = await resp.arrayBuffer();
      const audioBuffer = await ctx.decodeAudioData(buf.slice(0));
      return { url, analysis: analyzeAudioBuffer(audioBuffer) };
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
    }
  }
  console.warn('[audioCompare] Reciter CORS decode unavailable:', lastErr?.message || lastErr);
  return null;
}

/**
 * Cosine similarity between two normalized RMS envelopes (0..100).
 */
function computeEnvelopeSimilarity(envA, envB) {
  if (!envA?.length || !envB?.length) return 0;
  const n = Math.min(envA.length, envB.length);
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < n; i++) {
    dot += envA[i] * envB[i];
    normA += envA[i] * envA[i];
    normB += envB[i] * envB[i];
  }
  if (normA <= 0 || normB <= 0) return 0;
  const raw = dot / Math.sqrt(normA * normB);
  // Rescale slightly because positive envelopes sit mostly between 0.55 and 0.98
  return Math.max(0, Math.min(100, Math.round(((raw - 0.35) / 0.65) * 100)));
}

/**
 * Compare user recording metrics against reciter metrics.
 * Returns honest, actionable Turkish feedback items.
 */
export function compareAcousticMetrics(user, reciter, paceMode = 'tedvir') {
  const tips = [];

  if (!user) {
    return {
      hasReciter: false,
      rhythmScore: null,
      durationRatio: null,
      tips: [{ tone: 'warn', title: 'Kayıt Okunamadı', text: 'Ses kaydınız çözümlenemedi. Lütfen tekrar kaydedin.' }]
    };
  }

  if (user.isQuiet) {
    tips.push({
      tone: 'warn',
      title: 'Ses Seviyesi Çok Düşük',
      text: 'Mikrofona biraz daha yakın okuyun; ses seviyesi çok kısık olduğu için süre ve duraklama analizi sınırlı kalabilir.'
    });
  }

  if (!reciter) {
    tips.push({
      tone: 'info',
      title: 'Yalnızca Kendi Kaydınız Analiz Edildi',
      text: `Aktif okuma süreniz ${user.activeDuration.toFixed(1)} sn, ayet içi duraklama sayısı ${user.pauseCount}. Seçili karinin sunucusu tarayıcı dalga formu indirmeye (CORS) izin vermediği için yan yana otomatik oran hesaplanamadı; yine de 0.75x / 0.5x yavaşlatıp kulakla kıyaslayabilirsiniz.`
    });
    return {
      hasReciter: false,
      rhythmScore: null,
      durationRatio: null,
      userDuration: user.activeDuration,
      reciterDuration: null,
      userPauses: user.pauseCount,
      reciterPauses: null,
      tips
    };
  }

  const durationRatio = user.activeDuration / Math.max(0.1, reciter.activeDuration);
  const diffPct = Math.round((durationRatio - 1) * 100);
  const rhythmScore = computeEnvelopeSimilarity(user.envelope, reciter.envelope);

  // 1. Tempo / Duration feedback
  if (durationRatio < 0.76) {
    tips.push({
      tone: 'warn',
      title: `Kariden %${Math.abs(diffPct)} Daha Hızlı`,
      text: `Sizin süreniz ${user.activeDuration.toFixed(1)} sn, karinin süresi ${reciter.activeDuration.toFixed(1)} sn. Med/uzatmaları ve harf haklarını kısmamak için 0.75x yavaşlatıp karşılaştırın.`
    });
  } else if (durationRatio > 1.32) {
    const label = paceMode === 'tahkik' ? 'Tahkîk temposuyla uyumlu olabilir' : 'Belirgin şekilde yavaş';
    tips.push({
      tone: 'info',
      title: `${label} (+%${diffPct})`,
      text: `Sizin süreniz ${user.activeDuration.toFixed(1)} sn, karinin süresi ${reciter.activeDuration.toFixed(1)} sn. Uzatmaları aşırıya kaçırmadan akışı kontrol edebilirsiniz.`
    });
  } else {
    tips.push({
      tone: 'good',
      title: 'Süre ve Tempo Dengeli',
      text: `Okuma süreniz (${user.activeDuration.toFixed(1)} sn) karinin süresine (${reciter.activeDuration.toFixed(1)} sn) oldukça yakın.`
    });
  }

  // 2. Regional sustained energy (proxy for med/vowel length)
  const regionLabels = ['Ayetin başında', 'Ayetin ortasında', 'Ayetin sonunda'];
  let foundMedHint = false;
  for (let i = 0; i < 3; i++) {
    const uVal = user.regionSustained[i];
    const rVal = reciter.regionSustained[i];
    if (rVal - uVal >= 0.24) {
      foundMedHint = true;
      tips.push({
        tone: 'warn',
        title: `${regionLabels[i]} Daha Kısa Uzatma / Kesilme`,
        text: `${regionLabels[i]} ses doluluğu kariden belirgin daha düşük. Varsa med veya ğunne bölümünü 0.5x ile dinleyip karşılaştırın.`
      });
    }
  }
  if (!foundMedHint) {
    tips.push({
      tone: 'good',
      title: 'Bölgesel Ses Akışı Uyumlu',
      text: 'Baş, orta ve son bölümlerde ses doluluğu kariyle tutarlı dağılıyor.'
    });
  }

  // 3. Pause / breath comparison
  const pauseDiff = user.pauseCount - reciter.pauseCount;
  if (pauseDiff >= 2) {
    tips.push({
      tone: 'warn',
      title: `Kariden ${pauseDiff} Fazla Duraklama`,
      text: `Kaydınızda ${user.pauseCount} duraklama (≥0.28 sn), karide ${reciter.pauseCount} duraklama algılandı. Gereksiz nefes kesilmelerini kontrol etmek için dalga formundaki gri işaretlere bakın.`
    });
  } else if (pauseDiff <= -2 && reciter.pauseCount >= 2) {
    tips.push({
      tone: 'info',
      title: 'Kariden Daha Az Duraklama',
      text: `Kari bu ayette ${reciter.pauseCount} yerde duraklıyor, kaydınızda ${user.pauseCount} duraklama var. Vakıf/durak yerlerini kariyle dinleyerek kontrol edin.`
    });
  }

  return {
    hasReciter: true,
    rhythmScore,
    durationRatio,
    userDuration: user.activeDuration,
    reciterDuration: reciter.activeDuration,
    userPauses: user.pauseCount,
    reciterPauses: reciter.pauseCount,
    tips
  };
}

/**
 * Draw symmetric DPR-aware waveform with optional pause markers and live play cursor.
 */
export function drawWaveformCanvas(canvas, analysis, options = {}) {
  if (!canvas || !analysis) return;
  const {
    barColor = '#146c53',
    playedColor = '#0d4e3c',
    pauseColor = 'rgba(198, 54, 44, 0.22)',
    cursorColor = '#b88424',
    progress = 0
  } = options;

  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const width = Math.max(120, canvas.clientWidth || 300);
  const height = Math.max(36, canvas.clientHeight || 52);

  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);

  // Subtle center baseline
  const midY = height / 2;
  ctx.fillStyle = 'rgba(128, 128, 128, 0.16)';
  ctx.fillRect(0, midY - 0.5, width, 1);

  // Draw interior pause highlights
  ctx.fillStyle = pauseColor;
  for (const p of analysis.pauses || []) {
    const x0 = Math.max(0, p.relStart * width);
    const x1 = Math.min(width, p.relEnd * width);
    ctx.fillRect(x0, 2, Math.max(2, x1 - x0), height - 4);
  }

  // Draw symmetric waveform bars
  const peaks = analysis.peaks || [];
  const count = peaks.length || 1;
  const step = width / count;
  const barW = Math.max(1.5, step * 0.62);
  const maxHalfH = midY - 4;
  const clampedProg = Math.max(0, Math.min(1, progress || 0));

  for (let i = 0; i < count; i++) {
    const x = i * step + (step - barW) / 2;
    const h = Math.max(2, (peaks[i] || 0) * maxHalfH);
    const isPlayed = clampedProg > 0 && (i + 0.5) / count <= clampedProg;
    ctx.fillStyle = isPlayed ? playedColor : barColor;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, midY - h, barW, h * 2, 1.5);
    } else {
      ctx.rect(x, midY - h, barW, h * 2);
    }
    ctx.fill();
  }

  // Playback cursor line
  if (clampedProg > 0 && clampedProg < 1) {
    const cx = clampedProg * width;
    ctx.fillStyle = cursorColor;
    ctx.fillRect(cx - 1, 0, 2, height);
  }

  ctx.restore();
}
