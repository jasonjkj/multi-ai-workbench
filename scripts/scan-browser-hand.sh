#!/usr/bin/env bash
# 本仓：扫描本机「浏览器手」替代品，给出 HAND / INSTALL_BSK
# 用法：bash scripts/scan-browser-hand.sh
# 着重：最后三行 HAND= / INSTALL_BSK= / RECOMMEND=

set -euo pipefail

have_cmd() { command -v "$1" >/dev/null 2>&1; }

FOUND=()
DETAIL=()

# --- 1 WorkBuddy ---
WB=0
if [[ -d "/Applications/WorkBuddy.app" ]] || [[ -d "$HOME/Applications/WorkBuddy.app" ]]; then
  WB=1
  FOUND+=("workbuddy")
  DETAIL+=("workbuddy: App 已安装 (/Applications/WorkBuddy.app)")
elif [[ -d "$HOME/Library/Application Support/WorkBuddy" ]]; then
  WB=1
  FOUND+=("workbuddy")
  DETAIL+=("workbuddy: 有 Application Support（请确认浏览器操控已开）")
else
  DETAIL+=("workbuddy: 未发现 App")
fi

# --- 2 bsk ---
BSK=0
if have_cmd bsk; then
  BSK=1
  FOUND+=("bsk")
  VER="$(bsk --version 2>/dev/null || echo unknown)"
  DETAIL+=("bsk: 在 PATH ($VER)")
else
  DETAIL+=("bsk: 未安装")
fi

# --- 3 browser-use ---
BU=0
if have_cmd browser-use; then
  BU=1
  FOUND+=("browser-use")
  DETAIL+=("browser-use: 在 PATH ($(command -v browser-use))")
elif have_cmd browseruse; then
  BU=1
  FOUND+=("browser-use")
  DETAIL+=("browser-use: 在 PATH 为 browseruse ($(command -v browseruse))")
else
  DETAIL+=("browser-use: 未在 PATH")
fi

# --- 4 Chrome（CDP / 扩展宿主）---
CHROME=0
if [[ -d "/Applications/Google Chrome.app" ]]; then
  CHROME=1
  DETAIL+=("chrome: 已安装")
else
  DETAIL+=("chrome: 未发现 Google Chrome.app")
fi

# --- 5 Cursor（本会话宿主提示）---
CURSOR=0
if [[ -d "/Applications/Cursor.app" ]] || [[ -n "${CURSOR_TRACE_ID:-}" ]] || [[ -d "$HOME/.cursor" ]]; then
  CURSOR=1
  FOUND+=("cursor-browser")
  DETAIL+=("cursor-browser: Cursor 环境存在（可用 IDE Browser / Playwright MCP，需会话内再确认工具）")
else
  DETAIL+=("cursor-browser: 未发现 Cursor")
fi

# --- 决策（与 docs §2.0 一致）---
HAND="none"
if [[ $WB -eq 1 ]]; then
  HAND="workbuddy"
elif [[ $BSK -eq 1 ]]; then
  HAND="bsk"
elif [[ $CURSOR -eq 1 ]]; then
  HAND="cursor-browser"
elif [[ $BU -eq 1 ]]; then
  HAND="browser-use"
fi

INSTALL_BSK="false"
if [[ "$HAND" == "none" ]]; then
  INSTALL_BSK="ask-user"
fi

case "$HAND" in
  workbuddy) RECOMMEND="用 WorkBuddy 浏览器 + 本仓 sites/；不要安装 bsk" ;;
  bsk) RECOMMEND="用已有 bsk；不要重装" ;;
  cursor-browser) RECOMMEND="用 Cursor Browser/Playwright 标 map；可选 browser-use；不要装 bsk" ;;
  browser-use) RECOMMEND="用 browser-use CDP；不要装 bsk" ;;
  none) RECOMMEND="无可用手；仅当用户确认后再装 bsk（见 docs 引入说明 §3）" ;;
esac

# --- 输出 ---
echo "======== browser-hand scan (multi-ai-workbench) ========"
echo "时间: $(date '+%Y-%m-%d %H:%M:%S')"
echo "---- 明细 ----"
for line in "${DETAIL[@]}"; do
  echo "  - $line"
done
echo "---- 命中列表 ----"
if [[ ${#FOUND[@]} -eq 0 ]]; then
  echo "  (无)"
else
  for x in "${FOUND[@]}"; do
    echo "  * $x"
  done
fi
echo "======== 着重结果（给 AI）========"
echo "HAND=${HAND}"
echo "INSTALL_BSK=${INSTALL_BSK}"
echo "RECOMMEND=${RECOMMEND}"
echo "=================================="

# 机器可读一行（可选管道）
echo "SCAN_JSON={\"hand\":\"${HAND}\",\"install_bsk\":\"${INSTALL_BSK}\",\"chrome\":${CHROME},\"workbuddy\":${WB},\"bsk\":${BSK},\"browser_use\":${BU},\"cursor\":${CURSOR}}"
