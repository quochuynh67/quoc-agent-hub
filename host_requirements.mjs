// Kiểm tra những gì máy host cần để chạy 24/7 và trực ca.
// Mỗi mục có `target` là mục cài đặt nơi cần sửa (connections, code, sources, ai, quota,
// automation, security). Giao diện dùng `target` để gắn chấm đỏ/vàng đúng chỗ.
// status: ready | missing | warn | optional
// Chấm đỏ = thiếu mục bắt buộc; chấm vàng = cảnh báo hoặc thiếu mục không bắt buộc; optional = không hiện chấm.
export async function hostRequirements({ run, cli = [], connections = [],
  repos = [], gitlabIssuesConfigured = false, analysisSources = [],
  failedSources = [], reviewers = [], reviewEnabled = false,
  automation = {}, scanPaused = false, larkRealtimeConnected = false,
  serviceInstalled = null,
  nodeVersion = process.version, platform = process.platform }) {
  async function executable(id, name, target, command, args, hint, url, required = false) {
    try {
      const output = await run(command, args, { timeout: 5_000, maxOutput: 300 });
      return { id, name, target, status: 'ready', required,
        detail: String(output).split('\n')[0].slice(0, 120), hint, url };
    } catch (error) {
      return { id, name, target, status: 'missing', required,
        detail: String(error.message || error).slice(0, 140), hint, url };
    }
  }
  const [git, larkCli, githubCli] = await Promise.all([
    executable('git', 'Git', 'connections', 'git', ['--version'], 'Cài Git trên máy host',
      'https://git-scm.com/downloads', true),
    executable('lark_cli', 'Lark CLI', 'connections', 'lark-cli', ['--version'],
      'Cài Lark CLI và đăng nhập profile đúng tổ chức', 'https://github.com/larksuite/cli'),
    executable('github_cli', 'GitHub CLI', 'code', 'gh', ['--version'],
      'Chỉ cần khi đọc GitHub issue', 'https://cli.github.com/'),
  ]);
  const aiReady = cli.some(item => ['claude', 'codex'].includes(item.id) && item.status === 'ready');
  const healthy = connections.filter(item => item.connected === true &&
    !failedSources.includes(item.id));
  const workReady = healthy.length > 0;
  const reviewReady = reviewers.length > 0;
  const autoOn = automation.autoAnalyze === true && automation.autoReply === true;
  const serviceRow = platform === 'darwin'
    ? { id: 'service', name: 'Chạy nền (LaunchAgent)', target: 'connections', required: true,
      status: serviceInstalled ? 'ready' : 'missing',
      detail: serviceInstalled ? 'Tự khởi động khi đăng nhập macOS' : 'Chưa cài — host dừng khi đóng terminal',
      hint: 'Chạy: node host_service.mjs install', url: null }
    : platform === 'win32'
      ? { id: 'service', name: 'Chạy nền khi khởi động Windows', target: 'connections', required: false,
        status: 'warn', detail: 'Không tự kiểm tra được trên Windows',
        hint: 'Đặt shortcut windows\\start.bat vào thư mục Startup', url: null }
      : { id: 'service', name: 'Chạy nền', target: 'connections', required: false,
        status: 'optional', detail: 'Chưa có hướng dẫn cho hệ điều hành này', hint: '', url: null };
  const rows = [
    { id: 'node', name: 'Node.js', target: 'connections', status: 'ready', required: true,
      detail: `${nodeVersion} · ${platform}`, hint: 'Node.js 20 trở lên',
      url: 'https://nodejs.org/en/download' },
    git,
    { id: 'ai', name: 'AI CLI', target: 'ai', status: aiReady ? 'ready' : 'missing', required: true,
      detail: aiReady ? cli.filter(item => ['claude', 'codex'].includes(item.id) && item.status === 'ready')
        .map(item => item.name).join(', ') : 'Cần Claude Code hoặc Codex CLI đã đăng nhập',
      hint: 'Cài và đăng nhập CLI AI ở mục Điều phối AI', url: null },
    { id: 'reviewers', name: 'Người kiểm chứng', target: 'ai',
      status: reviewReady ? 'ready' : reviewEnabled ? 'missing' : 'optional', required: reviewEnabled,
      detail: reviewReady ? reviewers.join(', ') : reviewEnabled
        ? 'Không có CLI kiểm chứng nào sẵn sàng; bản trả lời sẽ bị chặn'
        : 'Kiểm chứng đang tắt',
      hint: 'Đăng nhập thêm CLI hoặc chờ quota reset, rồi bấm Làm mới ở CLI trên host', url: null },
    { id: 'work', name: 'Nguồn tin công việc', target: 'connections', status: workReady ? 'ready' : 'missing',
      required: true, detail: workReady ? healthy
        .map(item => item.name).join(', ') : 'Cần kết nối Lark hoặc Slack',
      hint: 'Cấu hình connector và quyền đọc tin trên host', url: null },
    { id: 'lark_realtime', name: 'Lark realtime', target: 'connections',
      status: larkRealtimeConnected ? 'ready' : 'warn', required: false,
      detail: larkRealtimeConnected ? 'Đang nghe tin mới' : 'Chưa nghe realtime; chỉ quét định kỳ',
      hint: 'Kiểm tra eventsEnabled và quyền im.message.receive_v1 của app', url: null },
    serviceRow,
    { id: 'repos', name: 'Source code', target: 'code', status: repos.length ? 'ready' : 'missing',
      required: true, detail: `${repos.length} repo đã chọn`,
      hint: 'Chọn thư mục repo trong phần Source code', url: null },
    { id: 'scan', name: 'Quét định kỳ', target: 'automation', status: scanPaused ? 'warn' : 'ready',
      required: false, detail: scanPaused ? 'Đang tạm dừng — tin mới không được phát hiện' : 'Đang chạy',
      hint: 'Bấm Tiếp tục quét ở Tổng quan', url: null },
    { id: 'automation', name: 'Tự phân tích & tự trả lời', target: 'automation',
      status: autoOn ? 'ready' : 'warn', required: false,
      detail: autoOn ? 'Bật' : `Tự phân tích ${automation.autoAnalyze ? 'bật' : 'tắt'} · Tự trả lời ${automation.autoReply ? 'bật' : 'tắt'}`,
      hint: 'Bật ở mục Tự động hóa nếu muốn xử lý khi không ngồi máy', url: null },
    { id: 'logs', name: 'Logs / tài liệu', target: 'sources',
      status: analysisSources.some(item => item.enabled) ? 'ready' : 'optional',
      required: false, detail: `${analysisSources.filter(item => item.enabled).length} nguồn đang bật`,
      hint: 'Thêm CLI Grafana, Sentry hoặc tài liệu khi cần', url: null },
    larkCli, githubCli,
    { id: 'gitlab_issues', name: 'GitLab issue', target: 'code',
      status: gitlabIssuesConfigured ? 'ready' : 'optional', required: false,
      detail: gitlabIssuesConfigured ? 'Đã có API token và host' : 'Chưa cấu hình API token',
      hint: 'Đặt gitlabIssues.host và tokenCommand/biến môi trường trên host',
      url: 'https://docs.gitlab.com/api/issues/' },
  ];
  return rows;
}
