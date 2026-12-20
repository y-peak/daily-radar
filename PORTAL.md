# 个人情报台 · 手机界面

Android 1.8 WebView 与浏览器共用网页。前端见 radar/templates/base.html、radar/static/peak.js 和 peak.css。首次加载需访问已认证站点。收藏、笔记和关注列表保存在当前设备的网页存储中，清空应用数据前请备份。勿分享包含访问凭据的 APK。

## 数据

- /api/desk 提供最近一次新闻导读与 GitHub 日榜分析，沿用现有采集及模型预算。
- /api/rankings 从 data/rankings.json 加载外接盘同步的公开榜单快照，独立于每日网页重建。只接收元数据。第一次加载失败后可回退到此设备已有的缓存。
- /api/funds/六位代码 查询东方财富历史公布净值，半小时缓存。图表为单位净值，非累计收益或实时价格。基金名称由用户填写。
- 旧版自选、市场、设置与新闻均保留。阅读器兼容原有 radar.reading.v1 记录，语音可用性取决于浏览器与系统语音引擎。

## 更新

在测试副本运行 python -m radar build，验证首页、阅读正文、收藏与鉴权后再切换线上目录。修改 portal.py 后要重启服务。不要直接用旧 pull 脚本覆盖尚未合并至上游的版本。每次更新前保留代码及静态站的备份。不要将 .env、数据、签名文件或 APK 上传至公共仓库。

## 成长与每周选书

- 网页和 Android 共用「成长、发现、书房、实践、我的」。首页与书房的刷新只重新载入页面。新闻、GitHub 和 Skills 在发现，自选基金和更新入口在我的。Android 开关沿用原生设置，网页发布不会递增 APK 版本码。
- 书房的站内正文仍由 reader 维护。候选目录在 `radar/static/reading-list.js`，站外条目只提供导读与微信读书搜索，不保证平台收录。不要把目录数量当作本机全文数量。新增时保持书名唯一，改名同步迁移本机记录。
- `radar/static/growth.js` 按北京时间周日 20:00 换周。先选方向，再从候选中选一本，也可跳过或换书。改选只替换本周选择，书单状态单独管理。每月目标 3 本，按当前标为读完的日期统计。每周轮换使用本地书目与练习，未接入在线荐书服务。
- `peak.growth.v1` 单独保存本机选书、状态、想法和实践记录。阅读器仍使用原来的阅读进度、书签和笔记键。清数据、换设备或不同浏览器之间不自动同步。
- 本机定时任务模板在 `deploy/com.ypeak.radar-reading.plist`，安装于 ~/Library/LaunchAgents，跟随 Mac 本地时间，依赖登录和通知权限。只发选书提示，兴趣在 App 里选择。用 `launchctl print gui/$(id -u)/com.ypeak.radar-reading` 检查，停用时用 `launchctl bootout gui/$(id -u)/com.ypeak.radar-reading` 并移出 LaunchAgents。
- 在测试副本运行 `python -m radar run reader` 与 `python -m radar build`，用本地 HTTP 服务提供 public，再用安装了 Playwright 和 Chrome 的环境执行 `node tools/growth_probe.cjs http://127.0.0.1:18191`。探针仅使用隔离浏览器数据，模拟网络故障与安卓桥。

## 发现页的工具说明

`../github-weekly/publish_mac.py` 从 Mac 通过 SSH 标准输入将榜单和公开说明元数据交给 `python -m radar.discovery`，由服务器载入原有模型环境。Mac 负责匹配本地公开提交里的 README、SKILL.md 和清单文件名。服务器直接用 Flash 非思考模式生成一句话用途、示例、条件和分类，不部署新接口。原 GitHub 日榜深读、新闻及简报沿用原有模型配置。

- `/api/rankings` 保留 time 和 boards，另有 mcps、按条目完整 URL 索引的 insights 和 analysis。排名、分析时间、来源版本分别记录。对照具体提交校对的文案仅在版本相符时覆盖。技能独立网站条目需核对作者与权限。精选依据周榜的用途分类及 MCP 条目去重选取，不读取个人笔记。
- 来源文字仅供本次分析，模型缓存 `data/.discovery-cache.json` 只留结果。模型、提示、源 URL、公开说明等决定缓存键。变更星数不触发重算。缺资料时允许缺项，失败时优先保留上次说明并标记。MCP 精选的旧记录最多保留 7 天。发布靠同目录原子替换 rankings.json。
- `data/.discovery-costs.json` 记录按北京时间归月的请求及输入输出。仅发现页批处理按 30 元/月估算上限控制，当前按每百万输入 2 元、输出 8 元计，超时预留金额不释放。实际以服务商账单为准，价格变化需更新费率。预览模式也会计费和写缓存，RADAR_DISCOVERY_LIMIT=0 可只用已有缓存。
- 工具加入实践使用本机 `peak.trials.v1`，移出不影响收藏。仓库已归档表示 Mac 已核对来源与提交。MCP 会归档登记的 GitHub 仓库，可能仅包含指南。App 不连接或授权 MCP。
- Mac 还会从公开提交中提取有限的入口、模块文件名和工具标识，供模型核对用途。MCP 的 ref 指向注册记录，guide 可指向该提交的说明文档。外接盘 `01-Workspace/OpenSource/Trending/归档清单.md` 按仓库列出与本地提交对应的中文解读和待核实条目。
- 离线测试 `python -m unittest tools.test_discovery`。在隔离测试站使用 `node tools/discovery_probe.cjs http://127.0.0.1:18192 /path/to/rankings.json` 检验已生成完整说明的快照，勿提交实际快照。
