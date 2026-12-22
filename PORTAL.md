# 个人情报台 · 手机界面

Android 1.8 WebView 与浏览器共用网页。前端见 radar/templates/base.html、radar/static/peak.js 和 peak.css。首次加载需访问已认证站点。收藏、笔记和关注列表默认保存在当前设备的网页存储中，章节阅读数据可按书开启同步。清空应用数据前请备份。勿分享包含访问凭据的 APK。

## 数据

- /api/desk 提供最近一次新闻导读与 GitHub 日榜分析，沿用现有采集及模型预算。
- /api/rankings 从 data/rankings.json 加载外接盘同步的公开榜单快照，独立于每日网页重建。只接收元数据。第一次加载失败后可回退到此设备已有的缓存。
- /api/funds/六位代码 查询东方财富历史公布净值，半小时缓存。图表为单位净值，非累计收益或实时价格。基金名称由用户填写。
- 旧版自选、市场、设置与新闻均保留。阅读器兼容原有 radar.reading.v1 记录，语音可用性取决于浏览器与系统语音引擎。

## 更新

- 在「我的」查看客户端版本、更新状态和「自动下载新版」开关，点版本卡片进入「版本与更新」手动检查。开关默认关闭，沿用设备设置。浏览器只展示网页说明与安卓下载入口。
- 安卓 1.8 在冷启动时按间隔检查，自动下载开启时为 1 小时，关闭时为 6 小时。间隔不代表系统后台定时运行。安装仍需系统确认。阅读和成长页等网页内容联网刷新即可获取。
- 安卓桌面图标和原生更新逻辑需要同包名、原签名、递增版本码的 APK。使用 tools/make_icons.py 和 tools/make_android_icons.py 同步生成图标。发布前核对签名与线上包一致，缺原签名时不要执行会自动生成密钥的旧构建脚本。

在测试副本运行 python -m radar build，验证首页、阅读正文、收藏与鉴权后再切换线上目录。修改 portal.py 后要重启服务。不要直接用旧 pull 脚本覆盖尚未合并至上游的版本。每次更新前保留代码及静态站的备份。不要将 .env、数据、签名文件或 APK 上传至公共仓库。

## 成长与每周选书

- 网页和 Android 共用「成长、发现、书房、实践、我的」。首页与书房的刷新只重新载入页面。新闻、GitHub 和 Skills 在发现，自选基金和更新入口在我的。Android 开关沿用原生设置，网页发布不会递增 APK 版本码。
- 书房的站内正文仍由 reader 维护。候选目录在 `radar/static/reading-list.js`，站外条目只提供导读与微信读书搜索，不保证平台收录。不要把目录数量当作本机全文数量。新增时保持书名唯一，改名同步迁移本机记录。
- `radar/static/growth.js` 按北京时间周日 20:00 换周。先选方向，再从候选中选一本，也可跳过或换书。改选只替换本周选择，书单状态单独管理。每月目标 3 本，按当前标为读完的日期统计。每周轮换使用本地书目与练习，未接入在线荐书服务。
- `peak.growth.v1` 单独保存本机选书、状态、想法和实践记录。阅读器仍使用原来的阅读进度、书签和笔记键。选书、个人实践及书单随想仍仅在设备本地。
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

## 个人图书馆 · 2026-12-21

- 书房点「选择下载」查看有全文的候选。目录 46 本，其中 2 本为原有技术书，3 本可按需下载。新增《论语》《孙子兵法》《呐喊》按 Project Gutenberg 23839、23864、27166 的中文原文件摘要固定版本，已获取的版本保留作来源缓存，只有用户选择后才放入个人书库。其他候选保留微信读书搜索。没有检索全网或获取需要购买的正文。
- 点「本周读它」「换成这本」或「下载这本」只获取目标书。浏览、换批、想读和跳过均不获取。单独下载不改变本周选择。手机自动尝试缓存。也可以在单书目录点「离线下载」，等显示完成后再断网。依赖 HTTPS、Service Worker 和可用存储。清除应用数据会移除缓存和未同步的内容。字号、字体、阅读背景、朗读定时在章首页，定时在开始朗读前设置。长按选择最多 500 字划线，跨段或重复文本可能只保留摘录或标记第一处。
- 跨设备续读在两端的同一本书目录分别开启。经过原站点鉴权，按书同步进度、书签、章节笔记及划线，冲突时需选择合并。仅适用于个人站点，持有相同访问权限的客户端共享记录。关闭同步不删除远端副本。设备本机的收藏、基金、每周选择和实践记录不上传。
- 「DeepSeek 陪读」只在提问、点整理或按书开启手动标记已读时自动整理后调用。每次问题不超过 400 字，正文最多 6000 字，长章抽样。每日共 20 次，失败也计数，按既有 DeepSeek 账号计费。自动整理会附加到章节笔记。摘要生成完毕前请保留页面。
- 外接盘 01-Workspace/Books/导入 只接收本人允许同步的无加密 EPUB、带文字层的 PDF、UTF-8 TXT 和 Markdown，单本上限 32 MiB，最多 1500 篇和 400 万字符。直接放入文件，子目录和链接不读取。文件名作为标题。同步纯文字，排版与图片不导入，扫描件不做 OCR。原件留在 Mac。移除原件不会自动删除线上书或历史副本。
- 脚本 tools/books_mac.py 默认只建本地书库，加 --sync 才通过原 Mac 榜单任务的 SSH 配置发送到 data/library。新书先在独立副本构建，再替换新增目录和书架索引。远端 data/reader-private 保留阅读记录，不在 public 下。Mac 在 Books/阅读笔记 按书回存 TXT 及 JSON 快照，自动覆盖生成，建议另存后编辑。
- Mac 登录项 com.ypeak.radar-books 每 1800 秒检查一次，依赖指定外接盘和网络。日志在 ~/Library/Logs/PeakRadarBooks.log。重装时在项目下用 Python 3.12 执行下方命令，原有 com.ypeak.radar 需保留。勿提交成书、阅读记录或凭据。

```sh
python -m pip install --target "$HOME/.local/share/daily-radar/books-deps" pypdf==7.4.2
python tools/install_books_agent.py
```

验证用 python -m unittest tools.test_library。在隔离站点副本生成 5 本书后，用临时口令 test-only 在 127.0.0.1:18193 启动 Flask，清空测试副本的模拟同步数据后执行 node tools/library_probe.cjs。勿在真实站点运行写入测试。

## 按需下载

- GET /api/reading-picks 只查询。POST 提交白名单内单本编号，服务端按书保存请求，登录项读取同一份清单。服务端已有三本来源副本可立即供手机缓存。首次获取缺少站内副本时，等待 Mac 处理后再点击下载。个人导入目录仍由用户放入文件触发。
- 初次调整已把原先提前下载的三本从外接盘分类目录移至 Books/.previous。用户选定后优先复用摘要一致的原件。Mac 无选择时不拉取经典书目，也不自动补齐技术书。原有阅读记录与先前设备缓存保持不变。

## 发现页详解

点标题、简介或「阅读详解」在站内阅读，返回时保留榜单位置。项目主页、技能原文、MCP 注册记录和证据在文末。归档状态只代表外接盘已有仓库。源码选读按仓库和提交匹配具体代码段，源码索引解读仅使用静态抽样的文件、函数及邻近符号，不能证明运行行为。没有源码证据时按资料实际来源标注。

Mac 的 com.ypeak.radar-deep 登录后和每 30 分钟使用采集任务的 Python 执行一次 `tools/deep_mac.py --scheduled`。复用已有采集登录项的 SSH 配置、相邻采集工具的 Git 对象检查与说明文字清理。新榜单才分析，仅读取匹配归档版本的公开 Git 对象，不执行仓库文件。服务器只接收公开文档摘录与结构元数据。日志在 ~/Library/Logs/PeakRadarDeep.log。单独检查元数据用 --preview，省略参数会实际提交并可能产生模型费用。

服务端 radar/deep.py 使用与简述相同的 DeepSeek 账号和每月 30 元预算。按来源、证据、模型和提示词缓存，变更快照时中止旧批次发布。证据不变时保留既有详解。radar/source_notes.py 维护特定版本的源码选读。接口 /api/rankings 的 insights 按条目附带 deep 字段，旧客户端仍可读取简述。
