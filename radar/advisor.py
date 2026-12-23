"""Weekly reading shortlist. Only the public editorial catalogue goes to the model."""
import json
from pathlib import Path

from radar.core import prompts

ROLES = ('本周重点', '延伸阅读', '换个视角')


def catalog():
    script = (Path(__file__).parent/'static'/'reading-list.js').read_text()
    topics = json.loads(script.split('window.readingList = ',1)[1].strip().removesuffix(';'))
    return {row[0]: [row[0],row[1],topic,row[2]] for topic,rows in topics.items() for row in rows}


def prepare(body):
    if not isinstance(body,dict):
        raise ValueError
    goal,groups = body.get('goal'),body.get('groups')
    if not isinstance(goal,str) or not 1 <= len(goal.strip()) <= 160:
        raise ValueError
    if not isinstance(groups,list) or not 1 <= len(groups) <= 3:
        raise ValueError
    ref = catalog()
    seen = set()
    choices = {}
    for role, group in zip(ROLES,groups):
        if not isinstance(group,list) or not 1 <= len(group) <= 3:
            raise ValueError
        choices[role] = []
        for title in group:
            if not isinstance(title,str) or title not in ref or title in seen:
                raise ValueError
            choices[role].append(ref[title])
            seen.add(title)
    return dict(goal=goal,choices=choices)


def recommend(model, data):
    system = prompts.system_for_untrusted(
        '你是独立开发者和中文创作者的选书顾问。输入是本周目标及分组候选，每行是书名、作者、领域和导读。'
        '按传入的组顺序每组严格选一本，优先解决具体问题，其次延伸，最后拓展视野。'
        '只返回 JSON 数组，每项含 title 原书名、why 针对目标的具体推荐原因、question 带着读的一个问题。'
        'why 与 question 各不超过60个汉字。不要虚构用户经历、正文、版本、链接或下载情况。')
    model.timeout = 24
    result = model._post(dict(model='deepseek-flash',thinking={'type':'disabled'},max_tokens=850,
        messages=[dict(role='system',content=system),dict(role='user',content=
            prompts.wrap_untrusted(json.dumps(data,ensure_ascii=False)))],stream=False))
    raw = result['choices'][0]['message']['content'].strip()
    items = json.loads(raw.removeprefix('```json').removeprefix('```').removesuffix('```').strip())
    groups = data['choices']
    if not isinstance(items,list) or len(items)!=len(groups):
        raise ValueError
    output = []
    for item,choices in zip(items,groups.values()):
        if not isinstance(item,dict) or item.get('title') not in [row[0] for row in choices]:
            raise ValueError
        if not all(isinstance(item.get(k),str) and 0<len(item[k].strip())<=120 for k in ('why','question')):
            raise ValueError
        output.append({k:item[k] for k in ('title','why','question')})
    return output
