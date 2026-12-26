# Trip · 随行手册

[打开 Trip](https://ooo1l.github.io/trip/)

GitHub Pages 从 gh-pages 根目录发布；main 保存源码与测试。仅部署通用示例和应用代码。私人 HTML 不可提交到仓库。

## 使用

通过「数据与离线」连接 Google Sheets 或导入本机私人 HTML（仅当前会话内存）。Google Cloud 启用 Sheets API，配置 OAuth 同意屏幕、测试用户、网页客户端及 JavaScript 来源 https://ooo1l.github.io 。客户端 ID 已配置；不需要 client secret。授权仅使用 spreadsheets.readonly，应用只请求指定表格；不更改表格共享权限。

每次新授权先锁定旧会话。401、403、过期、断网、超时或读取异常都清除私人显示和令牌；前台每分钟及恢复前台时重新验证。断开会清除当前会话；只有点击「撤销 Google 授权」并确认才请求 Google 撤销授权。

P0 隐私模式：PWA 仅缓存应用外壳，私人数据不持久化。由于旧版加密副本不能验证 Google 账号和撤权状态，新版禁止解锁或更新旧副本；保留旧密文供用户自行决定是否永久清除，不能通过新版恢复。请联网重新连接原表，或导入自己保存的原始私人 HTML。无需增加 OAuth scope 或分享权限。刷新、关闭或恢复页面后需要重新连接。普通连接使用 GIS prompt=""，不再强制重复同意；切换 Google 账号使用 prompt="select_account"。Google 仍可能要求账号选择、同意或登录。授权过期后点击「重新连接」；可自愿记住表格链接 14 天，只保存表格 ID 和截止时间，不保存令牌、账号或行程；断开、撤销或取消勾选会删除链接。共享设备不要勾选。

保留 01 每日行程、02 交通攻略、03 机票与住宿、04 旅行账本、05 旅行准备 五个工作表和原列顺序。当前读取范围依次 A:G、A:I、A:H、A:G、A:D。iPhone 用 Safari 添加到主屏幕。部署更新请同时递增 sw.js 缓存版本及 index.html/app.js 的版本化引用；旧版客户端需联网刷新至新版本才能使用新隐私策略。

本地隐私回归：`node privacy-test.cjs`（合成数据、模拟 OAuth/Sheets、无需真实 Google 账号）。


## 跨天自动续期（后端候选已开发，尚未部署）

GitHub Pages 仅静态托管；GIS token 模式不发放 refresh token。真正的多日会话需独立 HTTPS 后端使用 OAuth authorization-code + PKCE、offline access、服务端加密保存 refresh token、HttpOnly/Secure/SameSite 会话 cookie、账号白名单、指定表格只读代理、no-store 和撤销/过期处理；不要把客户端密钥、refresh token 或私人表格 ID 提交到公开仓库。Google OAuth 外部应用处于 Testing 状态时，Sheets scope 的 refresh token 通常 7 天到期；须实测并明确到期要求。当前未配置后端或改变 Google 权限。


后端候选源码、免费 Render 部署配置步骤、安全约束与模拟测试详见 [backend/README.md](backend/README.md)。GitHub Pages 保持现状；Render 连接、持久数据库、Google 回调与实际授权尚未配置，不需要改变原 Sheets ACL。
