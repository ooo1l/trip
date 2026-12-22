# Trip · 随行手册

[打开 Trip](https://ooo1l.github.io/trip/)

GitHub Pages 从 main 根目录发布。仅部署通用示例和应用代码。私人 HTML 不可提交到仓库。

## 使用

通过「数据与离线」连接 Google Sheets 或导入本机私人 HTML（仅当前会话内存）。Google Cloud 启用 Sheets API，配置 OAuth 同意屏幕、测试用户、网页客户端及 JavaScript 来源 https://ooo1l.github.io 。客户端 ID 已配置；不需要 client secret。授权仅使用 spreadsheets.readonly，应用只请求指定表格；不更改表格共享权限。

每次新授权先锁定旧会话。401、403、过期、断网、超时或读取异常都清除私人显示和令牌；前台每分钟及恢复前台时重新验证。断开会清除当前会话；只有点击「撤销 Google 授权」并确认才请求 Google 撤销授权。

P0 隐私模式：PWA 仅缓存应用外壳，私人数据不持久化。由于旧版加密副本不能验证 Google 账号和撤权状态，新版禁止解锁或更新旧副本；保留旧密文供用户自行决定是否永久清除，不能通过新版恢复。请联网重新连接原表，或导入自己保存的原始私人 HTML。无需增加 OAuth scope 或分享权限。刷新、关闭或恢复页面后需要重新连接。

保留 01 每日行程、02 交通攻略、03 机票与住宿、04 旅行账本、05 旅行准备 五个工作表和原列顺序。当前读取范围依次 A:G、A:I、A:H、A:G、A:D。iPhone 用 Safari 添加到主屏幕。部署更新请递增 sw.js 版本；旧版客户端需联网刷新至新版本才能使用新隐私策略。

本地隐私回归：`node privacy-test.cjs`（合成数据、模拟 OAuth/Sheets、无需真实 Google 账号）。
