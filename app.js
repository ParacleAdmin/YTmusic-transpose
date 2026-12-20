(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const KEY_NAMES = ['C', 'C♯/D♭', 'D', 'E♭', 'E', 'F', 'F♯/G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const STORE = 'yt-transpose-settings';

  // ---------- 설정 저장/불러오기 ----------
  const settings = Object.assign(
    { semi: 0, cents: 0, volume: 100, quality: '2048,4', origKey: '', mode: '', url: '' },
    safeParse(localStorage.getItem(STORE))
  );
  function safeParse(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* ignore */ } }

  // ---------- 오디오 엔진 ----------
  let ctx = null;
  let shifter = null;
  let gain = null;
  let enginePromise = null;

  function ensureAudio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    }
    if (ctx.state === 'suspended') ctx.resume();
    if (!enginePromise) {
      enginePromise = ctx.audioWorklet.addModule('pitch-worklet.js').then(() => {
        const [fftSize, osamp] = settings.quality.split(',').map(Number);
        shifter = new AudioWorkletNode(ctx, 'pitch-shift-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
          processorOptions: { pitch: pitchRatio(), fftSize, osamp, bypass: $('bypass').checked },
        });
        gain = ctx.createGain();
        gain.gain.value = settings.volume / 100;
        shifter.connect(gain).connect(ctx.destination);
        return shifter;
      });
    }
    return enginePromise;
  }

  function pitchRatio() {
    return Math.pow(2, (settings.semi + settings.cents / 100) / 12);
  }

  function sendToWorklet(msg) {
    if (shifter) shifter.port.postMessage(msg);
  }

  // ---------- 키 조절 UI ----------
  const semiInput = $('semi');
  const centsInput = $('cents');
  const volInput = $('volume');

  KEY_NAMES.forEach((name, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = name;
    $('origKey').appendChild(o);
  });
  const none = document.createElement('option');
  none.value = '';
  none.textContent = '선택 안 함';
  $('origKey').prepend(none);

  function setSemi(v) {
    settings.semi = Math.max(-12, Math.min(12, Math.round(v)));
    render();
    sendToWorklet({ pitch: pitchRatio() });
    save();
  }

  function render() {
    const s = settings.semi;
    semiInput.value = s;
    const label = $('semiLabel');
    label.textContent = (s > 0 ? '+' : '') + s;
    label.classList.toggle('up', s > 0);
    label.classList.toggle('down', s < 0);

    centsInput.value = settings.cents;
    $('centsLabel').textContent = (settings.cents > 0 ? '+' : '') + settings.cents;
    volInput.value = settings.volume;
    $('volLabel').textContent = settings.volume;
    $('quality').value = settings.quality;
    $('origKey').value = settings.origKey;
    $('mode').value = settings.mode;

    if (settings.origKey === '') {
      $('newKey').textContent = '-';
    } else {
      const k = ((Number(settings.origKey) + s) % 12 + 12) % 12;
      $('newKey').textContent = KEY_NAMES[k] + (settings.mode === 'm' ? ' 단조' : ' 장조');
    }
  }

  $('up').onclick = () => setSemi(settings.semi + 1);
  $('down').onclick = () => setSemi(settings.semi - 1);
  semiInput.oninput = () => setSemi(Number(semiInput.value));
  $('reset').onclick = () => {
    settings.cents = 0;
    setSemi(0);
  };
  centsInput.oninput = () => {
    settings.cents = Number(centsInput.value);
    render();
    sendToWorklet({ pitch: pitchRatio() });
    save();
  };
  volInput.oninput = () => {
    settings.volume = Number(volInput.value);
    if (gain) gain.gain.setTargetAtTime(settings.volume / 100, ctx.currentTime, 0.02);
    render();
    save();
  };
  $('quality').onchange = () => {
    settings.quality = $('quality').value;
    const [fftSize, osamp] = settings.quality.split(',').map(Number);
    sendToWorklet({ fftSize, osamp });
    save();
  };
  $('origKey').onchange = () => { settings.origKey = $('origKey').value; render(); save(); };
  $('mode').onchange = () => { settings.mode = $('mode').value; render(); save(); };
  $('bypass').onchange = () => sendToWorklet({ bypass: $('bypass').checked });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'ArrowUp') { e.preventDefault(); setSemi(settings.semi + 1); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setSemi(settings.semi - 1); }
    else if (e.key === '0') { settings.cents = 0; setSemi(0); }
  });

  // ---------- 탭 전환 ----------
  document.querySelectorAll('.tab').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn));
      $('tab-yt').classList.toggle('hidden', btn.dataset.tab !== 'yt');
      $('tab-file').classList.toggle('hidden', btn.dataset.tab !== 'file');
    };
  });

  // ---------- 유튜브 링크 파싱 ----------
  function parseTime(t) {
    if (!t) return 0;
    if (/^\d+$/.test(t)) return Number(t);
    const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
    if (!m) return 0;
    return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
  }

  function parseYouTube(input) {
    input = (input || '').trim();
    if (/^[\w-]{11}$/.test(input)) return { id: input, t: 0 };
    let u;
    try { u = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch { return null; }
    const host = u.hostname.replace(/^(www|m|music)\./, '');
    let id = null;
    if (host === 'youtu.be') {
      id = u.pathname.split('/')[1];
    } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = u.searchParams.get('v');
      if (!id) {
        const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/);
        if (m) id = m[1];
      }
    }
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    return { id, t: parseTime(u.searchParams.get('t') || u.searchParams.get('start')) };
  }

  // ---------- 플레이어 창 ----------
  let popup = null;
  const urlInput = $('ytUrl');
  urlInput.value = settings.url || '';

  function getVideo() {
    const v = parseYouTube(urlInput.value);
    if (!v) {
      setStatus('유튜브 링크를 확인해 주세요.', 'err');
      urlInput.focus();
      return null;
    }
    settings.url = urlInput.value.trim();
    save();
    return v;
  }

  $('openPlayer').onclick = () => {
    const v = getVideo();
    if (!v) return;
    ensureAudio();
    const url = 'player.html?v=' + encodeURIComponent(v.id) + (v.t ? '&t=' + v.t : '');
    // 같은 이름의 창을 재사용 → 곡을 바꿔도 오디오 연결이 유지됨
    popup = window.open(url, 'ytTransposePlayer', 'popup,width=560,height=360');
    if (!popup) {
      setStatus('팝업이 차단됐어요. 주소창 오른쪽에서 팝업을 허용해 주세요.', 'err');
      return;
    }
    $('playerControls').classList.remove('hidden');
    if (!captureStream) {
      setStatus('플레이어가 열렸어요. 이제 ② “오디오 연결”을 눌러 주세요.', '');
    }
  };
  urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('openPlayer').click(); });

  $('openYoutube').onclick = () => {
    const v = getVideo();
    if (!v) return;
    ensureAudio();
    window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(v.id) + (v.t ? '&t=' + v.t + 's' : ''), '_blank');
    setStatus('유튜브 탭이 열렸어요. 이 탭으로 돌아와 “오디오 연결”에서 그 유튜브 탭을 고르세요.', '');
  };

  function yt() {
    try {
      if (popup && !popup.closed && popup.ytPlayer && popup.ytReady) return popup.ytPlayer;
    } catch { /* 다른 출처로 이동한 경우 */ }
    return null;
  }

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = String(sec % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }

  $('pcPlay').onclick = () => {
    const p = yt();
    if (!p) return;
    if (p.getPlayerState() === 1) p.pauseVideo(); else p.playVideo();
  };
  $('pcBack').onclick = () => { const p = yt(); if (p) p.seekTo(Math.max(0, p.getCurrentTime() - 10), true); };
  $('pcFwd').onclick = () => { const p = yt(); if (p) p.seekTo(p.getCurrentTime() + 10, true); };

  setInterval(() => {
    if (!popup) return;
    if (popup.closed) {
      popup = null;
      $('playerControls').classList.add('hidden');
      return;
    }
    const p = yt();
    if (!p) return;
    try {
      $('pcTime').textContent = `${fmt(p.getCurrentTime())} / ${fmt(p.getDuration())}`;
      $('pcPlay').textContent = p.getPlayerState() === 1 ? '⏸ 일시정지' : '▶ 재생';
    } catch { /* ignore */ }
  }, 500);

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || e.data.source !== 'yt-transpose-player') return;
    if (e.data.type === 'error') {
      const code = e.data.data;
      if (code === 101 || code === 150 || code === 153) {
        setStatus('이 영상은 임베드가 막혀 있어요. “유튜브에서 직접 열기”를 사용하세요.', 'err');
      } else {
        setStatus('플레이어 오류(' + code + '). 링크를 확인해 주세요.', 'err');
      }
    }
  });

  // ---------- 탭 오디오 캡처 ----------
  let captureStream = null;
  let captureSource = null;

  const canCapture = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  if (!canCapture) {
    $('ytUnsupported').classList.remove('hidden');
    $('connectTab').disabled = true;
  }

  function setStatus(text, cls) {
    const el = $('captureStatus');
    el.textContent = text;
    el.className = 'status' + (cls ? ' ' + cls : '');
  }

  $('connectTab').onclick = async () => {
    const engineReady = ensureAudio();
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser', frameRate: { ideal: 1, max: 5 } },
        audio: {
          suppressLocalAudioPlayback: true, // 원본 탭 소리 끄기 (Chrome 109+)
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        preferCurrentTab: false,
        selfBrowserSurface: 'exclude',
        surfaceSwitching: 'include',
        systemAudio: 'exclude',
        monitorTypeSurfaces: 'exclude',
      });
    } catch (err) {
      if (err && err.name === 'NotAllowedError') setStatus('공유가 취소됐어요.', 'err');
      else setStatus('연결 실패: ' + (err && err.message ? err.message : err), 'err');
      return;
    }

    if (stream.getAudioTracks().length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      setStatus('오디오가 없어요. “탭 오디오도 공유”를 켜고 다시 연결해 주세요.', 'err');
      return;
    }

    try {
      await engineReady;
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      setStatus('오디오 엔진을 시작하지 못했어요: ' + err.message, 'err');
      return;
    }

    disconnectCapture(false);
    captureStream = stream;
    captureSource = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    captureSource.connect(shifter);

    stream.getTracks().forEach((t) => t.addEventListener('ended', () => {
      if (captureStream === stream) disconnectCapture(true);
    }));

    const label = stream.getAudioTracks()[0].label || '';
    setStatus('✅ 연결됨' + (label ? ` (${label})` : '') + ' — 키를 바꿔 보세요!', 'ok');
    $('connectTab').classList.add('hidden');
    $('disconnectTab').classList.remove('hidden');
  };

  function disconnectCapture(showMsg) {
    if (captureSource) { try { captureSource.disconnect(); } catch { /* ignore */ } }
    if (captureStream) captureStream.getTracks().forEach((t) => t.stop());
    captureSource = null;
    captureStream = null;
    $('connectTab').classList.remove('hidden');
    $('disconnectTab').classList.add('hidden');
    if (showMsg) setStatus('연결 안 됨', '');
  }
  $('disconnectTab').onclick = () => disconnectCapture(true);

  // ---------- 파일 모드 ----------
  const media = $('media');
  let mediaSource = null;
  let currentObjectUrl = null;

  function loadFile(file) {
    if (!file) return;
    if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl);
    currentObjectUrl = URL.createObjectURL(file);
    media.src = currentObjectUrl;
    media.classList.remove('hidden');
    hookMedia().then(() => media.play().catch(() => {}));
  }

  async function hookMedia() {
    await ensureAudio();
    if (!mediaSource) {
      mediaSource = ctx.createMediaElementSource(media);
      mediaSource.connect(shifter);
    }
  }

  media.addEventListener('play', () => { hookMedia(); });
  $('fileInput').onchange = (e) => loadFile(e.target.files[0]);

  const drop = $('drop');
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.add('over');
  }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => {
    e.preventDefault();
    drop.classList.remove('over');
  }));
  drop.addEventListener('drop', (e) => loadFile(e.dataTransfer.files[0]));

  render();
})();
