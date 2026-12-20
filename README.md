# 🎵 YTmusic-transpose — 유튜브 키 변환기

👉 **바로 사용하기: https://paracleadmin.github.io/YTmusic-transpose/** (GitHub Pages를 켠 뒤)

유튜브 음악의 **키(조)를 실시간으로** 올리고 내리는 웹앱입니다. 템포(속도)는 그대로 둡니다.
서버 없이 정적 파일만으로 동작하므로 **GitHub Pages**에 그대로 올리면 됩니다.

## 기능

- 유튜브 링크 입력 → 플레이어 창에서 재생 → 키 변환된 소리로 듣기
- 반음 단위 ±12, 센트 단위 미세 조정(±50)
- 원래 키를 고르면 바뀐 키 표시 (예: C 장조 +2 → D 장조)
- 원본/변환 A/B 비교, 볼륨, 음질(지연) 선택
- 단축키: `↑` / `↓` 반음 조절, `0` 초기화
- **내 파일** 탭: 내 컴퓨터/휴대폰의 음악·영상 파일도 키 변환 재생
- 설정 자동 저장 (localStorage)

## 사용 방법 (유튜브)

1. **PC용 Chrome 또는 Edge**에서 페이지를 엽니다.
2. 유튜브 링크를 넣고 **▶ 열고 연결** (또는 Enter).
   → 영상이 페이지 안에서 재생되고, 작은 **변환 엔진 창**과 **공유 창**이 자동으로 뜹니다.
3. 공유 창에서 **Chrome 탭** → **“👉 이 탭을 선택하세요”** 탭을 고르고 **“탭 오디오도 공유”**를 켠 뒤 **공유**.
4. 끝! 원래 소리는 꺼지고 변환된 소리만 들립니다. `+` / `−` 로 키를 바꾸세요. 엔진 창은 최소화해 두면 됩니다.

> 한 번 연결하면 다른 링크를 넣고 **▶ 열고 연결**을 눌러도 곡만 바뀌고 연결은 그대로 유지됩니다.
>
> 공유 창을 아예 없앨 수는 없습니다. 브라우저 보안 규칙상 탭 소리를 가져올 때는 사용자가 직접 허락해야 하기 때문입니다.
> 처음에 팝업이 차단되면 주소창 오른쪽 아이콘에서 이 사이트의 팝업을 허용해 주세요.

### 같은 창 모드 (실험, 기본 켜짐)

새 창 없이 이 화면 안에서 바로 변환하는 방식입니다. 공유 창도 “이 탭 공유”만 허용하면 됩니다.
페이지가 자기 탭을 캡처하면서, Chrome의 새 옵션 `restrictOwnAudio`로 **페이지가 내는 변환된 소리는 캡처에서 빼고**
`suppressLocalAudioPlayback`으로 **유튜브 원본 소리만 끄는** 원리입니다.

- 연결할 때 Chrome이 `restrictOwnAudio`를 실제로 적용했는지 확인합니다. 지원하지 않는 Chrome이면 자동으로 꺼지고
  엔진 창 방식으로 바뀝니다. 이때는 **🔗 오디오 연결**을 한 번 더 눌러 주세요.
- Chrome에 따라 연결은 돼도 이 탭 전체 소리가 꺼져서 변환된 소리까지 안 들릴 수 있습니다. 그래서 처음 연결하면
  “소리가 들리나요?”를 묻고, **안 들려요**를 누르면 같은 창 모드를 끄고 그 자리에서 엔진 창 방식으로 연결합니다.
- 실험 기능이라 Chrome 버전·운영체제에 따라 동작이 다를 수 있습니다.

다른 사이트 재생이 막힌 영상(“동영상을 재생할 수 없음”)은 **유튜브에서 직접 열기**로 유튜브 탭을 연 뒤,
이 페이지로 돌아와 **🔗 오디오 연결**을 누르고 그 유튜브 탭을 고르면 됩니다.

## 공유 창 자동으로 넘기기 (선택)

웹페이지는 브라우저의 공유 창을 대신 누를 수 없습니다. 대신 Chrome을 **자동 선택 옵션**으로 실행하면
공유 창 없이 바로 연결됩니다. 연결을 기다리는 동안 이 앱의 탭 제목에 `YT Transpose`가 붙는데,
Chrome이 이 글자가 들어간 탭을 자동으로 골라 줍니다.

**별도 프로필로 실행하는 전용 바로가기**를 만드는 것을 권합니다. 평소 쓰는 Chrome을 닫을 필요가 없고,
옵션이 이 바로가기로 연 창에만 적용됩니다.

### Windows

1. 바탕화면 빈 곳을 오른쪽 클릭 → **새로 만들기 → 바로 가기**
2. 항목 위치에 아래 한 줄을 그대로 붙여넣기 (Edge는 앞부분을 `"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"`로 바꾸세요)

   ```
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="%LOCALAPPDATA%\YTTranspose" --auto-select-tab-capture-source-by-title="YT Transpose" "https://paracleadmin.github.io/YTmusic-transpose/?engine"
   ```

3. 이름을 `유튜브 키 변환기`로 정하고 **마침**.

### Mac

터미널에서 실행:

```bash
open -na "Google Chrome" --args --user-data-dir="$HOME/Library/Application Support/YTTranspose" --auto-select-tab-capture-source-by-title="YT Transpose" "https://paracleadmin.github.io/YTmusic-transpose/?engine"
```

### 처음 한 번

- 새 프로필이라 처음에는 **팝업 차단**이 뜹니다. 주소창 오른쪽 아이콘에서 이 사이트의 팝업을 허용해 주세요.
- 주소 끝의 `?engine`은 엔진 창 방식으로 고정하는 설정입니다 (자동 선택은 엔진 창 방식에서 동작합니다).

### 주의

- 이 옵션은 Chrome의 개발·테스트용 기능이라 버전에 따라 동작하지 않을 수 있습니다.
- 옵션을 켠 창에서는 **다른 사이트가 공유를 요청해도** 제목에 `YT Transpose`가 들어간 탭이 묻지 않고 공유됩니다.
  표시는 연결을 기다리는 동안에만 붙지만, 이 바로가기는 이 앱을 쓸 때만 사용하세요.

## 동작 원리

유튜브 영상의 오디오는 보안 정책(교차 출처) 때문에 웹페이지가 직접 가공할 수 없습니다. 그래서:

1. 변환 엔진 창이 `getDisplayMedia()`로 메인 탭(유튜브 영상이 재생되는 탭)의 **오디오를 캡처**하고
   (`suppressLocalAudioPlayback`으로 메인 탭의 원본 소리는 음소거)
2. 엔진 창의 `AudioWorklet`에서 **위상 보코더(피크 이동 + 위상 고정, Laroche–Dolson 방식)**로 피치를 바꾼 뒤
3. 엔진 창에서 스피커로 내보냅니다. (소리를 내는 창이 캡처되는 탭과 달라야 원본만 꺼지고 변환된 소리는 들리기 때문에 창이 따로 있습니다.)

키 설정은 `BroadcastChannel`로 메인 화면에서 엔진 창으로 실시간 전달됩니다.

모든 처리는 브라우저 안에서만 이루어지며 아무것도 업로드되지 않습니다.

### 제한 사항

- 탭 오디오 캡처는 **데스크톱 Chrome / Edge**에서만 됩니다 (원본 음소거는 Chrome 109+). Firefox, Safari, 모바일은 미지원 → 모바일은 **내 파일** 탭을 쓰세요.
- 처리 지연(약 50~150ms) 때문에 영상과 소리가 살짝 어긋날 수 있습니다. 음질을 “빠름”으로 하면 줄어듭니다.
- 페이지는 `https://` 또는 `http://localhost`에서 열어야 합니다 (`file://`로 직접 열면 동작하지 않음).

## 로컬에서 실행

```bash
cd YTmusic-transpose
python3 -m http.server 8000
```

브라우저에서 http://localhost:8000 을 엽니다.

## GitHub Pages 배포

1. 저장소 **Settings → Pages**로 갑니다.
2. **Source: Deploy from a branch** → Branch: `main` / `/ (root)` → **Save**.
3. 1~2분 뒤 https://paracleadmin.github.io/YTmusic-transpose/ 에서 열립니다.

이후 `main`에 푸시할 때마다 자동으로 다시 배포됩니다.

## 파일 구성

| 파일 | 역할 |
| --- | --- |
| `index.html` | 메인 화면 |
| `style.css` | 디자인 |
| `app.js` | 메인 화면 동작, 유튜브 플레이어, 엔진 창 제어, 파일 모드 |
| `pitch-worklet.js` | 실시간 피치 시프터 (AudioWorklet) |
| `engine.html` | 변환 엔진 창 (탭 캡처 + 키 변환 + 출력) |
| `.nojekyll` | GitHub Pages가 파일을 그대로 서빙하도록 설정 |
