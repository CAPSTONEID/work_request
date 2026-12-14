# Apps Script 설정
업무 요청서 → Dropbox 옵시디언 볼트(`03 - Work/06 - Work Reqeust`) 릴레이. 최초 1회만 하면 된다.
## 1. Dropbox 앱 만들기
1. https://www.dropbox.com/developers/apps 접속 → **Create app**
2. **Scoped access** 선택, 접근 범위는 **Full Dropbox** (볼트가 `/Obsidian` 아래에 있어서 App folder로는 접근 못 함)
3. 앱 이름 입력(예 : `work-request-relay`) → Create
4. **Permissions** 탭에서 `files.metadata.read`, `files.content.write`, `files.content.read` 체크 → **Submit**
   ‣ 권한을 바꾼 뒤에는 토큰을 다시 발급해야 한다(3단계 재실행)
5. **Settings** 탭의 `App key`, `App secret` 복사
## 2. Apps Script 프로젝트 만들기
1. https://script.google.com → **새 프로젝트**, 이름 `업무요청 릴레이`
2. `Code.gs` 내용을 전부 지우고 이 폴더의 `Code.gs`를 붙여넣고 저장
3. 왼쪽 **프로젝트 설정(톱니)** → 맨 아래 **스크립트 속성** 추가
   - `DROPBOX_APP_KEY` : App key
   - `DROPBOX_APP_SECRET` : App secret
   - `NOTIFY_EMAIL` : 알림 받을 메일(선택, 비우면 스크립트 소유자 메일)
## 3. Dropbox refresh token 발급
1. 편집기 상단 함수 목록에서 `step1_getAuthUrl` 선택 → **실행** (첫 실행 때 권한 승인)
2. 실행 로그의 주소를 브라우저에서 열고 **허용** → 화면에 뜬 코드 복사
3. 스크립트 속성에 `DROPBOX_AUTH_CODE` = 복사한 코드 추가
4. `step2_saveRefreshToken` 실행 → 로그에 `refresh token 저장 완료`
   ‣ 코드는 몇 분 안에 만료된다. 실패하면 1번부터 다시
5. `step3_test` 실행 → 로그에 Dropbox 계정 이름과 `/Obsidian/SiNSRA2/03 - Work/06 - Work Reqeust` 가 나오면 연결 완료
## 4. 웹앱 배포
1. 오른쪽 위 **배포 → 새 배포** → 유형 **웹 앱**
2. 실행 계정 : **나**, 액세스 권한 : **모든 사용자**
3. 배포 → 나온 `https://script.google.com/macros/s/.../exec` 주소 복사
4. `src/lib/submit.ts`의 `GAS_URL` 값을 이 주소로 바꾸고 푸시
## 코드를 고친 뒤
**배포 → 배포 관리 → 연필 → 버전 : 새 버전 → 배포**. 이렇게 해야 `/exec` 주소가 그대로 유지된다(새 배포를 만들면 주소가 바뀜).
## 확인
- 브라우저에서 `/exec` 주소를 열면 `{"ok":true,"service":"work-request-relay"}`
- 셀프테스트 : `node apps-script/selftest.cjs`
## 동작 방식
1. 첨부파일이 있으면 `uploadLinks` → Dropbox 임시 업로드 링크(1시간 유효) 발급 → 브라우저가 `Attach/<요청ID>/`에 직접 업로드
2. `submit` → `YYYY-MM-DD । 업무요청 । <요청내용> । <이름>.md` 노트 생성(업무일정 템플릿 속성) → Gmail 알림
## 주의
- 웹앱이 공개 주소라 누구나 호출할 수 있다. 시간당 30건 제한(`RATE_LIMIT`)과 입력 길이 제한만 걸려 있다.
- 업로드 링크 1개로 최대 150MB까지 올라간다. 50MB 제한은 폼 화면에서만 건다.
