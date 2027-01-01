'use strict';

// Local speech recognizer for the desktop pet. Qwen3-ASR 1.7B (int8, ONNX)
// is preferred for Chinese contextual accuracy; the old SenseVoice model is
// kept as a fallback. The renderer captures the microphone and sends 16 kHz
// mono Int16 PCM here; inference stays in the pet's main process, independent
// of the DSH page.

const fs = require('node:fs');
const path = require('node:path');

const SAMPLE_RATE = 16000;
const FRAME_SAMPLES = SAMPLE_RATE / 50; // 20 ms
const MIN_ACTIVE_MS = 120;
const MIN_SPEECH_RMS = 0.003;
const NOISE_FLOOR_MULTIPLIER = 3;
const NOISE_FLOOR_PERCENTILE = 0.1;
// Model locations are supplied by the machine-local pet-paths.json / env; never
// hard-code a personal drive path in the redistributable package.
const QWEN_MODEL_DIR = '';
const QWEN_SUBDIR = 'model_1.7B';
let recognizerPromise = null;

function firstFile(paths) {
  for (const candidate of paths) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function resolveModelDir() {
  const configured = process.env.DSH_PET_ASR_MODEL_DIR;
  const model = firstFile([
    configured && path.join(configured, 'model.int8.onnx'),
    path.join(__dirname, 'model', 'model.int8.onnx'),
  ]);
  if (!model) throw new Error('找不到本地 SenseVoice 语音模型');
  const tokens = path.join(path.dirname(model), 'tokens.txt');
  if (!fs.existsSync(tokens)) throw new Error('找不到 SenseVoice tokens.txt');
  return path.dirname(model);
}

function resolveQwenModelDir() {
  const candidates = [
    process.env.DSH_PET_ASR_QWEN_DIR,
    QWEN_MODEL_DIR,
    path.join(__dirname, 'models', 'qwen3-asr-1.7B-int8'),
  ].filter(Boolean);
  for (const directory of candidates) {
    const model = path.join(directory, QWEN_SUBDIR);
    const tokenizer = path.join(directory, 'tokenizer');
    if (
      fs.existsSync(path.join(model, 'conv_frontend.onnx')) &&
      fs.existsSync(path.join(model, 'encoder.int8.onnx')) &&
      fs.existsSync(path.join(model, 'decoder.int8.onnx')) &&
      fs.existsSync(path.join(tokenizer, 'tokenizer_config.json')) &&
      fs.existsSync(path.join(tokenizer, 'vocab.json'))
    ) return { model, tokenizer };
  }
  return null;
}

function loadSherpa() {
  const candidates = [
    path.join(__dirname, 'vendor', 'node_modules', 'sherpa-onnx-node'),
    process.env.DSH_PET_ASR_SHERPA_DIR,
  ];
  for (const directory of candidates) {
    if (fs.existsSync(path.join(directory, 'package.json'))) return require(directory);
  }
  throw new Error('找不到 sherpa-onnx-node 本地语音运行库');
}

async function createQwenRecognizer(sherpa) {
  const directories = resolveQwenModelDir();
  if (!directories) throw new Error('找不到本地 Qwen3-ASR 1.7B 语音模型');
  return sherpa.OfflineRecognizer.createAsync({
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      qwen3Asr: {
        convFrontend: path.join(directories.model, 'conv_frontend.onnx'),
        encoder: path.join(directories.model, 'encoder.int8.onnx'),
        decoder: path.join(directories.model, 'decoder.int8.onnx'),
        tokenizer: directories.tokenizer,
        hotwords: '鲸鲸小镇,大肥鱼库,观景台,语音转录,会话',
        maxTotalLen: 512,
        maxNewTokens: 128,
        temperature: 1e-6,
        topP: 0.8,
        seed: 42,
      },
      numThreads: 8,
      provider: 'cpu',
      debug: 0,
    },
  });
}

async function createSenseVoiceRecognizer(sherpa) {
  const modelDir = resolveModelDir();
  return sherpa.OfflineRecognizer.createAsync({
    featConfig: { sampleRate: SAMPLE_RATE, featureDim: 80 },
    modelConfig: {
      senseVoice: {
        model: path.join(modelDir, 'model.int8.onnx'),
        language: 'zh',
        useInverseTextNormalization: 1,
      },
      tokens: path.join(modelDir, 'tokens.txt'),
      numThreads: 2,
      provider: 'cpu',
      debug: 0,
    },
  });
}

async function ensureRecognizer() {
  if (!recognizerPromise) {
    recognizerPromise = (async () => {
      const sherpa = loadSherpa();
      if (process.env.DSH_PET_ASR_ENGINE !== 'sensevoice') {
        try {
          const recognizer = await createQwenRecognizer(sherpa);
          return { engine: 'qwen3-asr-1.7B', sherpa, recognizer };
        } catch (error) {
          console.warn('[pet-asr] Qwen3-ASR 加载失败，改用 SenseVoice:', error?.message || error);
        }
      }
      const recognizer = await createSenseVoiceRecognizer(sherpa);
      return { engine: 'sensevoice', sherpa, recognizer };
    })().catch(error => {
      recognizerPromise = null;
      throw error;
    });
  }
  return recognizerPromise;
}

function pcm16ToFloat32(pcm) {
  const bytes = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm instanceof ArrayBuffer ? pcm : pcm.buffer);
  const count = Math.floor(bytes.byteLength / 2);
  const samples = new Float32Array(count);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < count; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
  return samples;
}

// Speech gate for the hotword-biased recognizer: digital silence or steady room
// noise makes Qwen emit its hotword list. Require at least 120 ms of frames
// clearly above a robust noise floor before any audio reaches the model.
function analyzeSpeech(pcm) {
  const samples = pcm16ToFloat32(pcm);
  if (!samples.length) {
    return { hasSpeech: false, durationMs: 0, activeMs: 0, peakRms: 0, peakFrameRms: 0, noiseFloorRms: 0, thresholdRms: MIN_SPEECH_RMS };
  }
  const frames = [];
  let peakRms = 0;
  for (let start = 0; start < samples.length; start += FRAME_SAMPLES) {
    const end = Math.min(start + FRAME_SAMPLES, samples.length);
    let sum = 0;
    for (let i = start; i < end; i++) {
      const sample = samples[i];
      sum += sample * sample;
      const magnitude = Math.abs(sample);
      if (magnitude > peakRms) peakRms = magnitude;
    }
    frames.push({ rms: Math.sqrt(sum / (end - start)), durationMs: (end - start) * 1000 / SAMPLE_RATE });
  }
  const sorted = frames.map(frame => frame.rms).sort((a, b) => a - b);
  const percentileIndex = Math.floor((sorted.length - 1) * NOISE_FLOOR_PERCENTILE);
  const noiseFloorRms = sorted[percentileIndex];
  const thresholdRms = Math.max(MIN_SPEECH_RMS, noiseFloorRms * NOISE_FLOOR_MULTIPLIER);
  let activeMs = 0;
  let peakFrameRms = 0;
  for (const frame of frames) {
    if (frame.rms > thresholdRms) activeMs += frame.durationMs;
    if (frame.rms > peakFrameRms) peakFrameRms = frame.rms;
  }
  const round = value => Number(value.toFixed(6));
  const durationMs = samples.length * 1000 / SAMPLE_RATE;
  return {
    hasSpeech: activeMs + 1e-9 >= MIN_ACTIVE_MS,
    durationMs: round(durationMs),
    activeMs: round(activeMs),
    peakRms: round(peakRms),
    peakFrameRms: round(peakFrameRms),
    noiseFloorRms: round(noiseFloorRms),
    thresholdRms: round(thresholdRms),
  };
}

async function transcribe(pcm, { sampleRate = SAMPLE_RATE } = {}) {
  if (sampleRate !== SAMPLE_RATE) throw new Error(`语音识别只接受 ${SAMPLE_RATE} Hz 单声道 PCM`);
  const samples = pcm16ToFloat32(pcm);
  if (!samples.length) return '';
  if (!analyzeSpeech(pcm).hasSpeech) return '';
  const { recognizer } = await ensureRecognizer();
  const stream = recognizer.createStream();
  stream.acceptWaveform({ sampleRate, samples });
  const result = await recognizer.decodeAsync(stream);
  return String(result?.text ?? '')
    .replace(/<\|[^|]*\|>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function resampleLinear(samples, fromRate, toRate) {
  if (fromRate === toRate) return samples;
  const length = Math.max(1, Math.round(samples.length * toRate / fromRate));
  const output = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const position = i * fromRate / toRate;
    const index = Math.floor(position), fraction = position - index;
    const a = samples[index] ?? 0, b = samples[index + 1] ?? a;
    output[i] = a + (b - a) * fraction;
  }
  return output;
}

async function main() {
  const input = process.argv[2];
  if (!input) throw new Error('usage: node asr.cjs <wav-file>');
  const { sherpa, engine } = await ensureRecognizer();
  const wave = sherpa.readWave(input);
  const samples = resampleLinear(wave.samples, wave.sampleRate, SAMPLE_RATE);
  const pcm = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const value = Math.max(-1, Math.min(1, samples[i]));
    pcm.writeInt16LE(Math.round(value < 0 ? value * 32768 : value * 32767), i * 2);
  }
  const text = await transcribe(pcm);
  console.log(JSON.stringify({ engine, sampleRate: wave.sampleRate, inputSamples: wave.samples.length, resampledSamples: samples.length, text }));
}

module.exports = { SAMPLE_RATE, transcribe, ensureRecognizer, analyzeSpeech };

if (require.main === module) {
  main().catch(error => {
    console.error(error?.stack ?? error);
    process.exitCode = 1;
  });
}
