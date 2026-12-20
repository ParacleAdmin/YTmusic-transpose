// 실시간 피치 시프터 (위상 보코더 방식) — AudioWorklet
// 템포는 그대로 두고 음높이만 바꿉니다.

class FFT {
  constructor(n) {
    this.n = n;
    const bits = Math.log2(n);
    this.rev = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r = (r << 1) | ((i >> b) & 1);
      this.rev[i] = r;
    }
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
  }

  // 정규화하지 않은 제자리(in-place) FFT. inverse=true면 역변환
  transform(re, im, inverse) {
    const n = this.n;
    const rev = this.rev;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    const sgn = inverse ? 1 : -1;
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let start = 0; start < n; start += size) {
        for (let k = 0; k < half; k++) {
          const wr = this.cos[k * step];
          const wi = sgn * this.sin[k * step];
          const a = start + k;
          const b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }
}

const TWO_PI = 2 * Math.PI;

class PhaseVocoderShifter {
  constructor(fftSize, osamp, sr, fft) {
    const N = fftSize;
    this.N = N;
    this.osamp = osamp;
    this.hop = N / osamp;
    this.sr = sr;
    this.fft = fft;
    this.inLatency = N - this.hop;
    this.rover = this.inLatency;

    this.inFIFO = new Float64Array(N);
    this.outFIFO = new Float64Array(N);
    this.outAccum = new Float64Array(2 * N);
    this.re = new Float64Array(N);
    this.im = new Float64Array(N);

    const H = N / 2 + 1;
    this.lastPhase = new Float64Array(H);
    this.sumPhase = new Float64Array(H);
    this.anaMagn = new Float64Array(H);
    this.anaFreq = new Float64Array(H);
    this.synMagn = new Float64Array(H);
    this.synFreq = new Float64Array(H);

    this.window = new Float64Array(N);
    for (let k = 0; k < N; k++) this.window[k] = 0.5 - 0.5 * Math.cos((TWO_PI * k) / N);

    // 출력 게인 보정: Hann² 창의 중첩 합(3/8 * osamp)과 FFT 크기를 상쇄
    this.outScale = 8 / (3 * N * osamp);
  }

  process(input, output, pitch) {
    const n = input.length;
    const { inFIFO, outFIFO, inLatency, N } = this;
    let rover = this.rover;
    for (let i = 0; i < n; i++) {
      inFIFO[rover] = input[i];
      output[i] = outFIFO[rover - inLatency];
      rover++;
      if (rover >= N) {
        rover = inLatency;
        this.processFrame(pitch);
      }
    }
    this.rover = rover;
  }

  // Laroche & Dolson 방식의 "피크 이동" 위상 보코더:
  // 스펙트럼 피크(배음)를 찾아 그 주변 영역을 통째로 옮기고, 영역 내부의 위상 관계를 유지합니다.
  processFrame(pitch) {
    const { N, hop, re, im, window, inFIFO, outFIFO, outAccum } = this;
    const half = N / 2;
    const expct = (TWO_PI * hop) / N; // 빈 하나당 hop 동안의 기대 위상 증가

    for (let k = 0; k < N; k++) {
      re[k] = inFIFO[k] * window[k];
      im[k] = 0;
    }
    this.fft.transform(re, im, false);

    const { lastPhase, anaMagn, anaFreq: anaPhase, synMagn: outRe, synFreq: outIm, sumPhase } = this;
    let maxMagn = 0;
    for (let k = 0; k <= half; k++) {
      const m = 2 * Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      anaMagn[k] = m;
      anaPhase[k] = Math.atan2(im[k], re[k]);
      if (m > maxMagn) maxMagn = m;
    }

    outRe.fill(0);
    outIm.fill(0);

    if (maxMagn > 1e-9) {
      // 피크 찾기
      const peaks = this.peaks || (this.peaks = new Int32Array(half + 1));
      const thr = maxMagn * 1e-6;
      let np = 0;
      for (let k = 1; k < half; k++) {
        const m = anaMagn[k];
        if (m > thr && m > anaMagn[k - 1] && m >= anaMagn[k + 1]) peaks[np++] = k;
      }

      for (let i = 0; i < np; i++) {
        const p = peaks[i];
        const lo = i === 0 ? 0 : ((peaks[i - 1] + p) >> 1) + 1;
        const hi = i === np - 1 ? half : (p + peaks[i + 1]) >> 1;

        // 피크의 실제 주파수(라디안/hop) 추정
        let dphi = anaPhase[p] - lastPhase[p] - p * expct;
        dphi -= TWO_PI * Math.round(dphi / TWO_PI);
        const omega = p * expct + dphi; // hop 동안의 위상 증가량
        const q = Math.round(p * pitch);
        if (q < 1 || q >= half) continue;

        // 출력 피크 위상 = 이전 출력 위상 + 이동된 주파수만큼 진행
        const phiQ = sumPhase[q] + omega * pitch;
        const base = anaPhase[p];
        const shift = q - p;
        for (let k = lo; k <= hi; k++) {
          const t = k + shift;
          if (t < 0 || t > half) continue;
          const ph = phiQ + (anaPhase[k] - base);
          const m = anaMagn[k];
          outRe[t] += m * Math.cos(ph);
          outIm[t] += m * Math.sin(ph);
        }
      }
    }

    for (let k = 0; k <= half; k++) {
      lastPhase[k] = anaPhase[k];
      const r = outRe[k];
      const m = outIm[k];
      re[k] = r;
      im[k] = m;
      if (r !== 0 || m !== 0) sumPhase[k] = Math.atan2(m, r);
    }
    for (let k = half + 1; k < N; k++) {
      re[k] = 0;
      im[k] = 0;
    }
    this.fft.transform(re, im, true);

    const scale = this.outScale;
    for (let k = 0; k < N; k++) outAccum[k] += window[k] * re[k] * scale;
    for (let k = 0; k < hop; k++) outFIFO[k] = outAccum[k];
    outAccum.copyWithin(0, hop, hop + N);
    for (let k = 0; k < this.inLatency; k++) inFIFO[k] = inFIFO[k + hop];
  }
}

class PitchShiftProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.pitch = typeof o.pitch === 'number' ? o.pitch : 1;
    this.bypass = !!o.bypass;
    this.fftSize = o.fftSize || 2048;
    this.osamp = o.osamp || 4;
    this.shifters = [];
    this.fft = new FFT(this.fftSize);
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (typeof d.pitch === 'number') this.pitch = d.pitch;
      if (typeof d.bypass === 'boolean') this.bypass = d.bypass;
      if (d.fftSize && d.osamp && (d.fftSize !== this.fftSize || d.osamp !== this.osamp)) {
        this.fftSize = d.fftSize;
        this.osamp = d.osamp;
        this.fft = new FFT(this.fftSize);
        this.shifters = [];
      }
    };
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0) {
      for (const ch of output) ch.fill(0);
      return true;
    }
    const passthrough = this.bypass || Math.abs(this.pitch - 1) < 1e-5;
    if (passthrough && this.shifters.length) this.shifters = [];

    for (let ch = 0; ch < output.length; ch++) {
      const inp = input[Math.min(ch, input.length - 1)];
      const out = output[ch];
      if (passthrough) {
        out.set(inp);
        continue;
      }
      if (!this.shifters[ch]) {
        this.shifters[ch] = new PhaseVocoderShifter(this.fftSize, this.osamp, sampleRate, this.fft);
      }
      this.shifters[ch].process(inp, out, this.pitch);
    }
    return true;
  }
}

registerProcessor('pitch-shift-processor', PitchShiftProcessor);
