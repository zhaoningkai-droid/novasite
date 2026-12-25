#!/usr/bin/env python3
"""
引擎全局路径与多租户隔离配置中心（engine_config.py）
彻底移除所有硬编码本机绝对路径与单企业固定素材库路径：
- 所有目录均基于当前项目相对根路径或环境变量动态解析；
- 不同企业（tenant_id）的素材索引库、关键帧缓存、SDR 母版缓存、任务工作区与静态产物严格物理隔离。
"""

from __future__ import annotations

import os
import re
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv

SCRIPTS_DIR = Path(__file__).resolve().parent
ENGINE_ROOT = Path(os.getenv("VIDEO_ENGINE_ROOT") or SCRIPTS_DIR.parent).resolve()

load_dotenv(ENGINE_ROOT / ".env")

PUBLIC_DIR = ENGINE_ROOT / "public"
ASSETS_DIR = ENGINE_ROOT / "assets"
CATALOGS_ROOT = Path(os.getenv("VIDEO_CATALOGS_ROOT") or (ENGINE_ROOT / "catalogs")).resolve()
WORKSPACES_ROOT = Path(os.getenv("VIDEO_WORKSPACES_ROOT") or (ENGINE_ROOT / "workspaces")).resolve()


def sanitize_token(val: str | int) -> str:
    clean = re.sub(r"[^a-zA-Z0-9_-]", "_", str(val).strip())
    if not clean:
        raise ValueError("非法的租户或任务标识")
    return clean


def resolve_tenant_namespace(tenant_id: Optional[str | int] = None) -> str:
    if tenant_id is None or str(tenant_id).strip() == "":
        return "standalone"
    return f"tenant_{sanitize_token(tenant_id)}"


def get_tenant_catalog_path(tenant_id: Optional[str | int] = None) -> Path:
    ns = resolve_tenant_namespace(tenant_id)
    if ns == "standalone":
        # 兼容单机命令行旧位置，若新隔离目录存在则优先新目录
        legacy = ENGINE_ROOT / "catalog" / "brick_carving_catalog.json"
        isolated = CATALOGS_ROOT / "standalone" / "catalog.json"
        if isolated.exists() or not legacy.exists():
            return isolated
        return legacy
    return CATALOGS_ROOT / ns / "catalog.json"


def get_tenant_keyframes_dir(tenant_id: Optional[str | int] = None) -> Path:
    ns = resolve_tenant_namespace(tenant_id)
    return CATALOGS_ROOT / ns / "keyframes"


def get_tenant_sdr_cache_dir(tenant_id: Optional[str | int] = None) -> Path:
    ns = resolve_tenant_namespace(tenant_id)
    return WORKSPACES_ROOT / "_sdr_cache" / ns


def get_job_workspace_dir(job_id: str, tenant_id: Optional[str | int] = None) -> Path:
    safe_job = sanitize_token(job_id)
    ns = resolve_tenant_namespace(tenant_id)
    if ns == "standalone":
        legacy = WORKSPACES_ROOT / safe_job
        if legacy.exists():
            return legacy
        return WORKSPACES_ROOT / "standalone" / safe_job
    return WORKSPACES_ROOT / ns / safe_job


def get_job_public_rel_prefix(job_id: str, tenant_id: Optional[str | int] = None) -> str:
    safe_job = sanitize_token(job_id)
    ns = resolve_tenant_namespace(tenant_id)
    if ns == "standalone" and (PUBLIC_DIR / "jobs" / safe_job).exists():
        return f"jobs/{safe_job}"
    return f"jobs/{ns}/{safe_job}"
