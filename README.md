# Trip · 随行手册

[打开 Trip](https://ooo1l.github.io/trip/)

GitHub Pages 从 main 根目录发布。仅部署通用示例和应用代码。私人 HTML 不可提交到仓库。

## 使用

通过「数据与离线」导入私人 HTML，或连接 Google Sheets。打开 Google Cloud 项目并启用 Sheets API，配置 OAuth 同意屏幕和测试用户，创建网页客户端，授权 JavaScript 来源填写 https://ooo1l.github.io 。只在设备上填写客户端 ID 和表格链接，无需密钥。授权范围 spreadsheets.readonly 可读取账号所有表格，应用只请求指定表格。令牌只在当前页面内存中有效。前台每分钟刷新，授权过期后重新连接。

保留 01 每日行程、02 交通攻略、03 机票与住宿、04 旅行账本、05 旅行准备 五个工作表和原列顺序。同步使用 A:I。

iPhone 用 Safari 添加到主屏幕，从主屏幕启动后再导入并加密保存。应用资源自动缓存，私人数据需手动开启加密保存。浏览器清理数据可能移除副本。部署更新请递增 sw.js 版本。
