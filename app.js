(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const KEY_NAMES = ['C', 'C♯/D♭', 'D', 'E♭', 'E', 'F', 'F♯/G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
  const STORE = 'yt-transpose-settings';

  // ---------- 설정 저장/불러오기 ----------
  const settings = Object.assign(
    { semi: 0, cents: 0, volume: 100, quality: '2048,4', origKey: '', mode: '', url: '', bypass: false, inPage: false, inPageOk: false },
    safeParse(localStorage.getItem(STORE))
  );
  // 주소에 ?engine 이 있으면 엔진 창 방식으로 고정 (자동 선택용 바로가기에서 사용)
  if (new URLSearchParams(location.search).has('engine')) settings.inPage = false;
  function safeParse(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
  const channel = new BroadcastChannel('yt-transpose');
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(settings)); } catch { /* ignore */ }
    // 변환 엔진 창에 설정 전달
    channel.postMessage({ from: 'app', type: 'settings', settings });
  }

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
          processorOptions: { pitch: pitchRatio(), fftSize, osamp, bypass: !!settings.bypass },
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
    $('bypass').checked = !!settings.bypass;
    $('inPage').checked = !!settings.inPage;
    $('hintInPage').classList.toggle('hidden', !settings.inPage);
    $('hintEngine').classList.toggle('hidden', !!settings.inPage);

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
  $('bypass').onchange = () => {
    settings.bypass = $('bypass').checked;
    sendToWorklet({ bypass: settings.bypass });
    save();
  };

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

  // ---------- 유튜브 플레이어 (메인 화면에 임베드) ----------
  const urlInput = $('ytUrl');
  urlInput.value = settings.url || '';
  const BASE_TITLE = document.title;
  // 연결을 기다리는 동안에만 붙는 영문 표시: Chrome 실행 옵션
  // --auto-select-tab-capture-source-by-title="YT Transpose" 로 자동 선택 가능 (다른 탭을 고르는 경우에만 사용)
  const PICK_TITLE = '👉 이 탭을 선택하세요 — 유튜브 키 변환기 · YT Transpose';
  const ENGINE_NAME = 'ytTransposeEngine';
  const canCapture = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);

  if (!canCapture) {
    $('ytUnsupported').classList.remove('hidden');
  }

  function setStatus(text, cls) {
    const el = $('captureStatus');
    el.textContent = text;
    el.className = 'status' + (cls ? ' ' + cls : '');
  }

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

  let ytApi = null;
  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) return Promise.resolve();
    if (!ytApi) {
      ytApi = new Promise((resolve) => {
        const prev = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => { if (prev) prev(); resolve(); };
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
      });
    }
    return ytApi;
  }
  loadYouTubeApi(); // 미리 불러와서 클릭하자마자 재생되게

  let player = null;
  let playerReady = false;
  let wantedVideo = null;

  function playVideo(v) {
    wantedVideo = v;
    $('playerWrap').classList.remove('hidden');
    if (!media.paused) media.pause();
    if (player && playerReady) {
      player.loadVideoById({ videoId: v.id, startSeconds: v.t || 0 });
      return;
    }
    if (player) return; // 준비되면 onReady에서 wantedVideo 재생
    loadYouTubeApi().then(() => {
      if (player) return;
      player = new YT.Player('ytPlayer', {
        videoId: v.id,
        playerVars: { autoplay: 1, start: v.t || 0, playsinline: 1, rel: 0 },
        events: {
          onReady: (e) => {
            playerReady = true;
            if (wantedVideo && wantedVideo.id !== v.id) {
              e.target.loadVideoById({ videoId: wantedVideo.id, startSeconds: wantedVideo.t || 0 });
            } else {
              e.target.playVideo();
            }
          },
          onError: (e) => {
            const code = e.data;
            if (code === 101 || code === 150 || code === 153) {
              setStatus('이 영상은 다른 사이트 재생이 막혀 있어요. 아래 “유튜브에서 직접 열기”를 눌러 주세요.', 'err');
            } else {
              setStatus('플레이어 오류(' + code + '). 링크를 확인해 주세요.', 'err');
            }
          },
        },
      });
    });
  }

  // ---------- 변환 엔진 창 ----------
  let engineWin = null;
  let engineState = 'closed'; // closed | waiting | connected | idle
  let engineTarget = 'app';

  function engineAlive() {
    try { return !!(engineWin && !engineWin.closed); } catch { return false; }
  }

  function engineFeatures() {
    // Chrome 공유 창(약 610×615)이 잘리지 않도록 넉넉하게
    const w = Math.min(760, (screen.availWidth || 1280) - 40);
    const h = Math.min(760, (screen.availHeight || 800) - 60);
    const sw = screen.availWidth || 1280;
    const left = (screen.availLeft || 0) + Math.max(0, sw - w - 24);
    const top = (screen.availTop || 0) + 40;
    return `popup,width=${w},height=${h},left=${left},top=${top}`;
  }

  // 엔진 창을 열면, 엔진 창이 열리자마자 공유 창을 띄움
  // ---------- 기본 방식: 이 탭이 자기 자신을 캡처 → 소리는 엔진 창에서 ----------
  // 자기 탭 캡처라 Chrome이 탭 목록 없이 “이 탭 공유 [허용]”만 물어봄.
  // 캡처한 오디오는 엔진 창으로 넘겨서 엔진 창이 소리를 냄 (이 탭은 원본 음소거).
  const SELF_CAPTURE = {
    video: { displaySurface: 'browser', frameRate: { ideal: 1, max: 5 } },
    audio: {
      suppressLocalAudioPlayback: true,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    systemAudio: 'exclude',
    monitorTypeSurfaces: 'exclude',
  };

  function smallEngineFeatures() {
    const w = 380;
    const h = 300;
    const left = (screen.availLeft || 0) + Math.max(0, (screen.availWidth || 1280) - w - 24);
    const top = (screen.availTop || 0) + Math.max(0, (screen.availHeight || 800) - h - 48);
    return `popup,width=${w},height=${h},left=${left},top=${top}`;
  }

  async function waitForEngineAttach(win, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (win && !win.closed && typeof win.__engineAttach === 'function') return true; } catch { /* 로딩 중 */ }
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  }

  // 반드시 클릭 처리 안에서 호출 (공유 요청을 먼저 하고, 그다음 엔진 창을 엶)
  function startRelay() {
    engineTarget = 'app';
    const capture = navigator.mediaDevices.getDisplayMedia(SELF_CAPTURE);
    let win = engineAlive() ? engineWin : null;
    if (win) {
      try {
        if (!win.location.search.includes('relay')) win.location.href = 'engine.html?relay';
      } catch { /* ignore */ }
    } else {
      win = window.open('engine.html?relay', ENGINE_NAME, smallEngineFeatures());
    }
    if (!win) {
      capture.then((s) => s.getTracks().forEach((t) => t.stop()), () => {});
      setStatus('팝업이 차단됐어요. 주소창 오른쪽에서 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.', 'err');
      return false;
    }
    engineWin = win;
    setEngineState('relaywait');

    capture.then(async (stream) => {
      if (stream.getAudioTracks().length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        setEngineState('noaudio');
        return;
      }
      if (!(await waitForEngineAttach(win, 8000))) {
        stream.getTracks().forEach((t) => t.stop());
        setEngineState('error', { message: '엔진 창이 열리지 않았어요' });
        return;
      }
      win.__engineAttach(stream);
    }, (err) => {
      try { if (!win.closed && engineState !== 'connected') win.close(); } catch { /* ignore */ }
      setEngineState(err && err.name === 'NotAllowedError' ? 'cancelled' : 'error', { message: err && err.message });
    });
    return true;
  }

  function startEngine(target) {
    engineTarget = target;
    if (target === 'app') document.title = PICK_TITLE;
    if (engineAlive()) {
      if (engineWin.location.search.includes('target=youtube') !== (target === 'youtube')) {
        engineWin.location.href = 'engine.html' + (target === 'youtube' ? '?target=youtube' : '');
      } else {
        channel.postMessage({ from: 'app', type: 'reselect' });
      }
      try { engineWin.focus(); } catch { /* ignore */ }
      return true;
    }
    engineWin = window.open('engine.html' + (target === 'youtube' ? '?target=youtube' : ''), ENGINE_NAME, engineFeatures());
    if (!engineWin) {
      document.title = BASE_TITLE;
      setStatus('팝업이 차단됐어요. 주소창 오른쪽에서 이 사이트의 팝업을 허용한 뒤 다시 눌러 주세요.', 'err');
      return false;
    }
    setEngineState('waiting');
    return true;
  }

  function setEngineState(state, extra) {
    engineState = state;
    if (inPageStream) return; // 같은 창 모드로 연결돼 있으면 화면은 그대로
    const connected = state === 'connected';
    $('connectTab').classList.toggle('hidden', connected);
    $('disconnectTab').classList.toggle('hidden', !connected);
    if (state !== 'waiting') document.title = BASE_TITLE;
    switch (state) {
      case 'relaywait':
        setStatus('공유 창에서 [허용]을 눌러 주세요. (“탭 오디오”가 켜져 있어야 해요)', '');
        break;
      case 'waiting':
        if (engineTarget === 'app') document.title = PICK_TITLE;
        setStatus(engineTarget === 'youtube'
          ? '공유 창에서 방금 연 유튜브 탭을 고르고 “탭 오디오도 공유”를 켠 뒤 [공유]를 눌러 주세요.'
          : '공유 창에서 “👉 이 탭을 선택하세요” 탭을 고르고 “탭 오디오도 공유”를 켠 뒤 [공유]를 눌러 주세요.', '');
        break;
      case 'connected':
        if (extra && extra.audioState && extra.audioState !== 'running') {
          setStatus('연결됐지만 엔진 창의 소리가 꺼져 있어요. 엔진 창의 “🔊 소리 켜기”를 눌러 주세요.', 'err');
        } else {
          setStatus('✅ 연결됨 — 키를 바꿔 보세요!', 'ok');
        }
        break;
      case 'cancelled':
        setStatus('공유가 취소됐어요. “🔗 오디오 연결”로 다시 연결할 수 있어요.', 'err');
        break;
      case 'noaudio':
        setStatus('오디오가 없어요. “탭 오디오도 공유”를 켜고 “🔗 오디오 연결”을 눌러 주세요.', 'err');
        break;
      case 'error':
        setStatus('연결 실패' + (extra && extra.message ? ': ' + extra.message : '') + '. “🔗 오디오 연결”로 다시 시도해 주세요.', 'err');
        break;
      case 'ended':
        setStatus('공유가 끝났어요. “🔗 오디오 연결”로 다시 연결할 수 있어요.', '');
        break;
      default:
        setStatus('연결 안 됨', '');
    }
  }

  channel.onmessage = (e) => {
    const d = e.data || {};
    if (d.from !== 'engine' || d.type !== 'status') return;
    if (d.target) engineTarget = d.target;
    if (d.state === 'waiting') channel.postMessage({ from: 'app', type: 'settings', settings });
    if (d.state === 'closed') { engineClosed(); return; }
    setEngineState(d.state, d);
  };

  // 엔진 창이 닫힘: 취소/오류 안내는 지우지 않고 유지
  function engineClosed() {
    if (['cancelled', 'error', 'noaudio'].includes(engineState)) {
      engineState = 'closed';
      return;
    }
    if (engineState !== 'closed') setEngineState('closed');
  }

  setInterval(() => {
    if (engineWin && !engineAlive()) {
      engineWin = null;
      engineClosed();
    }
  }, 1000);

  // 링크 열기 = 영상 재생 + (연결 안 돼 있으면) 엔진 창 열기 → 공유 창 자동 표시
  // ---------- 같은 창 모드 (실험) ----------
  // 이 탭이 자기 자신을 캡처: 유튜브 원본 소리는 끄고(suppressLocalAudioPlayback),
  // 이 페이지가 내는 변환된 소리는 캡처에서 빼서(restrictOwnAudio) 그대로 들리게 함.
  // Chrome이 restrictOwnAudio를 실제로 적용하지 않으면 엔진 창 방식으로 자동 전환.
  let inPageStream = null;
  let inPageSource = null;

  function setConnectedUi(connected) {
    $('connectTab').classList.toggle('hidden', connected);
    $('disconnectTab').classList.toggle('hidden', !connected);
  }

  $('scYes').onclick = () => {
    $('soundCheck').classList.add('hidden');
    settings.inPageOk = true;
    save();
    setStatus('✅ 연결됨 (같은 창 모드) — 키를 바꿔 보세요!', 'ok');
  };
  // 안 들리면: 같은 창 모드를 끄고, 이 클릭으로 바로 엔진 창 연결
  $('scNo').onclick = () => {
    $('soundCheck').classList.add('hidden');
    stopInPage(false);
    settings.inPage = false;
    save();
    render();
    if (startRelay()) {
      setStatus('이 Chrome은 같은 창 모드에서 소리가 꺼져요. 엔진 창 방식으로 바꿨어요 — 공유 창에서 “👉 이 탭을 선택하세요” 탭을 고르세요.', '');
    }
  };

  function stopInPage(showMsg) {
    $('soundCheck').classList.add('hidden');
    if (inPageSource) { try { inPageSource.disconnect(); } catch { /* ignore */ } }
    if (inPageStream) inPageStream.getTracks().forEach((t) => t.stop());
    const was = !!inPageStream;
    inPageSource = null;
    inPageStream = null;
    if (was) {
      setConnectedUi(false);
      if (showMsg) setStatus('공유가 끝났어요. “🔗 오디오 연결”로 다시 연결할 수 있어요.', '');
    }
  }

  async function startInPage() {
    const engineReady = ensureAudio();
    setStatus('공유 창에서 [공유]를 눌러 주세요. (같은 창 모드 · 실험)', '');
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: 'browser', frameRate: { ideal: 1, max: 5 } },
        audio: {
          suppressLocalAudioPlayback: true,
          restrictOwnAudio: true,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'exclude',
        systemAudio: 'exclude',
        monitorTypeSurfaces: 'exclude',
      });
    } catch (err) {
      if (err && err.name === 'NotAllowedError') setStatus('공유가 취소됐어요. “🔗 오디오 연결”로 다시 연결할 수 있어요.', 'err');
      else setStatus('연결 실패: ' + (err && err.message ? err.message : err), 'err');
      return;
    }

    const track = stream.getAudioTracks()[0];
    if (!track) {
      stream.getTracks().forEach((t) => t.stop());
      setStatus('오디오가 없어요. “탭 오디오도 공유”를 켜고 “🔗 오디오 연결”을 눌러 주세요.', 'err');
      return;
    }

    if (track.getSettings().restrictOwnAudio !== true) {
      // 이 Chrome에서는 같은 창 모드가 안 됨 → 다음부터 엔진 창 방식 사용
      stream.getTracks().forEach((t) => t.stop());
      settings.inPage = false;
      save();
      render();
      setStatus('이 Chrome은 같은 창 모드를 아직 지원하지 않아요. 엔진 창 방식으로 바꿨으니 “🔗 오디오 연결”을 한 번 더 눌러 주세요.', 'err');
      $('connectTab').focus();
      return;
    }

    try {
      await engineReady;
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      setStatus('오디오 엔진을 시작하지 못했어요: ' + err.message, 'err');
      return;
    }
    if (ctx.state !== 'running') { try { await ctx.resume(); } catch { /* ignore */ } }
    if (engineAlive()) channel.postMessage({ from: 'app', type: 'stop' });

    stopInPage(false);
    inPageStream = stream;
    inPageSource = ctx.createMediaStreamSource(new MediaStream([track]));
    inPageSource.connect(shifter);
    stream.getTracks().forEach((t) => t.addEventListener('ended', () => {
      if (inPageStream === stream) stopInPage(true);
    }));
    setConnectedUi(true);
    if (settings.inPageOk) {
      setStatus('✅ 연결됨 (같은 창 모드) — 키를 바꿔 보세요!', 'ok');
    } else {
      // 스피커로 실제 소리가 나는지는 페이지가 알 수 없으므로 사용자에게 한 번 확인
      setStatus('✅ 연결됨 (같은 창 모드 · 실험)', 'ok');
      $('soundCheck').classList.remove('hidden');
    }
  }

  function isConnected() {
    return !!inPageStream || (engineState === 'connected' && engineAlive() && engineTarget === 'app');
  }

  function connect() {
    if (!canCapture) return;
    if (settings.inPage) startInPage();
    else startRelay();
  }

  $('openPlayer').onclick = () => {
    const v = getVideo();
    if (!v) return;
    playVideo(v);
    if (isConnected()) {
      setStatus('🎵 곡을 바꿨어요. 연결은 그대로예요.', 'ok');
      return;
    }
    connect();
  };
  urlInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') $('openPlayer').click(); });

  $('connectTab').onclick = () => {
    if (!canCapture) return;
    // 유튜브 탭(다른 탭)은 같은 창 모드로 캡처할 수 없으므로 엔진 창 사용
    if (engineTarget === 'youtube') startEngine('youtube');
    else connect();
  };
  $('disconnectTab').onclick = () => {
    if (inPageStream) {
      stopInPage(false);
      setStatus('연결 안 됨', '');
      return;
    }
    channel.postMessage({ from: 'app', type: 'stop' });
    setEngineState('closed');
  };

  $('inPage').onchange = () => {
    settings.inPage = $('inPage').checked;
    save();
    render();
  };

  // 임베드가 막힌 영상: 유튜브를 새 탭으로 열고, 이 탭으로 돌아와 연결
  $('openYoutube').onclick = () => {
    const v = getVideo();
    if (!v) return;
    if (player && playerReady) player.stopVideo();
    engineTarget = 'youtube';
    if (engineAlive()) channel.postMessage({ from: 'app', type: 'stop' });
    window.open('https://www.youtube.com/watch?v=' + encodeURIComponent(v.id) + (v.t ? '&t=' + v.t + 's' : ''), '_blank');
    setStatus('유튜브 탭이 열렸어요. 이 탭으로 돌아와 “🔗 오디오 연결”을 누르고 그 유튜브 탭을 고르세요.', '');
  };

  // ---------- 파일 모드 ----------
  const media = $('media');
  let mediaSource = null;
  let currentObjectUrl = null;

  // 메인 탭이 캡처 중이면 이 탭 소리가 꺼져 있으므로, 파일 재생 시 엔진을 멈춤
  function leaveYouTubeMode() {
    if (player && playerReady) player.pauseVideo();
    if (inPageStream) {
      stopInPage(false);
      setStatus('연결 안 됨', '');
    }
    if (engineAlive() && engineTarget === 'app') {
      channel.postMessage({ from: 'app', type: 'stop' });
      setEngineState('closed');
    }
  }

  function loadFile(file) {
    if (!file) return;
    leaveYouTubeMode();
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

  media.addEventListener('play', () => { leaveYouTubeMode(); hookMedia(); });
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

  // 진단용 (개발자 도구에서 확인)
  window.__app = { ctx: () => ctx, output: () => gain, mode: () => (inPageStream ? 'inpage' : engineState) };

  render();
})();
