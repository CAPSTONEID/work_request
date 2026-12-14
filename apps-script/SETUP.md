# Apps Script 설정 순서
업무 요청서(work-req.capstone.id) → Apps Script → Dropbox 옵시디언 볼트(`03 - Work/06 - Work Reqeust`)
## 0. 시작 전 상태
- `Code.gs`, `submit.ts`, `selftest.cjs`는 커밋 `9f11e63`으로 이미 푸시됐다.
- `submit.ts`의 `GAS_URL`이 아직 `REPLACE_ME`라서 **라이브 폼은 지금 전송하면 실패 문구가 뜬다.**
  ‣ 아래 1~6단계를 끝내면 해결된다.
- 볼트에 `06 - Work Reqeust/_attachments` 폴더는 만들어 두었다.
- 새 노트는 진행상태 `요청접수`로 만든다. 볼트 플러그인(SINS । Status Auto Move)이 `진행예정`으로 바뀐 03 - Work 노트를 `01 - Project`로 옮기기 때문이다.
## 1. Dropbox 앱 만들기
1. https://www.dropbox.com/developers/apps → **Create app**
2. API : **Scoped access**, 접근 범위 : **Full Dropbox**
   ‣ 볼트가 `/Obsidian` 아래에 있어서 App folder로는 접근할 수 없다
3. 앱 이름 입력(예 : `work-request-relay`) → **Create app**
4. **Permissions** 탭 → `files.metadata.read`, `files.content.write`, `files.content.read` 체크 → **Submit**
5. **Settings** 탭 → `App key`, `App secret` 복사
- 확인 : Permissions 탭에 세 권한이 체크된 채로 저장돼 있다.
## 2. Apps Script 프로젝트 만들기
1. https://script.google.com → **새 프로젝트**, 이름 `업무요청 릴레이`
2. 기본 `Code.gs` 내용을 지우고 `apps-script/Code.gs` 전체를 붙여넣기 → 저장
3. **프로젝트 설정(톱니)** → **스크립트 속성 추가**
   - `DROPBOX_APP_KEY` : App key
   - `DROPBOX_APP_SECRET` : App secret
   - `NOTIFY_EMAIL` : 알림 받을 메일(선택, 비우면 스크립트 소유자 메일)
- 확인 : 저장할 때 문법 오류가 나지 않는다.
## 3. Dropbox 토큰 발급과 연결 확인
1. 함수 목록에서 `step1_getAuthUrl` → **실행**
   ‣ 첫 실행 때 권한 승인 창이 뜬다. "확인되지 않은 앱"이 나오면 **고급 → (프로젝트명)으로 이동 → 허용**
2. 실행 로그의 주소를 브라우저에서 열고 **허용** → 화면에 뜬 코드 복사
3. 스크립트 속성에 `DROPBOX_AUTH_CODE` = 복사한 코드 추가
4. `step2_saveRefreshToken` 실행 → 로그 `refresh token 저장 완료`
   ‣ 코드는 몇 분 안에 만료되고 한 번만 쓸 수 있다. 실패하면 1번부터 다시
5. `step3_test` 실행
- 확인 : 로그에 Dropbox 계정 이름과 `/Obsidian/SiNSRA2/03 - Work/06 - Work Reqeust`가 나온다.
## 4. 웹앱 배포
1. **배포 → 새 배포 → 유형 선택(톱니) → 웹 앱**
2. 실행 계정 : **나**, 액세스 권한 : **모든 사용자** → **배포**
3. `https://script.google.com/macros/s/.../exec` 주소 복사
- 확인 : 그 주소를 브라우저로 열면 `{"ok":true,"service":"work-request-relay"}`가 보인다.
## 5. 폼 연결과 로컬 테스트
1. `src/lib/submit.ts`의 `GAS_URL`을 4단계 주소로 바꾸기
2. `npm run dev`로 폼을 열고 아래 3건을 차례로 전송
   - 첨부 없이 전송 → 볼트에 `YYYY-MM-DD । “<이름>” 의 요청업무.md` 노트가 생기고 Gmail 알림이 온다
   - 이미지 1개 첨부 → `_attachments/<YYYY-MM-DD HHmm 요청자>/`에 파일이 올라가고 노트에 미리보기(`![[...]]`)가 보인다
   - 같은 이름 파일 2개 첨부 → 두 번째 파일이 `이름 (2).확장자`로 저장된다
3. 노트 속성(진행상태 `진행예정`, 시작, 종료, 담당 및 관련자)이 옵시디언에서 정상으로 보이는지 확인
- 실패하면 Apps Script **실행** 메뉴의 로그에서 오류 문구를 먼저 본다.
## 6. 푸시와 라이브 확인
1. `submit.ts` 변경을 커밋, 푸시
2. GitHub Actions 빌드가 끝나면 Pages 설정 확인
   - `gh api repos/CAPSTONEID/work_request/pages`에서 `build_type=workflow`, `cname=work-req.capstone.id`
3. https://work-req.capstone.id 에서 5단계 첫 번째 테스트를 한 번 더 진행
4. 테스트로 만든 노트와 첨부 폴더 삭제
## 코드를 고친 뒤 재배포
**배포 → 배포 관리 → 연필 → 버전 : 새 버전 → 배포**
‣ 새 배포를 만들면 `/exec` 주소가 바뀌어서 `GAS_URL`도 다시 바꿔야 한다.
## 문제 해결
- `Dropbox 토큰 갱신 실패` : App key, secret, refresh token 중 하나가 틀렸다. 3단계를 다시 한다.
- `Dropbox 오류 401` 또는 `missing_scope` : 1단계 권한을 저장하지 않았다. 권한을 저장한 뒤 3단계를 다시 한다.
  ‣ 다시 한 뒤에도 속성에 `DROPBOX_AUTH_CODE`가 남아 있으면 `step2_saveRefreshToken`이 실행되지 않은 것이다.
- `Dropbox 오류 409 path/not_found` : 볼트 경로가 다르다. `Code.gs` 맨 위 `REQUEST_DIR`를 확인한다.
- 첨부 업로드만 실패 : 브라우저 개발자도구 Network 탭에서 `content.dropboxapi.com` 요청의 오류를 확인한다.
- `요청이 너무 많습니다` : 시간당 30건 제한(`RATE_LIMIT`)에 걸렸다. 1시간 뒤 풀린다.
## 동작 방식
1. 첨부파일이 있으면 `uploadLinks` → Dropbox 임시 업로드 링크(1시간 유효) 발급 → 브라우저가 `_attachments/<YYYY-MM-DD HHmm 요청자>/`에 직접 업로드
2. `submit` → 업무일정 템플릿 속성으로 노트 생성 → Gmail 알림
## 주의
- 웹앱이 공개 주소라 누구나 호출할 수 있다. 시간당 30건 제한과 입력 길이 제한만 걸려 있다.
- 업로드 링크 1개로 최대 150MB까지 올라간다. 50MB 제한은 폼 화면에서만 건다.
