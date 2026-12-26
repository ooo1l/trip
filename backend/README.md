# Trip 私密续期版（Render 部署候选）

现有 GitHub Pages 仍使用原静态版；本后端使用独立 HTTPS 同源站点，保留五分类、日期、搜索和交通引用卡片，不提供私人离线缓存或本机 HTML 导入。Google 配置项与实际旅行数据均不得提交到 Git。

## 免费测试部署（需连接 Render，不自动购买）
- Render 免费 Web Service + 免费 PostgreSQL（同地域/工作区，内部数据库 URL；禁止公开数据库访问）。免费 Web Service 空闲 15 分钟休眠，冷启动约一分钟；免费 PostgreSQL 30 天到期。到期前决定迁移或付费，不自动升级。
- Render Web Service Node，仓库分支包含本目录。Root Directory 留空，Build Command: `npm --prefix backend install --omit=dev`，Start Command: `npm --prefix backend start`，Health Check Path: `/healthz`。Node 22–24。
- 不部署 Blueprint 自动创建收费资源。先核对套餐、带宽/构建限额、工作区支出限制。真实上线前重新评估托管合规与隐私。

## 环境变量（通过 Render Secret Environment 配置，勿发聊天或提交仓库）
- `DATABASE_URL`：同地域 Render PostgreSQL Internal Database URL；生产不使用内存/临时文件。
- `TRIP_ORIGIN`：实际 Render HTTPS origin（无末尾 /，不可填 GitHub Pages）。
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`：Google Cloud 原项目的 Web OAuth 客户端；建议为此后端单独建客户端，保留旧前端客户端。
- `TRIP_OWNER_EMAIL`：原表所有者的 Google 邮箱；仅允许验证通过的该邮箱，不改变 Sheets ACL。
- `TRIP_SHEET_ID`：原表 ID，由环境机密提供，不写入前端。
- `TRIP_ENCRYPTION_KEY`：32 随机字节的 base64（安全生成后放在 Render 环境变量中，保持稳定；轮换会使现有会话失效）。

Google Cloud → Clients → Web application：Authorized redirect URIs 添加精确的 `https://<实际域名>/oauth/callback`，Audience 测试用户只使用已有原表权限的本人账号。保留 Sheets scope `spreadsheets.readonly`，后端另外需要 `openid email` 只用于确认本人身份（本人须同意，非表格访问扩权）。不调整原表共享、发布状态或测试用户名单来绕过权限。

## 安全及验收
- 授权码 + S256 PKCE + 一次性 state/浏览器 nonce；只接受限定 scope、经 Google 验证的 owner 邮箱及指定表格实际可读。数据库仅存 AES-256-GCM 加密凭据、随机会话 ID 的哈希、状态与到期时间；身份邮箱与表格 ID 仅环境变量/密文。
- Cookie 仅随机会话 ID，HttpOnly/Secure/SameSite=Lax/host-only，最长 6 天（非滑动期限）。Google Testing 外部应用含 Sheets scope 通常 7 天失效，服务端绝不保证永久授权。每次数据同步权限重查；access token 临近过期时用 refresh token，401 只重试一次，403/invalid_grant 清除会话。
- 同源 API、Origin POST 检查、CSP、no-store、固定表格/范围、无原始行程缓存/日志。退出删除会话，明确撤销另调用 Google revoke。无权账号与撤回表格权限测试不得通过放开 ACL 来完成。
- `node --test backend/server.test.mjs` 使用合成数据、mock Google、内存测试 store；不等于真实 PostgreSQL 或真实 Google 端到端测试。
- 部署后验收：真实 owner 授权，等待短期令牌过期，关闭/重开 iPhone、跨日读表，Render 休眠冷启动恢复，真实撤回后锁定；测试跨站请求、篡改 cookie、无权限身份、数据库/网络异常和不缓存私人数据。
