# Agent Hub

![Mockup giao diện Trợ lý chat Agent Hub](docs/agent-hub-chat-mockup.svg)

![Mockup màn hình Các tác vụ Agent Hub](docs/agent-hub-inbox-mockup.svg)

*Mockup dùng dữ liệu minh họa; giao diện thực tế phụ thuộc vào kết nối và cấu hình của host.*

Agent Hub là trạm làm việc AI chạy trên một máy host luôn bật. Nó đọc tin từ Lark (tài khoản cá nhân và bot), Slack, repo local, GitLab và các nguồn log do bạn cấu hình; sau đó dùng Claude Code hoặc Codex để phân tích, soạn trả lời và chuẩn bị bản vá. Mọi việc gửi ra ngoài đều cần người dùng xác nhận, trừ khi bạn bật tự động trả lời.

## Đề xuất P0: một link cho sản phẩm AI

**Ý tưởng trình bày với Vincent:** biến mỗi kết quả AI thành một *workspace có thể tiếp tục*, thay vì một file hoặc ảnh chụp rời. Một link mở ra bản xem, source, lịch sử phiên bản, prompt và skill đã dùng, cùng nút tiếp tục trên môi trường được cấp quyền. Người nhận nhìn thấy kết quả trước; khi cần mới mở phần kỹ thuật để làm tiếp.

**Pilot hiện có:** [Agent Hub trên GitHub](https://github.com/quochuynh67/quoc-agent-hub) là link chung cho source, hướng dẫn chạy, [manifest bàn giao mẫu](artifact-manifest.example.json), [skill tiếp tục công việc](skills/agent-hub-handoff/SKILL.md) và [mockup Trợ lý chat](docs/agent-hub-chat-mockup.svg), [mockup Các tác vụ](docs/agent-hub-inbox-mockup.svg). Đây là bản chạy trên host cá nhân để thử luồng Lark → bằng chứng → agent → bản nháp/job. Nó **chưa** là nơi chạy chung của công ty; người khác muốn chạy phải clone repo và cấu hình quyền, CLI, secret trên máy của họ.

| Tầng Vincent đề xuất | Trải nghiệm cần đạt | Tình trạng pilot và bước tiếp theo |
| --- | --- | --- |
| 1. Chia sẻ | Một URL mở được kết quả, biết ai làm, bản nào, source ở đâu, tiếp tục từ đâu | Repo + README + mockup đã có. Chuẩn hóa một manifest cho mỗi artifact với `title`, `owner`, `preview`, `source`, `version`, `prompt`, `skills`, `run` và quyền xem. |
| 2. Chạy chung | Mở link để chạy prototype/agent, fork và tiếp tục trên đúng prompt + skill | Cần dịch vụ preview/sandbox theo phiên, lưu artifact và phiên bản, quyền theo nhóm, giới hạn tài nguyên. CLI cá nhân vẫn có thể là công cụ tạo artifact. |
| 3. Nội bộ 24/7 | Agent và dữ liệu chạy trên hạ tầng công ty, không phụ thuộc laptop | Cần database, hàng đợi bền vững, secret vault, SSO, audit log, giám sát và cơ chế duyệt trước hành động có tác động. Host hiện tại chỉ là bằng chứng sản phẩm. |

**Đề xuất P0 cụ thể:** chọn một prototype đang làm trong nhóm, tạo một bản ghi artifact có link xem, repo/commit, prompt, skill, người sở hữu và hướng dẫn chạy. Một đồng nghiệp chưa tham gia dự án mở link, hiểu kết quả và tiếp tục một thay đổi nhỏ mà không cần hỏi lại tác giả. Đo thời gian từ lúc mở link đến lúc có bản sửa đầu tiên; đó là thước đo trực tiếp cho mục tiêu “không phải giải thích lại”.

**Kịch bản trình bày 5 phút:** (1) mở hai mockup để cho thấy đầu vào công việc và đầu ra agent; (2) mở một job đã hoàn thành để chỉ nguồn bằng chứng, bản nháp và trạng thái kiểm chứng; (3) chỉ repo/commit và lệnh chạy trên máy mới; (4) minh họa manifest `prompt + skills + run` mà người kế tiếp sẽ nhận; (5) kết bằng một quyết định: chọn artifact pilot và người phụ trách chỗ lưu/preview tầng 1. Các màn hình chứa tin công việc thật chỉ demo trong môi trường được cấp quyền.

**Điểm cần chốt với nhóm:** ai được xem và fork artifact; prototype nào làm pilot đầu tiên; artifact nào cần chạy trực tiếp; prompt/skill được lưu ở repo hay registry; thời gian giữ bản preview; giới hạn chi phí và quyền của agent. Tầng 1 nên chứng minh khả năng bàn giao trước khi cam kết hạ tầng tầng 2–3.

Tài liệu này là **nguồn duy nhất về hành vi và setup** của dự án. Manifest và skill chỉ đóng gói thông tin bàn giao cho người tiếp tục. Cả Claude Code (qua `CLAUDE.md`) và Codex (qua `AGENTS.md`) đều phải đọc README trước khi sửa code. Khi thay đổi hành vi, cập nhật đúng mục liên quan ở đây trong cùng thay đổi.

Mục lục: [1. Kiến trúc](#1-kiến-trúc) · [2. Cấu trúc thư mục](#2-cấu-trúc-thư-mục) · [3. Yêu cầu](#3-yêu-cầu) · [4. Chạy](#4-chạy) · [5. Cấu hình](#5-cấu-hình) · [6. Kết nối tích hợp](#6-kết-nối-tích-hợp) · [7. Tính năng](#7-tính-năng) · [8. Điều phối AI](#8-điều-phối-ai) · [9. Dữ liệu và bảo mật](#9-dữ-liệu-và-bảo-mật) · [10. API](#10-api) · [11. Kiểm thử và build](#11-kiểm-thử-và-build) · [12. Quy ước khi nhiều agent cùng phát triển](#12-quy-ước-khi-nhiều-agent-cùng-phát-triển) · [13. Sự cố thường gặp](#13-sự-cố-thường-gặp) · [14. Đã biết và việc còn lại](#14-đã-biết-và-việc-còn-lại)

---

## 1. Kiến trúc

```text
Trình duyệt (React, http://127.0.0.1:8788)
  │  start_local.mjs: phục vụ web/dist, cấp token ngẫu nhiên cho /api/local-pair
  ▼
server.mjs (Node, http://127.0.0.1:8787, Bearer token)
  ├─ connectors/lark_personal.mjs → lark-cli --profile <profile> (tài khoản user)
  ├─ Lark bot / Slack          → HTTPS tới API của nền tảng (app token)
  ├─ repo local, GitLab        → git, gh, API GitLab (chỉ đọc khi phân tích)
  ├─ agent_runner.mjs          → claude / codex / CLI khác (headless)
  └─ data/local/*.json         → lưu trạng thái (không có database)
```

Các điểm quan trọng:

- **Backend chạy trên máy host.** Giao diện có thể mở trên máy khác, nhưng mọi tiến trình CLI, repo và token đều nằm trên host.
- **Không có database.** Trạng thái lưu trong các file JSON ở `data/local/`, ghi bằng cách ghi tạm rồi đổi tên, quyền `0600`.
- **Lark cá nhân không dùng SDK.** Backend gọi `lark-cli` bằng `spawn` với tham số dạng mảng, đọc JSON từ stdout. Không có lệnh nào đi qua shell.
- **Mọi job có bản sao cấu hình riêng.** Job ghi lại `modelPolicy` lúc tạo, nên đổi cấu hình không ảnh hưởng job đang chạy.

## 2. Cấu trúc thư mục

| Đường dẫn | Vai trò |
| --- | --- |
| `server.mjs` | Backend chính: quét, job, API, luồng trả lời, chat assistant, kiểm chứng. |
| `start_local.mjs` | Launcher cho máy đang mở trình duyệt: tạo config tạm, token ngẫu nhiên, chạy backend và phục vụ `web/dist`. |
| `host_service.mjs` | Cài/gỡ LaunchAgent trên macOS (`install`, `uninstall`, `status`). |
| `agent_runner.mjs` | Chạy CLI headless, chọn CLI theo thứ tự ưu tiên, chuyển dự phòng khi hết quota. |
| `model_policy.mjs` | Chính sách điều phối AI: vai trò, người kiểm chứng, vòng sửa, ghim model theo tác vụ. |
| `cli_inventory.mjs` | Kiểm tra CLI đã cài, phiên bản và trạng thái đăng nhập. |
| `quota_status.mjs` | Đọc và chuẩn hóa dữ liệu quota. |
| `auto_reply.mjs` | Quy tắc tự trả lời: tránh trả lời trùng, khóa khi người khác đã trả lời. |
| `direct_message.mjs` | Tin nhắn riêng, đọc file Markdown trong thư mục được phép. |
| `assistant_commands.mjs` | Phân tích lệnh chat riêng với bot (`chat với … về …`, `gửi … cho …`). |
| `bug_links.mjs`, `bug_followup.mjs`, `work_intent.mjs` | Nhận diện link Lark, bug, câu hỏi và ý định công việc. |
| `lark_links.mjs`, `lark_document_request.mjs`, `lark_event_stream.mjs` | Xử lý link Lark, yêu cầu tài liệu, stream sự kiện bot. |
| `slack_socket_stream.mjs` | Slack Socket Mode. |
| `gitlab_repos.mjs`, `gitlab_issues.mjs`, `repo_pull.mjs`, `workspaces.mjs` | Repo GitLab, issue GitLab, `git pull --ff-only`, quét thư mục repo. |
| `grafana_loki.mjs`, `work_evidence_cli.mjs`, `analysis_sources.mjs` | Nguồn log/tài liệu cho phân tích (Grafana Loki, Meegle, Lark Wiki). |
| `connectors/lark_personal.mjs` | Connector Lark cá nhân qua `lark-cli`. |
| `config.example.json` | Mẫu cấu hình đầy đủ (có chú thích trong mục 5). |
| `config.local.json` | Cấu hình riêng của máy này (dùng cho launcher). **Không commit.** |
| `data/local/` | Trạng thái runtime. **Không commit.** |
| `web/` | Giao diện React + Vite. Build ra `web/dist`. |
| `*.test.mjs` | Test đơn vị và test tích hợp (chạy bằng `node --test`). |

Giao diện (`web/src`):

- `pages/Today.jsx` — trang Overall.
- `pages/Inbox.jsx` — Các tác vụ.
- `pages/Direct.jsx` — Nhắn tin riêng.
- `pages/Assistant.jsx` — Trợ lý chat.
- `pages/System.jsx` — Hệ thống: Kết nối, Source code, Nguồn phân tích, Điều phối AI, Quota, Tự động hóa, Bảo mật & lưu trữ.
- `host.jsx` — kết nối tới host, `useHost()` cung cấp `call`, `run`, `snapshot`, `jobs`.
- `lib/api.js` — hàm `api(endpoint, token, path, {body})`.
- `lib/route.js` — định tuyến bằng hash: `#/overall`, `#/inbox`, `#/direct`, `#/assistant`, `#/system/<mục>`. Link `#/today` cũ tự chuyển sang `#/overall`.

## 3. Yêu cầu

- macOS hoặc Linux. LaunchAgent chỉ có trên macOS.
- Node.js 20 trở lên.
- `git` (cho repo và `git pull --ff-only`).
- Ít nhất một AI CLI đã cài và đăng nhập trên **cùng tài khoản hệ điều hành** chạy host:
  - `claude` (Claude Code) — `claude auth login`
  - `codex` (Codex CLI) — `codex login`
  - CLI khác (Antigravity `agy`, Grok, Kiro) là tùy chọn; chỉ dùng làm người kiểm chứng khi đã cài và đăng nhập.
- `lark-cli` nếu dùng Lark cá nhân (xem mục 6).
- `gh` nếu muốn đọc GitHub issue.

## 4. Chạy

### Cài trên máy mới từ GitHub

```bash
git clone https://github.com/quochuynh67/quoc-agent-hub.git
cd quoc-agent-hub/web
npm ci && npm run build
cd ..
cp config.example.json config.local.json
```

Sửa `config.local.json` theo đường dẫn repo trên máy mới. Đặt `defaultWorkspace`, `repoRoot`, `repos`, tên Lark profile và nguồn tích hợp phù hợp; bỏ các mục mẫu không sử dụng. Cài Node.js 20+, `git`, ít nhất một AI CLI và đăng nhập bằng đúng tài khoản hệ điều hành chạy Agent Hub. Nếu dùng Lark cá nhân, cài `lark-cli`, tạo profile và đăng nhập/cấp quyền lại theo mục 6. Tạo lại các secret trong Keychain hoặc biến môi trường theo mục 5; GitHub không chứa token, phiên đăng nhập, lịch sử chat, contact cache hoặc dữ liệu incident của máy cũ.

Thử trước bằng `node start_local.mjs`, mở `http://127.0.0.1:8788` rồi bấm **Kết nối host trên máy này**. Trên macOS, sau khi kiểm tra hoạt động, chạy `node host_service.mjs install` để tự chạy khi đăng nhập. Muốn chuyển cả trạng thái công việc, sao lưu riêng `data/local/` bằng kênh mã hóa do bạn kiểm soát; không đưa thư mục này lên GitHub. Chỉ một host nên bật luồng tự động trả lời cho cùng một tài khoản tại một thời điểm để tránh trả lời trùng.

### 4.1. Chạy trên chính máy đang mở trình duyệt (phát triển)

```bash
cd agent-hub/web && npm install && npm run build
cd .. && node start_local.mjs
```

Mở `http://127.0.0.1:8788`. Bấm **Kết nối host trên máy này**. Trang chỉ lấy được token từ `/api/local-pair` khi truy cập từ chính loopback và đúng origin `http://127.0.0.1:8788`. Mỗi lần khởi động lại launcher sinh token mới; nếu thấy `Unauthorized`, bấm kết nối lại.

Launcher làm các việc sau:

1. Đọc `config.local.json` (nếu có). Thiếu file thì dùng giá trị mặc định.
2. Ghi `config.json` tạm (quyền `0600`) trong thư mục temp, với `dataDir` là `data/local`.
3. Sinh `AGENT_HUB_TOKEN` ngẫu nhiên 32 byte (hex).
4. Chạy `server.mjs` với `AGENT_HUB_CONFIG` và `AGENT_HUB_TOKEN`.
5. Phục vụ `web/dist` trên `127.0.0.1:8788`.

Khi khởi động lại backend, mọi job đang `running` hoặc `queued` được đánh dấu `interrupted`. Trước khi restart, kiểm tra không có job nào đang chạy (xem mục 13).

Dừng: `kill $(lsof -nP -iTCP:8788 -sTCP:LISTEN -t) $(lsof -nP -iTCP:8787 -sTCP:LISTEN -t)`. Chỉ dừng tiến trình do chính mình khởi động.

### 4.2. Chạy backend trên máy host khác (HTTPS)

1. Tạo `config.json` từ `config.example.json` với đường dẫn tuyệt đối.
2. Đặt `AGENT_HUB_TOKEN` (ít nhất 24 ký tự, ví dụ `openssl rand -hex 32`) trong môi trường service.
3. Chạy `node server.mjs`. Backend mặc định bind `127.0.0.1`.
4. Đặt reverse proxy HTTPS hoặc dùng VPN riêng. Thêm origin của giao diện vào `allowedOrigins`.
5. Trong giao diện, chọn **Máy host ở nơi khác**, nhập URL HTTPS và token. Token chỉ giữ trong `sessionStorage` của tab.

Không dùng Cloudflare Quick Tunnel cho dữ liệu công việc: URL công khai và thay đổi mỗi lần khởi động.

### 4.3. Chạy tự động trên macOS

```bash
cd agent-hub/web && npm run build
cd .. && node host_service.mjs install
node host_service.mjs status
node host_service.mjs uninstall
```

LaunchAgent chạy `start_local.mjs` khi tài khoản macOS đăng nhập và tự khởi động lại nếu tiến trình dừng. Log nằm ở `data/local/service-logs/`. Máy phải bật, có mạng và không đăng xuất. Sau khi service khởi động lại, mở giao diện và bấm kết nối lại vì token đổi mỗi phiên.

## 5. Cấu hình

Có hai file cấu hình:

- `config.local.json` — dùng cho launcher trên máy này. Đây là nơi thường chỉnh.
- `config.json` (hoặc đường dẫn trong `AGENT_HUB_CONFIG`) — dùng khi chạy `server.mjs` trực tiếp. Mẫu nằm ở `config.example.json`.

Các khóa chính:

| Khóa | Ý nghĩa | Mặc định |
| --- | --- | --- |
| `pollMinutes` | Chu kỳ quét, 1–60 phút | `5` |
| `autoAnalyze` | Tự phân tích tin mới có tag hoặc dấu hiệu bug | `true` |
| `autoReply` | Tự trả lời sau khi phân tích và kiểm chứng | `true` |
| `botDirectChat` | Cho bot trả lời chat riêng | `true` |
| `autoImplement` | Cho phép agent sửa/implement trong worktree khi đủ bằng chứng | `true` |
| `autoSolveBugs` | Tự nhận GitHub issue bug (tối đa một phiên) | `false` |
| `defaultAgent` | `auto`, `claude` hoặc `codex` | `auto` |
| `modelPolicy` | Cấu hình điều phối AI ban đầu (xem mục 8) | — |
| `defaultWorkspace` | Repo mặc định cho phân tích | — |
| `repos` | Danh sách repo local được phép đọc: `{name, path, github?}` | `[]` |
| `gitlabRepos` | Remote GitLab khi không có bản local: `{name, remote}` | `[]` |
| `gitlabIssues` | `{host, tokenEnv}` hoặc `{host, tokenCommand}` | — |
| `analysisSources` | Nguồn phân tích: `{id, name, kind, command, args, enabled}` | `[]` |
| `quotaProbes` | Script trả JSON quota (xem mục 7.9) | `[]` |
| `agentClis` | CLI tự khai báo: `{id, name, command, versionArgs, reviewArgs, installHint, installUrl}` | `[]` |
| `larkPersonal` | `{profile, lookbackDays, eventsEnabled, searchIntervalMinutes, botOpenId, botDirectFallbackMinutes}` | — |
| `lark` | Bot Lark: `{appIdEnv, appSecretEnv, targets}` | — |
| `slack` | Slack: `{tokenEnv, appTokenEnv, socketMode, selfUserId, targets}` | — |
| `allowedOrigins` | Origin được phép gọi API | — |
| `dataDir` | Thư mục dữ liệu | `./data` |

Lưu ý:

- `lookbackDays` bị giới hạn trong 1–30 ngày, mặc định 7.
- `bugKeywords` không còn dùng để quét. Hệ thống chỉ lấy tin có tag bạn hoặc Assistant (xem §7 Các tác vụ).
- `targets` của Slack và Lark là **danh sách cho phép**. Dịch vụ không tự quét mọi kênh hay DM.
- `config.local.json` cũng có thể khai báo `meegleProjects` và `larkDocument.url` (nguồn Meegle và Lark Wiki).
- Tuyệt đối không ghi secret vào file cấu hình. Dùng biến môi trường, Keychain hoặc `tokenCommand`.

### Biến môi trường

| Biến | Dùng cho |
| --- | --- |
| `AGENT_HUB_CONFIG` | Đường dẫn `config.json` cho `server.mjs`. |
| `AGENT_HUB_TOKEN` | Bearer token của API. Bắt buộc, ≥ 24 ký tự. |
| `AGENT_HUB_SLACK_TOKEN` | Bot token Slack (`tokenEnv`). |
| `AGENT_HUB_SLACK_APP_TOKEN` | App-level token Slack cho Socket Mode (`connections:write`). |
| `AGENT_HUB_LARK_APP_ID`, `AGENT_HUB_LARK_APP_SECRET` | Bot Lark (`lark.appIdEnv`, `lark.appSecretEnv`). |
| `AGENT_HUB_GITLAB_TOKEN` | Token API GitLab chỉ đọc (`gitlabIssues.tokenEnv`). |
| `AGENT_HUB_BIFROST_VK`, `AGENT_HUB_BIFROST_URL`, `AGENT_HUB_GRAFANA_UID`, `AGENT_HUB_GRAFANA_SELECTOR` | Nguồn Grafana Loki qua Bifrost MCP. |
| `AGENT_HUB_CF_ACCESS_CLIENT_ID`, `AGENT_HUB_CF_ACCESS_CLIENT_SECRET` | Service token Cloudflare Access nếu Grafana nằm sau Access. |

LaunchAgent không nhận biến môi trường từ Terminal. Với macOS, đọc secret từ Keychain bằng `tokenCommand`, ví dụ:

```json
"gitlabIssues": {
  "host": "git.example.com",
  "tokenCommand": ["security", "find-generic-password", "-s", "agent-hub-gitlab", "-w"]
}
```

`tokenCommand` chạy trực tiếp, không qua shell.

## 6. Kết nối tích hợp

### 6.1. Lark cá nhân (`lark_personal`)

Đây là đường chính để đọc tin `@me` và gửi tin dưới danh nghĩa bạn. Cài Lark CLI chính thức, rồi tạo profile cho đúng tổ chức cần theo dõi:

```bash
lark-cli config init --new --name <ten-profile> --brand lark
lark-cli --profile <ten-profile> auth login --scope "search:message im:message.reactions:read im:message.group_msg:get_as_user im:message.p2p_msg:get_as_user im:message:readonly im:chat:read im:message.send_as_user im:message"
lark-cli --profile <ten-profile> auth status --json
```

Đặt `larkPersonal.profile` thành `<ten-profile>` rồi khởi động lại. Khi cấp lại quyền, truyền lại toàn bộ danh sách scope; token mới có thể thay token cũ.

Các quyền bổ sung (tùy chọn):

- `contact:user:search` để tìm người theo tên. Nếu thiếu, hệ thống chỉ tìm được trong các chat riêng đã có.
- `search:docs:read` để tìm tài liệu theo tiêu đề (trợ lý chat).
- `docx:document:readonly` và `wiki:node:retrieve` để đọc Lark Wiki.

Sự kiện realtime: khi `larkPersonal.eventsEnabled` là `true`, host chạy `lark-cli event consume im.message.receive_v1 --as bot`. Ứng dụng phải bật **Events & Callbacks → Receive Message (`im.message.receive_v1`)**, cấp quyền đọc DM cho bot và phát hành phiên bản. Bot chỉ nhận tin trong nhóm nơi bot có mặt, nên quét định kỳ vẫn cần thiết.

### 6.2. Bot Lark (`lark`)

Bot dùng `tenant_access_token` từ App ID/Secret và gọi `open-apis/im/v1/...`. Chỉ đọc các chat trong `lark.targets`. Khi bật trả lời bằng bot, lệnh là `im +messages-reply --as bot`. Bot không thể nhắn thay người dùng trong một chat riêng đã có. Nếu bot chưa sẵn sàng, job báo lỗi và **không** tự chuyển sang tài khoản cá nhân.

### 6.3. Slack

Bật `slack.socketMode`, đặt bot token vào `AGENT_HUB_SLACK_TOKEN` và app-level token vào `AGENT_HUB_SLACK_APP_TOKEN`. Đăng ký `app_mention` và `message.channels` / `message.groups` / `message.im` tùy nhu cầu, rồi thêm bot vào channel. Để nhận tin tag **tài khoản cá nhân**, cấu hình `slack.selfUserId` và quyền đọc lịch sử channel. Với channel đã cấu hình, polling vẫn đọc thread gần đây để bắt tag khi socket mất kết nối.

### 6.4. GitLab

- **Repo:** thêm remote vào `gitlabRepos` hoặc trong giao diện (**Source code**). Agent dùng repo local nếu remote trùng. Nếu không có bản local, mỗi job clone tạm bằng SSH key hoặc credential helper của host, và xóa sau job. Kiểm tra trước: `git ls-remote <clone-url>`.
- **Issue:** đặt `gitlabIssues.host` và token chỉ đọc. Hệ thống lấy issue mở có nhãn `bug`, `defect`, `fix` hoặc `lỗi` qua `/api/v4/projects/:path/issues`. "Giao agent" tạo worktree riêng từ repo local đã chọn.

### 6.5. GitHub

`gh auth login -h github.com` trên cùng tài khoản hệ điều hành. Chỉ cần để đọc issue. Repo local vẫn phân tích được khi chưa đăng nhập.

### 6.6. Grafana Loki

Nguồn `grafana_loki` tắt mặc định. Cần:

Loki được truy vấn qua Bifrost MCP gateway (tool `Grafana-query_loki_logs`), không dùng Grafana service account token.

1. Host truy cập được `https://bifrost.stacktech.org/mcp`.
2. Khóa Bifrost (`x-bf-vk`) lưu trong Keychain (service `agent-hub-bifrost`, macOS) hoặc biến môi trường `AGENT_HUB_BIFROST_VK`. Không ghi khóa vào file cấu hình.
3. `AGENT_HUB_GRAFANA_SELECTOR` là stream selector LogQL hoạt động trong Explore, ví dụ `{service_name="welly-talk"}`.
4. Trên macOS, lưu khóa một lần: `security add-generic-password -s agent-hub-bifrost -a agent-hub -w`.
   Lệnh sẽ hỏi khóa, bạn tự dán vào.

Adapter chỉ tra tối đa 40 dòng (100 với trace ID) theo TraceId, `cid`, conversation ID (chat record ID) hoặc request ID. Phần lớn báo bug chỉ có cid hoặc conversation ID, nên đây là trường hợp chính. Số ngắn (ví dụ cid 752) được khớp đúng từ để tránh khớp nhầm 7520. Thử cửa sổ 1 giờ trước; chỉ nới ra 6 giờ khi 1 giờ không có dòng nào, và tổng thời gian không quá 45 giây. Nó không chạy LogQL tùy ý từ nội dung tin nhắn.

Thứ tự khóa tra log: TraceId trước (khớp giữa các service), sau đó conversation ID / chat record ID, `cid`, rồi request ID. Dòng log JSON được đọc thành `Level`, `CallerPath`, `CallerFunc`, `TraceId`, `Content`. Kết quả được sắp theo thời gian, gom theo service và liệt kê chuỗi service.

**Truy vết log sang code (`log_code.mjs`).** Từ `CallerFunc` như `[cs-agent-svc/internal/cmd.f]` và `CallerPath` như `grpc.go:142:`, hệ thống tìm file trong repo đã cấu hình có đúng tên package, rồi lấy đoạn code ±12 dòng quanh dòng đó. Chỉ tìm trong các repo trong Source code; không đọc ngoài các thư mục này. Index file được cache 10 phút. Nếu repo chưa được thêm, kết quả ghi rõ "không tìm thấy file trong repo đã cấu hình". Agent phải dẫn `repo/file:dòng` khi trả lời.

Khi báo cáo không có ID nào, adapter không tra log và trả về `skipped` kèm lý do; log chỉ là một nguồn, phân tích vẫn dùng code, Meegle và tài liệu. Thời gian truy vấn trace thường 4–20 giây, nên timeout của nguồn Loki là 50 giây.

### 6.7. Nguồn phân tích khác (`analysisSources`)

Thêm CLI hoặc script đã cài trên host (Sentry, Grafana, hệ thống issue, tài liệu nội bộ). Lệnh có tham số dạng mảng, ví dụ `["search", "{query}"]`. Biến `{query}`, `{messageId}`, `{chatId}`, `{issue}` được thay theo ngữ cảnh. Nút **Kiểm tra** chạy thử. Lệnh chạy trực tiếp, không qua shell.

Argo CD dùng `argo_cd.mjs` để đọc `GET /api/v1/applications` qua HTTPS, chỉ xuất tên app, namespace, repo, sync/health, revision và image tóm tắt. Nguồn `argocd` được tạo ở trạng thái **tắt** cho tới khi host có token chỉ đọc trong biến `AGENT_HUB_ARGOCD_TOKEN` hoặc Keychain service `agent-hub-argocd`; sau đó bật nguồn và bấm **Kiểm tra**. Đăng nhập Entra ID trong trình duyệt không cấp phiên cho LaunchAgent chạy nền. Revision Argo không tự chứng minh image đang chạy trong pod.

## 7. Tính năng

### 7.1. Các tác vụ (Inbox)

- Quét định kỳ các nguồn đã cấu hình. Lượt quét đầu tiên của mỗi nguồn chỉ ghi mốc tin đã thấy, không tự xử lý tin cũ.
- **Follow-up trong thread.** Sau khi một thread được tag, tin tiếp theo của chủ tài khoản trong cùng thread (trong 2 giờ) được trả lời theo ngữ cảnh nếu nhắc tới bạn/Assistant hoặc là lựa chọn số đang chờ. Trạng thái nằm trong bộ nhớ, khởi động lại host sẽ xóa.
- **Chỉ tin được tag mới vào hàng việc.** Việc cần xử lý gồm tin tag người dùng hiện tại (`selfId`) hoặc AI Assistant (`botOpenId`). Tag `@all`, DM thường không tag, và tin chỉ chứa từ khóa đều bị bỏ qua, không quét và không phân tích. Chat với Assistant chỉ là chat `botDirectChatId` đã cấu hình. Logic nằm ở `work_queue.mjs`.
- Connector tìm riêng tin tag bạn (`--is-at-me`) và tin tag Assistant (`--at-chatter-ids`), gộp theo message ID và kiểm tra lại danh sách mention để loại `@all`. Lark trả tag Assistant dưới dạng App ID `cli_…` dù cấu hình sự kiện dùng Bot Open ID `ou_…`; connector đối chiếu cả App ID lấy từ `auth status`. Từ lượt sau, tin tag bạn hoặc Assistant được tạo job phân tích nếu bật `autoAnalyze`. Tin không tag, dù có chữ "bug", không bị quét hay phân tích tự động.
- Tin do chính bạn gửi không được coi là việc giao; chúng xuất hiện trong mục **Kiểm tra Lark**.
- Tin do app gửi chỉ vào inbox khi thực sự tag bạn hoặc Assistant. Khi nâng cấp phạm vi tìm kiếm, **mọi tin Lark đã có** được hiển thị nhưng đánh dấu đã thấy ở lượt đầu, không tự phân tích hay trả lời hàng loạt; tin mới sau đó xử lý bình thường.
- Khi nguồn lỗi, nguồn đó không được tính là đã quét, và không lấy kết quả rỗng làm bằng chứng là không có việc.
- Tin được tag mới được ghi vào `incidents.json` trước khi đánh dấu đã thấy. Event trùng cập nhật cùng một incident. Job phân tích cập nhật trạng thái `investigating`, `review_ready`, `watching`, `replied` hoặc `needs_attention`. Sau restart, job đang chạy dở được đánh dấu `interrupted`, incident hiện trong **Cần chú ý** để kiểm tra thread và chạy lại; host chưa tự phát lại job nhằm tránh gửi trùng khi trạng thái gửi chưa chắc chắn.
- Connector Lark xếp tuần tự các lệnh dùng user token trong cùng host. Nếu lệnh **chỉ đọc** gặp `token already refreshed by another process`, host thử lại tối đa hai lần sau độ trễ ngắn; lệnh gửi/sửa và lỗi quyền không được tự thử lại. Nếu vẫn lỗi, nguồn @me tiếp tục báo lỗi và không đánh dấu đã quét.
- Lark trả `99991403`: connector ngừng tìm kiếm thêm trong 30 phút. Đây là mã lỗi API, không phải số lượt đã dùng.
- **Quét ngay** chạy một lượt ngay. **Tạm dừng quét** dừng lịch quét định kỳ; trạng thái được lưu qua lần khởi động. Realtime và job đang chạy không bị ảnh hưởng.

- **Đánh dấu đã đọc / đã xử lý.** Mỗi tin có nút **Đánh dấu đã đọc**. Bug và việc khác có nút **Đã xử lý / không liên quan**. Mục đã đánh dấu chuyển sang bộ lọc **Đã xử lý** và không hiện trong danh sách chính. Trạng thái lưu tại `data/local/marks.json` (khóa theo nguồn + id, bug theo repo + số issue, việc theo nguồn + tiêu đề); xóa file để reset. Đưa lại bằng **Đưa lại** hoặc **Bỏ đánh dấu đã đọc**. Đây chỉ là trạng thái hiển thị, không gửi gì tới Lark hay GitLab.

- **Chat nhanh.** Tin tag Assistant hoặc DM ngắn, không có dấu hiệu cần tra cứu (chào, xin quote, cảm ơn…), được trả lời trực tiếp bằng một lượt model: không mở repo, không lấy log/Meegle/tài liệu, không qua reviewer. Có chữ liên quan tới bug, code, log, tài liệu, tin nhắn, link hoặc đã có ngữ cảnh thread thì đi đường phân tích đầy đủ.
- Câu hỏi về GitLab, pipeline, Argo CD, Kubernetes, pod, namespace và môi trường triển khai luôn đi đường điều tra. Câu hỏi tiếp nối về tiến độ hoặc nguyên nhân trong thread kỹ thuật được chuyển cho Fullstack Developer dù lượt mới không nhắc lại chữ “bug”.

### 7.2. Phân tích và trả lời trong thread

Quy trình của một tin:

1. Đọc thread mới nhất (`im +threads-messages-list`). Nếu không đọc được, dừng; không dùng dữ liệu cũ.
2. Thu thập bằng chứng từ repo đã chọn, nguồn phân tích, tài liệu và ảnh của chính tin (tối đa 3 ảnh, tải vào thư mục tạm và xóa sau khi phân tích).
3. Agent phân loại: bug, câu hỏi, yêu cầu tính năng, hoặc không cần làm gì.
4. Soạn bản nháp. Bản nháp qua vòng kiểm chứng (mục 8).
5. Trước khi gửi, đọc lại thread. Nếu bạn hoặc đồng nghiệp đã trả lời, chỉ gửi khi có điểm mới quan trọng và đã kiểm chứng; nếu chưa chắc, chuyển sang **Đang theo dõi thread**.
6. Gửi trong thread (`im +messages-reply --reply-in-thread --idempotency-key <khóa>`), tag người báo bằng `open_id`, và CC tối đa 3 người đã được nhắc trong tin gốc.

Tin thử của chính bạn không được tự trả lời. Gửi thủ công qua giao diện luôn có hộp xác nhận.

### 7.2b. Hai agent của trợ lý

Trợ lý chia việc cho hai agent:

- **Lark Culi**: mọi việc với Lark (đọc tin, tìm tin, tìm nhóm, tóm tắt nhóm, trả lời câu hỏi về chat riêng với một người, tra contact). CLI và model được chọn riêng cho Lark Culi trong **Điều phối AI → Đội AI** (mặc định Claude Haiku). **Không qua kiểm chứng**: kết quả gửi thẳng.
- **Fullstack Developer**: code, phân tích tính năng, bug, sửa code. Dùng model đang cài đặt (model viết code chính). **Tự review**: kết quả được kiểm chứng bởi chính model đã làm ra nó, không gọi reviewer khác.
- Tin tag bot hoặc chủ tài khoản không khớp lệnh Lark cụ thể sẽ được phân vai: hội thoại/câu hỏi không có dấu hiệu kỹ thuật đi tới Lark Culi; bug, code, API, Git, deploy và yêu cầu tính năng đi tới Fullstack Developer. Lark Culi chỉ dùng ngữ cảnh thread khi trả lời tự do, không tự nhận đã đọc tài liệu hay chat khác.
- Web chat tự chọn agent cũng dựa vào các lượt trước trong cùng cuộc chat. Câu hỏi tổng hợp/ưu tiên công việc tự đọc tin tag bạn hoặc Assistant trong 7 ngày từ các chat tài khoản hiện tại truy cập được, đọc thêm ngữ cảnh gần đây của tối đa bốn chat liên quan, cùng việc hoàn thành/đang mở của chính bạn trên Meegle. Developer còn nhận bằng chứng từ các nguồn phân tích đang bật (Meegle, tài liệu Lark, Grafana Loki) và trạng thái lỗi từng nguồn. Những chat riêng giữa người khác mà tài khoản hiện tại không tham gia không thể đọc. Chưa có Argo CD API/CLI được xác thực trên host thì agent phải nói rõ chưa xác minh bản đang chạy, không suy từ commit hay repo.
- Job phân tích ghi các repo GitLab tải không được vào `repoUnavailable` và nêu rõ chúng trong ngữ cảnh của Developer. Quyền xem project trên web không đồng nghĩa với quyền clone bằng tiến trình host; thiếu mã backend phải được nói rõ, không suy từ frontend.

Tin gửi trong Lark chỉ chứa nội dung trả lời; không thêm chữ ký Agent, Model hoặc cách kiểm chứng. Tên agent, model và kết quả kiểm chứng vẫn được lưu trong job và hiển thị ở Agent Hub để kiểm tra nội bộ.

Câu hỏi kiểu “tôi và <tên> xưng hô thế nào” được Lark Culi đọc tối đa 50 tin riêng mới nhất rồi trả lời, nên không cần bước “đọc thêm”.

Việc điền form/biểu đánh giá (ví dụ leader gửi “điền đánh giá”) không đi đường phân tích bug. Lark Culi tìm file theo tên, đọc sheet ở chế độ chỉ đọc (`drive +search`, `sheets +cells-get`), soạn nội dung cho từng mục và trả bản nháp trong thread, kèm câu hỏi “điền”. Agent **chưa ghi vào sheet và chưa gửi cho leader**; chỉ ghi khi chủ tài khoản trả lời “điền”. Phần nào không đọc được được nêu rõ trong bản nháp.

### 7.3. Trợ lý chat (`Trợ lý chat`)

Trong giao diện web, bạn có thể nhắn câu hỏi tự nhiên và tiếp tục hỏi trong cùng cuộc chat. Chọn **Tự chọn agent** (điều phối theo nội dung), **Lark Culi** (tin nhắn, nhóm, danh bạ, tài liệu Lark) hoặc **Developer** (các repo đã cấu hình). Lark Culi chỉ dùng dữ liệu đọc được từ connector; nếu nguồn chưa được nối hoặc câu hỏi thiếu tên người/nhóm, agent phải nói rõ. Web chat chỉ đọc và trả lời; yêu cầu gửi tin vẫn đi qua luồng soạn nháp và xác nhận của giao diện, không tự gửi từ câu hỏi tự nhiên. Nút **Cuộc chat mới** bắt đầu một hội thoại độc lập.

Trong ô nhập, Enter gửi một lần qua form; Shift+Enter xuống dòng. Lượt gửi đang xử lý được khóa ngay để Enter lặp hoặc nhiều sự kiện submit không tạo job trùng.

Lệnh `gửi cho <người>: <nội dung>` hoặc `gửi cho <người> “<nội dung>”` trong web chat tìm người nhận trong danh bạ Lark, tạo bản nháp đúng nguyên văn và chờ bạn duyệt. Nếu nhiều contact khớp, bạn chọn đúng người. Tài khoản đang đăng nhập cũng có thể được chọn khi tên khớp (ví dụ `Quôc Hugo` → `Hugo (Quoc)`). Tên contact và tên gọi đã chọn được lưu trong `data/.../contacts.json` để dùng lại; mỗi lần soạn vẫn tìm lại trên Lark để kiểm tra quyền và danh tính hiện tại. Ngữ cảnh agent gồm các contact liên quan, các repo đã cấu hình, khả năng thực tế của hệ thống và các lượt chat gần đây. Không dùng câu trả lời model làm sự thật lưu lâu dài.

Trợ lý nhận lệnh bằng tiếng Việt tự nhiên trong thread hoặc chat riêng với bot. Mọi trả lời của bot được gửi dạng **Markdown** (link, danh sách, in đậm hiển thị đúng). Lệnh chỉ dành cho chủ tài khoản đều bị từ chối với người khác.

**Hỏi và tra cứu**
- `chat với <người> về <vấn đề>`: tìm người trong danh bạ, điều tra repo và nguồn, soạn tin theo giọng văn của chủ tài khoản.
- `phân tích và trả lời trong thread về <link Lark>`: đọc thread từ link, phân tích, soạn bản nháp.
- `tìm <tên>`, `<tên> là ai`, `cho tôi xin contact trong lark`: tra contact trong danh bạ.
- `tìm tin <từ khóa> [trong nhóm <tên>]`: tìm tin theo từ khóa, có link mở trong Lark (chỉ đọc).
- `tìm nhóm <tên>`: tìm nhóm theo tên (chỉ đọc).
- `đọc <n> tin gần nhất trong nhóm <tên>`: đọc tin mới nhất của nhóm, mặc định 20, tối đa 50 (chỉ đọc).
- `đọc <n> tin riêng của <tên>` (hoặc `đọc tin nhắn của <tên>`): đọc chat riêng với người đó bằng quyền user hiện có, mặc định 20, tối đa 50 (chỉ đọc).
- `tóm tắt nhóm này chat gì`: đọc 50 tin gần nhất của nhóm, tóm tắt, kiểm chứng rồi trả lời trong thread (không tìm tài liệu).
- `tóm tắt tài liệu <tên>`, `tài liệu nào … từ khóa`: tìm và tóm tắt tài liệu Lark.

**Việc làm và gửi tin (luôn chờ xác nhận “gửi” trước khi gửi ra ngoài)**
- `gửi tin nhắn vào nhóm <X>, vào chat thread <Y> <nội dung>`: bot tìm nhóm và thread, hiển thị nội dung, chỉ gửi sau khi bạn trả lời “gửi”; “hủy” thì không gửi. Hết hạn sau 10 phút.
- `gửi <tin> cho <người>`, `gửi tài liệu … cho <người>`: soạn, xác nhận, rồi gửi.
- `báo cáo tuần` (hoặc `tổng kết tuần này`): báo cáo việc của chính bạn từ Meegle (bug, task hoàn tất trong 7 ngày, việc đang mở theo trạng thái) và commit trên GitLab local. Mỗi việc có link mở trong Lark. Tự gửi mỗi thứ Sáu 17:00 (giờ Việt Nam), tối đa một lần mỗi ngày.
- `sửa code <repo>: <việc>`: agent sửa trong worktree riêng, kiểm chứng patch, commit local vào nhánh `agent-hub/<mã>`. Không push. `đẩy nhánh <tên>` rồi `gửi` để push.
- `kiểm tra bản lương của <tên>`: đọc ảnh gần đây người đó gửi trong chat riêng, tóm tắt, gợi ý trả lời. Chỉ gửi cho người đó sau khi bạn trả lời “gửi”.

**Quy tắc**
- Thông điệp gửi cho người khác: `sendDirect` cần người nhận đã có trong danh sách liên hệ đã xác minh.
- Idempotency key dùng `ca-<id không gạch ngang>` (35 ký tự) hoặc `tt-<id>`. Giới hạn của Lark là 50 ký tự.
- Bản nháp quá dài (giới hạn 1.200 ký tự cho tin riêng) được yêu cầu viết lại; nếu vẫn quá dài thì cắt tại dấu câu gần nhất sau 50% giới hạn.
- Nếu kiểm chứng chặn bản nháp, giao diện hiện lý do cụ thể (lấy dòng lỗi thật từ stderr, không lấy banner).
- Trả lời trong thread không cần tag lại khi thread đã có bạn hoặc trợ lý, trong vòng 2 giờ và câu hỏi liên quan đến chủ đề đang nói.
- Mỗi job tạo nền tối đa hai job cùng lúc. Nếu đang bận, lệnh báo lỗi “Agent capacity reached”.
- Trạng thái chờ xác nhận (gửi, đẩy nhánh, trả lời người nhận) chỉ sống trong bộ nhớ và hết sau 10 phút; khởi động lại host sẽ xóa.

Link Lark dạng `client/message/link/open?token=…` chỉ tới bot dưới dạng URL: phần thẻ xem trước trong Lark không nằm trong payload API, và không có API công khai để đổi token thành message ID. Cách đáng tin cậy nhất là mở **tin gốc trong nhóm**, trả lời ngay trong thread và tag `@Quoc Huynh’s AI Assistant` kèm yêu cầu; bot cần có mặt trong nhóm. Nếu muốn chuyển qua chat với bot, dùng link thread `client/thread/open?open_chat_id=…&open_thread_id=…` (bot tìm tin mở đầu trong lịch sử nhóm, không lấy reply đầu tiên) hoặc gửi link token rồi `trích: <ít nhất 12 ký tự nguyên văn>` để tìm đúng một tin khớp. Không suy đoán tin gốc từ thẻ xem trước.

### 7.4. Nhắn tin riêng (`Nhắn tin riêng`)

Nhập yêu cầu tự nhiên, ví dụ "gửi tài liệu markdown cho <tên>". Hệ thống:

1. Tìm người trong danh bạ (hoặc trong chat riêng đã có nếu thiếu quyền danh bạ), loại chính bạn khỏi kết quả.
2. Luôn yêu cầu chọn đúng người khi có nhiều kết quả.
3. Đọc tối đa 20 tin gần đây trong chat riêng để chọn giọng văn; không suy đoán tính cách người nhận.
4. Soạn lời dẫn. File Markdown (`.md`, `.markdown`, tối đa 20 KB) phải nằm trong thư mục source đã cấp quyền; symlink ra ngoài bị từ chối. Nội dung được giữ nguyên.
5. Hiện toàn bộ nội dung, bạn xác nhận, gửi **một lần** dưới dạng tin Markdown (không phải file đính kèm). Đổi file thì phải soạn lại.

### 7.5. Source code

Nhập thư mục chứa repo, bấm **Quét repo**, chọn các repo cần dùng và **Lưu repo được phép đọc**. Chỉ repo đã chọn được đưa cho agent, và agent chạy ở chế độ đọc khi phân tích. Trước mỗi lượt phân tích, host thử `git pull --ff-only` nếu nhánh có upstream và working tree sạch; nếu không, giữ nguyên và ghi lý do vào job.

### 7.6. Sửa bug và worktree

"Giao agent" trên một issue hoặc tin tạo Git worktree riêng trong thư mục tạm, chạy CLI tại đó, giữ thay đổi để bạn review. Dịch vụ **không commit, push, tạo MR/PR hay triển khai**. Chỉ sửa khi xác định được repo và thay đổi có thể kiểm chứng. Đặt `autoImplement: false` để tắt bước tự sửa.

### 7.7. Tự động hóa

Trong **Tự động hóa** (lưu tại `data/local/automation.json`):

- `autoAnalyze`, `autoReply`, `autoPull`, người trả lời (tài khoản cá nhân hoặc bot Lark).
- Khi chọn **Bot ứng dụng** làm người trả lời, agent vẫn đọc bằng profile cá nhân nhưng gửi bằng bot với cùng profile. Nếu bot lỗi, job báo lỗi và không chuyển sang tài khoản cá nhân.

### 7.8. Trạng thái bảo mật và lưu trữ

Mục **Hệ thống → Bảo mật & lưu trữ** liệt kê:

- Secret đã đặt hay chưa (không hiện giá trị). Lark App Secret được tham chiếu trong Keychain; token người dùng Lark nằm trong cơ chế lưu của `lark-cli`.
- Các file dữ liệu, kích thước, đường dẫn và ghi chú.

API tương ứng: `GET /api/storage` (chỉ trả trạng thái, không trả giá trị).

### 7.9. Quota

Khu vực **Quota & hạn mức** hiển thị quota quan sát được cho tin nhắn, CLI AI, GitLab và nguồn log. Nếu có script xuất JSON quota, khai báo trong `quotaProbes` với `id` trùng nguồn cần gắn (`claude`, `codex`, `lark_personal`, id nguồn phân tích, `gitlab:<remoteKey>`). Script in một JSON object, ví dụ:

```json
{"remaining": 42, "limit": 100, "used": 58, "unit": "requests", "resetAt": "2026-12-08T00:00:00Z"}
```

Script chạy tối đa mỗi 5 phút hoặc khi bấm **Kiểm tra lại**. Không đưa credential vào JSON hay tham số.

Quota Lark `99991403` là lỗi theo tháng của API. Hệ thống **không suy ra số lượt đã dùng** từ mã lỗi. Đối chiếu trong Lark Admin → Billing → My Quota.

## 8. Điều phối AI

Đây là phần quyết định ai viết và ai kiểm chứng. Mục tiêu: 2–3 model kiểm chứng lẫn nhau để đầu ra tốt hơn; vai trò tự cập nhật khi một CLI bị gỡ, hết quota hoặc chưa đăng nhập.

### 8.1. Vai trò

- **Người viết code** (`codingPrimary`): mặc định Claude. Nếu không sẵn sàng, chuyển sang CLI còn lại (`codingAgents`: `claude`, `codex`).
- **Lark Culi** (`larkCuliProvider`, `larkCuliModel`): mặc định Claude Haiku cho chat và tác vụ Lark không liên quan code. Chat thường chỉ gửi tối đa 6 tin gần nhất/6.000 ký tự và chạy Claude không có công cụ, với system prompt ngắn và effort thấp. Tác vụ ghim CLI ở mục Nâng cao vẫn được ưu tiên, trừ chat Lark Culi và chat nhanh dùng cấu hình agent riêng.
- **Fullstack Developer** (`fullstackModel`): mặc định Claude Opus cho điều tra bug, lập kế hoạch sửa, sửa code và xử lý vấn đề. Chat nhanh được chuyển về cấu hình Lark Culi. Model Claude chỉ áp dụng khi CLI thực tế là Claude; nếu fallback sang Codex thì Codex dùng cấu hình model riêng của CLI.
- **Tên model:** mỗi agent lưu tên model riêng cho Claude và Codex. Claude nhận alias (`haiku`, `sonnet`, `opus`, `default`) hoặc ID đầy đủ như `claude-haiku-4-5-20251001`; `haiku` hiện ánh xạ tới ID Haiku 4.5 trên host. Codex nhận ID mà Codex CLI hỗ trợ. ID nhập đầy đủ được truyền nguyên vẹn qua `--model`; `default` dùng cấu hình CLI. Giá trị phải là chuỗi đơn không có khoảng trắng, tối đa 120 ký tự; khả năng model thực tế phụ thuộc CLI đang đăng nhập.
- **Người kiểm chứng** (`reviewers`, tối đa 3 ưu tiên): các CLI kiểm chứng độc lập. Một CLI không bao giờ kiểm chứng việc của chính nó, trừ khi bật tự kiểm (mục 8.3).
- **Số người kiểm chứng** (`reviewCount`, 1–3, mặc định 2): nếu danh sách ưu tiên thiếu, hệ thống tự thêm từ các CLI sẵn sàng.
- **Số vòng sửa** (`maxRounds`, 1–3): mỗi vòng, người kiểm chứng góp ý, agent sửa, rồi kiểm lại. Dừng ngay khi tất cả đồng ý.

Hàm `resolveRoles()` trong `model_policy.mjs` tính vai trò **tại thời điểm chạy** từ tình trạng CLI (`cliReady`). Lưu cấu hình không cố định vai trò.

### 8.2. Khi một CLI không sẵn sàng

- CLI chưa cài, chưa đăng nhập, hoặc lỗi kiểm tra: không được chọn.
- CLI báo lỗi khi chạy (không đăng nhập, crash, timeout): bị loại 15 phút.
- CLI báo hết quota: bị loại 60 phút (quota reset theo giờ).
- Nếu chỉ còn một CLI, người viết vẫn làm được, nhưng không có người kiểm chứng độc lập. Khi bật kiểm chứng, bản trả lời và bản vá bị **chặn** cho đến khi có người kiểm chứng.

### 8.3. Tự kiểm (tùy chọn, không khuyến nghị)

`allowSelfReview` (mặc định `false`). Khi bật, nếu không còn CLI nào khác sẵn sàng, người viết được phép tự kiểm. Kết quả được đánh dấu `review.selfReview = true`. Khi có CLI khác sẵn sàng, hệ thống luôn dùng CLI đó.

### 8.4. Ghim model theo tác vụ không viết code

`taskModels` cho phép cố định một tác vụ vào Claude hoặc Codex; nó chỉ chọn CLI, còn `larkCuliModel`/`fullstackModel` chọn model Claude bên trong CLI. Tác vụ đã ghim **không** chuyển sang CLI khác khi hết quota; nó sẽ lỗi. Mặc định là `Tự động`. Các tác vụ hỗ trợ: `chat_task`, `thread_task`, `direct_draft`, `group_document`, `document_delivery`, `contact_profile`, `draft`, `analyze`, `chat`. Tác vụ viết code (`solve`) không ghim được.

### 8.5. Trang Điều phối AI

- **Phân vai hiện tại:** ai đang viết code, ai đang kiểm chứng, lúc này.
- **Agent thực hiện:** hai thẻ Lark Culi/Fullstack Developer chọn CLI và nhập tên model Claude/Codex. **Kiểm chứng và vòng sửa** được thu gọn riêng, gồm số CLI kiểm chứng, danh sách ưu tiên, số vòng và công tắc kiểm chứng.
- **CLI trên host:** trạng thái, phiên bản, nút **Thử chạy** (gửi một prompt nhỏ để kiểm tra headless), lệnh cài/đăng nhập.
- **Nâng cao:** ghim model theo tác vụ.

Cấu hình lưu tại `data/local/model_policy.json` và áp dụng cho job mới. Mỗi job giữ bản sao của cấu hình đã dùng.

Kiểm chứng phải trả JSON `{"verdict":"approve"|"block","reason":"..."}`. Đầu ra không hợp lệ bị coi là `block`. Người kiểm chứng chạy ở chế độ chỉ đọc (`plan`, `--sandbox read-only`); không sửa file, không gửi tin.

## 9. Dữ liệu và bảo mật

### 9.1. File dữ liệu (`data/local/`)

| File | Nội dung |
| --- | --- |
| `jobs.json` | Lịch sử job, tối đa vài trăm bản ghi gần nhất. |
| `incidents.json` | Sổ tin được tag theo nguồn + message ID: lúc nhận, trạng thái xử lý, job và lý do cần chú ý. |
| `workspace.json` | Repo đã chọn. |
| `scan.json` | Mốc tin đã thấy theo nguồn. |
| `automation.json` | Cấu hình tự động hóa. |
| `analysis_sources.json` | Nguồn phân tích. |
| `model_policy.json` | Điều phối AI. |
| `gitlab_repos.json` | Remote GitLab. |
| `quota_observations.json` | Quan sát quota và thời điểm chờ. |
| `lark_document_cache.json` | Cache tài liệu Lark (1 giờ). |
| `pending-contact-auth.json` | Lựa chọn người nhận đang chờ. |
| `assistant_requests.json` | Yêu cầu trợ lý chat. |
| `service-logs/`, `launcher.out.log` | Log. |

Không có database. Sao lưu thư mục `data/local/` nếu muốn giữ lịch sử. Ảnh QR đăng nhập (`*.png`) có thể nằm trong thư mục này: **không commit, không chia sẻ.**

Quyền file: JSON được ghi với quyền `0600`. Log và ảnh có thể là `0644`; không tin vào giả định "mọi thứ là 600".

### 9.2. Bảo mật

- Mọi route ngoài local pairing cần Bearer token. Token chỉ nằm trong `sessionStorage`.
- Local pairing chỉ chấp nhận `127.0.0.1`/`::1`, `Host: 127.0.0.1:8788`, origin đúng, `Sec-Fetch-Site: same-origin`, và không có header proxy.
- Lệnh bên ngoài chạy bằng `spawn` với tham số mảng, không qua shell.
- Ghi vào Lark/Slack chỉ với target đã cấu hình hoặc đã được chọn trong lần đọc.
- Đường dẫn Markdown và repo phải nằm trong root được phép; symlink ra ngoài bị từ chối.
- Secret không hiển thị trong giao diện, không ghi vào log. Keychain là nơi lưu chính trên macOS.
- Lark App Secret: lưu dưới dạng tham chiếu Keychain trong `~/.lark-cli/config.json`.

## 10. API

Mọi route yêu cầu `Authorization: Bearer <AGENT_HUB_TOKEN>` trừ `/api/local-pair` (chỉ launcher).

Đọc (`GET`):

- `/api/snapshot`, `/api/jobs`, `/api/thread?source=…&targetId=…&threadId=…`
- `/api/cli-status`, `/api/model-policy`, `/api/analysis-sources`, `/api/gitlab-repos`
- `/api/direct/people?query=…`, `/api/storage`, `/api/message-link`, `/api/message-images`

Ghi (`POST`):

- Quét và tự động hóa: `/api/scan`, `/api/scan/pause`, `/api/automation`, `/api/repos/pull`, `/api/repos/auto-pull`
- Điều phối: `/api/model-policy`, `/api/model-policy/probe`
- Repo và nguồn: `/api/workspace`, `/api/workspace/scan`, `/api/gitlab-repos`, `/api/analysis-sources`, `/api/analysis-sources/check`, `/api/quotas/refresh`
- Job: `/api/draft`, `/api/analyze`, `/api/solve`, `/api/jobs/:id/cancel`
- Gửi: `/api/send` (tin trong thread/chat), `/api/direct/preview`, `/api/direct/draft`, `/api/direct/send`
- Trợ lý chat: `/api/chat-assistant/ask`, `/api/chat-assistant/compose-direct`, `/api/chat-assistant/start`, `/api/chat-assistant/thread`, `/api/chat-assistant/send`, `/api/chat-assistant/thread-send`

Route ghi chỉ nhận target hoặc repo đã được cấu hình hoặc đã chọn.

## 11. Kiểm thử và build

```bash
cd agent-hub
node --test                       # toàn bộ test (93 test)
node --test --test-concurrency=1  # chạy tuần tự nếu test tích hợp bị timeout
node --test connectors/lark_personal.test.mjs   # connector Lark (30 test)

cd web
npm install
npm run build                     # ra web/dist
npm run dev                       # phát triển, Vite
```

Test tích hợp (`*.integration.test.mjs`) tạo thư mục tạm, dựng CLI giả (`claude`, `codex`, `fake-lark`) trong `PATH`, và khởi động `server.mjs` trên cổng ngẫu nhiên. Khi thêm một CLI mới vào luồng, cập nhật fixture giả để có cả `auth status`/`login status` và lệnh chạy thật, nếu không `cliReady` sẽ loại CLI đó.

Kiểm tra trước khi báo hoàn thành:

1. `node --check server.mjs` (và các file `.mjs` đã sửa).
2. `node --test --test-concurrency=1` phải pass hết.
3. `npm run build` trong `web/` phải thành công.
4. Với thay đổi giao diện, mở trang và xác nhận, không chỉ dựa vào build.

## 12. Quy ước khi nhiều agent cùng phát triển

Dự án được phát triển xen kẽ bằng Claude Code và Codex. Để hai bên không giẫm lên nhau:

- **Một tài liệu hành vi duy nhất:** `README.md` này. `CLAUDE.md` và `AGENTS.md` chỉ trỏ tới đây. Manifest và skill bàn giao chỉ mô tả cách tiếp tục pilot; thay đổi hành vi vẫn cập nhật mục liên quan ở đây.
- **Đọc trước khi sửa:** mục 1, 2 và mục liên quan đến phần sẽ sửa.
- **Không commit hoặc push** nếu người dùng không yêu cầu. Khi được yêu cầu, commit message kết thúc bằng `Co-Authored-By: <tên model> <noreply@anthropic.com>` (Claude) hoặc tương ứng với agent đang làm việc; PR kết thúc bằng dòng `🤖 Generated with [Claude Code](https://claude.com/claude-code)` khi dùng Claude Code.
- **Không đưa secret, token, `config.local.json`, `data/local/`, ảnh QR, ID cá nhân** vào commit, log hay tin nhắn.
- **Không gửi tin Lark/Slack, không xóa dữ liệu, không deploy** khi chưa có xác nhận rõ ràng của người dùng.
- **Không chạy `rm -rf`** trên thư mục workspace; người dùng tự xóa.
- **Trước khi restart launcher:** kiểm tra không có job `running`/`queued` trong `data/local/jobs.json`. Restart đánh dấu các job đó là `interrupted`.
- **Chỉ dừng tiến trình do chính mình khởi động** (theo PID đã biết).
- **Chỉnh sửa điều phối AI** qua giao diện hoặc API; không sửa tay `model_policy.json` khi server đang chạy, vì server sẽ ghi đè khi lưu lần sau.
- **Khi có thay đổi hành vi, cập nhật mục tương ứng ở đây trong cùng thay đổi.**

Gợi ý phân chia việc giữa hai agent: một agent viết code, agent còn lại review; việc review tuân theo chính cấu hình điều phối AI của dự án (mục 8).

## 13. Sự cố thường gặp

| Triệu chứng | Nguyên nhân và cách xử lý |
| --- | --- |
| `Unauthorized` trên màn hình kết nối | Launcher vừa khởi động lại và token đã đổi. Bấm **Kết nối host trên máy này** lại. |
| Gửi tin báo `--idempotency-key exceeds the maximum of 50 characters` | Khóa quá dài. Dùng dạng `ca-`/`tt-` + UUID không gạch ngang (35 ký tự). |
| Tag bot nhưng chỉ thấy reaction, không có trả lời | Kiểm chứng bị chặn (thường vì CLI hết quota hoặc không đăng nhập). Xem lý do trong chi tiết job, mục **Điều phối AI**. Bot không gửi gì khi bị chặn. |
| "Bản nháp không hợp lệ" | Bản nháp vượt giới hạn ký tự sau khi viết lại. Chỉnh tay trong giao diện hoặc yêu cầu viết ngắn hơn. |
| Lark trả `99991403` | Hết quota API theo tháng hoặc cấu hình sai tổ chức/ứng dụng. Kiểm tra trong Lark Admin → Billing → My Quota. |
| Link Lark `client/message/link/open?token=…` không mở được | Thẻ preview chỉ hiển thị trong ứng dụng, API không trả tin gốc. Tag bot trong thread của tin gốc, dùng link thread, hoặc dán `trích: …` (≥ 12 ký tự nguyên văn). |
| Bot không thấy tin mới sau khi cài đặt | Chỉ tin gửi sau khi host nhận sự kiện mới được xử lý. Gửi lại một tin mới. |
| Antigravity hoặc CLI khác báo "Not signed in" | CLI được phát hiện nhưng chưa đăng nhập. Đăng nhập trên host hoặc bỏ khỏi danh sách ưu tiên. |
| Trạng thái `interrupted` | Job đang chạy khi backend restart. Chạy lại job. |
| LaunchAgent không cài được | Kiểm tra đã chạy `npm run build` trong `agent-hub/web` và tồn tại `web/dist/index.html`. |

## 14. Đã biết và việc còn lại

- `host_service.mjs install` kiểm tra `web/dist/index.html`, đúng thư mục giao diện React hiện tại.
- `server.mjs` có hai bộ hẹn giờ quét với giới hạn khác nhau (1–60 phút và tối thiểu 5 phút). Cần thống nhất.
- Chưa có giao diện hiển thị `review.substitutions` và `review.selfReview` trong chi tiết job.
- Trợ lý chat chưa hỗ trợ dán `trích:` cho link `token=` trong giao diện; chỉ phân tích được ở lệnh chat riêng với bot.
- Chưa kiểm chứng đầu-cuối luồng tự động chuyển CLI khi hết quota với job thật.
- Với Antigravity: chưa xác nhận trả JSON kiểm chứng ổn định.
- Lịch sử job chỉ giữ một số bản ghi gần nhất; cần chính sách lưu trữ rõ ràng nếu muốn giữ lâu hơn.
- Tài liệu cũ (Flutter, Firebase Hosting, `/agentHub`, profile và ID cụ thể của một cá nhân) đã được bỏ. Nếu còn dấu vết trong mã, cần dọn dần.
