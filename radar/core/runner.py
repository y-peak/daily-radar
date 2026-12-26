"""流水线编排：把四个阶段串起来，并记录运行历史。

一条重要原则：**任一模块失败都不影响其他模块**。
每天定时跑的场景里，一个数据源挂了不该让整站停摆 ——
所以每个模块单独 try/except，状态分别记录。

运行结果写入 `data/runs.json`，`/api/status` 会读它，
前端据此显示"上次跑成了没 / 数据是哪天的"。
"""

from __future__ import annotations

import time
import traceback
from contextlib import contextmanager
from datetime import datetime
from typing import Callable
from uuid import uuid4

from . import store
from .config import Config
from .module import Context, Module
from .render import build_site
from .publication import serialized


def today() -> str:
    return datetime.now().strftime("%Y-%m-%d")


def _describe(payload) -> str:
    """给日志一句人话的体量描述。"""
    if isinstance(payload, list):
        return f"{len(payload)} 条"
    if isinstance(payload, dict):
        return f"{len(payload)} 个字段"
    if payload is None:
        return "无数据"
    return type(payload).__name__


def run_module(module: Module, ctx: Context, log: Callable[[str], None]) -> dict:
    """跑完一个模块的四个阶段。返回该模块的运行记录。"""
    name = module.name
    started = time.time()
    record = {
        "name": name,
        "title": module.title,
        "status": "ok",
        "error": "",
        "date": ctx.date,
        "phases": {},
    }

    try:
        log(f"  [{module.title}] ① collect 拉取原始数据…")
        t = time.time()
        raw = module.collect(ctx)
        record["phases"]["collect"] = round(time.time() - t, 1)
        log(f"       ✓ {_describe(raw)}（{record['phases']['collect']}s）")
        if not ctx.dry_run:
            store.write_json(ctx.raw_path(name), raw)

        log(f"  [{module.title}] ② analyze 加工…")
        t = time.time()
        data = module.analyze(raw, ctx)
        record["phases"]["analyze"] = round(time.time() - t, 1)
        if not ctx.dry_run:
            store.write_json(ctx.data_path(name), data)

        log(f"  [{module.title}] ③ report 生成结论…")
        t = time.time()
        report_text = module.report(data, ctx) or ""
        record["phases"]["report"] = round(time.time() - t, 1)
        if not ctx.dry_run and report_text:
            store.write_text(ctx.data_path(name, "md"), report_text)
            log(f"       ✓ 结论 {len(report_text)} 字")

        record["data_date"] = ctx.date

    except Exception as exc:  # noqa: BLE001
        record["status"] = "failed"
        record["error"] = type(exc).__name__
        log(f"       ✗ 失败：{record['error']}")
        if ctx.log_traceback:
            log(traceback.format_exc())

    record["elapsed"] = round(time.time() - started, 1)
    record["finished_at"] = datetime.now().isoformat(timespec="seconds")
    return record


_PHASES = {"collect": "采集", "render": "页面生成", "publish": "发布切换", "prune": "历史清理"}


def _failure(stage, exc):
    # Messages from upstreams and templates may contain URLs, paths or excerpts.
    reasons = {TimeoutError: "请求超时", FileNotFoundError: "缺少必要文件",
               PermissionError: "没有文件读写权限", OSError: "文件操作未完成",
               TypeError: "数据格式不符", ValueError: "数据或页面校验未通过",
               KeyError: "缺少必要字段", InterruptedError: "任务中断"}
    reason = reasons.get(type(exc))
    detail = f"，{reason}" if reason else ""
    return f"{_PHASES[stage]}失败{detail}（{type(exc).__name__}）"


def _progress(cfg, run, stage):
    run["stage"] = stage
    run["ok"] = sum(r["status"] == "ok" for r in run["modules"])
    run["failed"] = sum(r["status"] == "failed" for r in run["modules"])
    if not run["dry_run"]:
        store.record_run(cfg.data_dir, run)


@contextmanager
def _attempt(cfg, date, kind, dry_run=False):
    """同一个 ID 从开始到退出只占一条历史。调用方持有跨进程发布锁。"""
    started = time.monotonic()
    run = {"id": uuid4().hex, "date": date, "kind": kind, "status": "running",
           "started_at": datetime.now().isoformat(timespec="seconds"), "finished_at": None,
           "dry_run": dry_run, "modules": [], "site": {"pages": 0}, "error": None}
    _progress(cfg, run, "collect" if kind == "collect" else "render")
    try:
        yield run
    except BaseException as exc:
        run["status"] = "failed"
        run["error"] = _failure(run["stage"], exc)
        raise
    else:
        outcomes = {r["status"] for r in run["modules"]}
        if "failed" not in outcomes:
            run.update(status="ok", stage="complete")
        elif "ok" in outcomes:
            run.update(status="partial", stage="complete", error="部分模块采集失败")
        else:
            run.update(status="failed", stage="collect", error="本次采集未取得新数据")
    finally:
        run["finished_at"] = datetime.now().isoformat(timespec="seconds")
        run["elapsed"] = round(time.monotonic() - started, 1)
        _progress(cfg, run, run["stage"])


def _publish(cfg, app, site_modules, log, run):
    if run["stage"] != "render":
        _progress(cfg, run, "render")
    log("  ④ render 重建站点…")
    run["site"] = build_site(cfg, app, site_modules, log=log,
                             on_publish=lambda: _progress(cfg, run, "publish"))


@serialized
def rebuild(cfg, app, modules, log=print):
    """一次纯重建有独立回执，不能覆盖最近一次采集的时间和结果。"""
    with _attempt(cfg, today(), "build") as run:
        _publish(cfg, app, modules, log, run)
    return run["site"]


def _collect(cfg, modules, ctx, log, records):
    for module in modules:
        module_cfg = cfg.module_cfg(module.name)
        if module_cfg.get("enabled", True) is False:
            log(f"  [{module.title}] 已禁用，跳过")
            records.append({"name": module.name, "title": module.title,
                            "status": "disabled", "date": ctx.date,
                            "elapsed": 0, "phases": {}})
            continue
        records.append(run_module(module, ctx, log))


@serialized
def run_all(cfg: Config, app: dict, modules: list[Module], ctx: Context,
            log: Callable[[str], None] = print, skip_site: bool = False,
            all_modules: list[Module] | None = None) -> dict:
    """按顺序跑所有模块，然后重建站点与索引。

    `modules` 是**这一轮要采集的**模块；`all_modules` 是**站点里应该存在的**
    全部模块（默认同 `modules`）。

    为什么要分开：`python -m radar run github_trending` 只想重跑一个模块，
    但站点重建是"清空 public 再整站生成"的。如果只拿 `modules` 去渲染，
    其它模块的页面会被连带删光 —— 页面上就凭空少了一个 Tab。
    """
    log(f"{'=' * 58}")
    log(f" {app['name']} · {ctx.date}{'（dry-run）' if ctx.dry_run else ''}")
    log(f"{'=' * 58}")

    site_modules = all_modules if all_modules is not None else modules
    with _attempt(cfg, ctx.date, "collect", ctx.dry_run) as summary:
        _collect(cfg, modules, ctx, log, summary["modules"])
        if not ctx.dry_run and not skip_site:
            _publish(cfg, app, site_modules, log, summary)

        if not ctx.dry_run:
            _progress(cfg, summary, "prune")
            pruned: list[str] = []
            keep = cfg.section("storage").get("keep_days", 400)
            for module in site_modules:
                pruned += store.prune_old(cfg.data_dir, module.name, keep)
            if pruned:
                log(f"  清理过期数据 {len(pruned)} 个文件")

    log(f"{'-' * 58}")
    log(f" 完成：成功 {summary['ok']} / 失败 {summary['failed']}，用时 {summary['elapsed']}s")
    return summary
