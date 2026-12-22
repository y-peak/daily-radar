"""Selected implementation walkthroughs, anchored to reviewed public revisions."""

NOTES = {
    ('stablyai/orca','93d952cc129982fffce1fd20a7070833fc16f208'): dict(
        problem='假设你同时维护阅读器和一个短剧制作工具。你在手机上发现阅读器翻页会丢进度，电脑上的编程助手却还在处理另一个任务。你得先记下问题，回到电脑再找对话、贴截图、交代上下文，过一会儿还要回来检查结果。\n\nOrca 想把这段等待变成可以追踪的任务。你从手机或 Slack 发起请求，让自己电脑或远程机器上的助手去处理，最后回到对应会话审查结果。模型、运行机器和任务入口可以分别选择。',
        audience='如果你已经在用 Codex 或 Claude Code，几个仓库都有待办，而且经常离开电脑，它值得研究。它的价值在于安排多个任务、找到各自的进度和回收结果。只想偶尔问一段代码，直接用现有助手就够了。',
        workflow='用“翻页丢进度”举例。先给助手一张截图和复现条件，要求它只检查阅读进度的写入和恢复逻辑。再写清验收条件，例如读到第三章第六段后退出，重新打开仍回到原处。\n\n你可以让助手在单独工作区里排查并补测试。收到回复后，先确认它复现的是同一个问题，再检查改动范围、测试结果和仍未覆盖的端侧行为。即使助手说任务完成，也要在手机上验证一次退出重进。',
        design='第一步是把消息和任务对应起来。botMessageBody 把文字、图片引用和自动化来源组合成一条会话消息，保留引用范围。botRunAdmission 在消息获准写入时记录会话、消息编号和内容指纹。发送前还会检查任务是否已撤回，避免失败任务继续派发。\n\n第二步是区分“助手做完了”和“你收到结果了”。deliverBotRunResult 会先为文本结果保存快照，再决定回复到原讨论串、聊天还是其他目标。比如原讨论串无法匹配，函数可以返回投递失败，同时保留已经得到的输出。由此能看出，消息没收到不一定代表任务没做。\n\n这里核对的是消息交接和结果投递逻辑。具体能改哪些文件、测试能否通过，还取决于接入的助手、仓库和权限。',
        lesson='你自己的情报台也可以用这个思路。把“源码分析完成”和“手机端收到介绍”分开记录，并让每份分析绑定仓库版本。试着在生成介绍后模拟一次发布失败，再只重试发布。验收标准是手机能读到同一份介绍，模型请求数没有增加，用户也能区分正在分析和等待同步。',
        limits='需要可用的编程助手账号和运行机器。远程机器离线、仓库权限不足、通知渠道失效都可能中断流程。开始时可以用一个公开小项目，限定只读分析，观察任务能否正确回到原会话，再决定是否开放修改权限。',
        files=[
            dict(path='src/main/bots/bot-run-message-body.ts',line=28,label='撤回与消息登记'),
            dict(path='src/main/bots/bot-run-message-body.ts',line=62,label='文字和图片如何进入会话'),
            dict(path='src/main/bots/bot-run-results.ts',line=148,label='输出快照与投递失败'),
            dict(path='src/main/bots/bot-run-results.ts',line=194,label='回到讨论串')]),
    ('Ray-lea/Argus','79a9a987dcbcb07d15c9890ab961524fd6d1cc34'): dict(
        problem='Windows 提示“文件正在使用”，你却不知道该关闭哪个程序。按 CPU 或内存占用排序不一定有用，因为一个几乎不消耗计算资源的进程也可能一直打开着这个文件。\n\nArgus 把进程、资源历史、磁盘和网络信息放到同一款 Windows 任务管理器里。最值得拆开看的是它怎么把“这个文件夹删不掉”翻译成“哪些进程正在使用里面的文件”。',
        audience='适合经常在 Windows 编译程序、处理大文件或排查机器卡顿的人。如果你主要使用 Mac，当前版本不能直接替换活动监视器，但它如何呈现不完整的诊断结果，很适合做开发者工具的人参考。',
        workflow='假设你导出短片后想移动素材目录，系统却一直提示占用。将目录拖入工具，先看有哪些程序打开了目录下的文件，再看命中的具体路径。可能是剪辑器还开着素材，也可能是预览程序仍在读缓存。\n\n保存相关工作，正常关闭对应窗口，再扫描一次。如果命中消失且目录能移动，这个判断就有了依据。如果列表空白却仍不能移动，要先看这次扫描有没有权限不足、超时或结果截断，不能直接断言没有占用。',
        design='程序会先区分“查目录”和“查单个文件”。查目录时，它判断打开的路径是否属于该目录，测试里还专门检查了路径分隔边界。这样，名字相似的两个相邻文件夹不应互相误报。\n\n查单个文件时，代码先确认是否在目标卷内，再尽量比较文件身份。两个路径即使不同，也可能通过硬链接指向同一文件。拿不到身份信息时才退回路径比较。命中记录包含进程编号、创建时间、进程名和路径。\n\n另一个细节是 HandleSummary。它单独统计无权访问、跳过、超时和被截断的情况。只要其中一种发生，incomplete 就会标记这次检查不完整。结果列表和本次检查的覆盖程度因此可以分别展示。',
        lesson='这套设计可以移到情报台的搜索结果里。比如搜“视频生成”没有命中时，把“已检查 100 项，未找到”和“只检查了 27 项，其他来源获取失败”分开展示。做一个断网测试，确认用户看得出哪些资料缺失，并且能单独重试失败的来源。',
        limits='这段源码解释了文件占用的匹配方式，不能据此判断整款软件比系统任务管理器快多少。受保护进程和扫描超时都会影响覆盖范围。排查时先保存文档并正常退出相关程序，避免丢失未保存的编辑内容。',
        files=[dict(path='crates/argus-core/src/handles.rs',line=146,label='扫描覆盖与失败统计'),
               dict(path='crates/argus-core/src/handles.rs',line=534,label='扫描入口'),
               dict(path='crates/argus-core/src/handles.rs',line=717,label='目录与文件身份匹配'),
               dict(path='crates/argus-core/src/handles.rs',line=793,label='目录边界测试')]),
}


def apply(snapshot):
    for (repo,rev),note in NOTES.items():
        info=snapshot['insights'].get('https://github.com/'+repo,{})
        if info.get('rev')==rev:
            extra=info.get('deep',{})
            info['deep']=dict(note,review=True,at='2026-12-22')
            if extra.get('thinking')=='high' and extra.get('tradeoff'):
                info['deep'].update({k:extra[k] for k in ('tradeoff','thinking','model','at')})
