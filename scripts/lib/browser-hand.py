# 通用 map 驱动的浏览器执行手（无站点分支）。
# 由 scripts/lib/browser-hand.mjs 通过 browser-use 喂入执行；输入/输出均为 JSON。
import json
import os
import re
import time
import traceback

JOB = json.load(open(os.environ["MAW_JOB_PATH"], encoding="utf-8"))
MAP = JOB.get("map") or {}
PROMPT = JOB.get("prompt") or ""
RUN_DIR = JOB.get("run_dir") or os.environ.get("MAW_RUN_DIR") or "."
RESULT_PATH = JOB.get("result_path") or os.environ["MAW_RESULT_PATH"]


class Stop(Exception):
    pass


RESULT = {
    "ok": False,
    "step": "init",
    "selector": "",
    "error_class": None,
    "screenshot": None,
    "dom_excerpt": None,
    "answer": None,
    "hint": None,
}


def write_result():
    tmp = RESULT_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(RESULT, f, ensure_ascii=False)
    os.replace(tmp, RESULT_PATH)


def s(value):
    return "" if value is None else str(value)


def flow_value(name, default):
    value = (MAP.get("flow") or {}).get(name)
    return default if value is None else value


def selector_desc(control):
    parts = []
    if control.get("css"):
        parts.append("css=" + s(control["css"]))
    if control.get("xpath"):
        parts.append("xpath=" + s(control["xpath"]))
    if control.get("testid"):
        parts.append("testid=" + s(control["testid"]))
    if control.get("role") or control.get("name"):
        parts.append("role=%s name=%s" % (s(control.get("role")), s(control.get("name")))
                     if control.get("name") else "role=" + s(control.get("role")))
    return " | ".join(parts) or s(control.get("label"))


def has_selector(control):
    return bool(control.get("css") or control.get("xpath") or control.get("testid")
                or control.get("role") or control.get("name"))


def match_js(control, mode="first", child_css="", scroll=False, text_from="innerText"):
    payload = json.dumps({
        "css": s(control.get("css")),
        "xpath": s(control.get("xpath")),
        "testid": s(control.get("testid")),
        "role": s(control.get("role")),
        "name": s(control.get("name")),
        "mode": mode,
        "childCss": s(child_css),
        "scroll": bool(scroll),
        "textFrom": "textContent" if text_from == "textContent" else "innerText",
    }, ensure_ascii=False)
    return r"""(() => {
  const q = __PAYLOAD__;
  const visibleOnly = (list) => list.filter((e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    if (typeof e.checkVisibility === 'function'
        && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return false;
    return true;
  });
  const choose = (list) => {
    const vis = visibleOnly(list);
    if (!vis.length) return null;
    return { pick: q.mode === 'last' ? vis[vis.length - 1] : vis[0], total: list.length, visible: vis.length };
  };
  let result = null;
  if (q.css && !result) {
    try { result = choose([...document.querySelectorAll(q.css)]); } catch (e) {}
  }
  if (q.xpath && !result) {
    try {
      const snap = document.evaluate(q.xpath, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
      const list = [];
      for (let i = 0; i < snap.snapshotLength; i++) {
        const n = snap.snapshotItem(i);
        if (n && n.nodeType === 1) list.push(n);
      }
      result = choose(list);
    } catch (e) {}
  }
  if (q.testid && !result) {
    try {
      result = choose([...document.querySelectorAll('[data-testid="' + q.testid.replace(/"/g, '\\"') + '"]')]);
    } catch (e) {}
  }
  if ((q.role || q.name) && !result) {
    const list = [];
    const cands = document.querySelectorAll('[role], [aria-label], button, a, input, textarea, [contenteditable="true"]');
    for (const e of cands) {
      const tag = e.tagName.toLowerCase();
      const role = (e.getAttribute('role') || '').toLowerCase();
      const wantRole = q.role.toLowerCase();
      const roleOk = !wantRole || role === wantRole
        || (wantRole === 'button' && tag === 'button')
        || (wantRole === 'link' && tag === 'a')
        || (wantRole === 'textbox' && (tag === 'input' || tag === 'textarea' || e.isContentEditable));
      const name = (e.getAttribute('aria-label') || e.innerText || e.getAttribute('placeholder') || e.value || '')
        .replace(/\s+/g, ' ').trim();
      const nameOk = !q.name || name === q.name || name.includes(q.name);
      if (roleOk && nameOk) list.push(e);
    }
    result = choose(list);
  }
  if (!result) return JSON.stringify({ found: false, total: 0, visible: 0 });
  const pick = result.pick;
  if (q.scroll) pick.scrollIntoView({ block: 'center', inline: 'center' });
  let target = pick;
  if (q.childCss) {
    try {
      const child = pick.querySelector(q.childCss);
      if (child) target = child;
    } catch (e) {}
  }
  const r = pick.getBoundingClientRect();
  const text = q.textFrom === 'textContent'
    ? (target.textContent || '')
    : (target.innerText !== undefined ? target.innerText : (target.textContent || ''));
  return JSON.stringify({
    found: true,
    total: result.total,
    visible: result.visible,
    x: r.left + r.width / 2,
    y: r.top + r.height / 2,
    w: r.width,
    h: r.height,
    tag: pick.tagName.toLowerCase(),
    text: text.trim(),
    inView: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth,
  });
})()""".replace("__PAYLOAD__", payload)


def find(control, mode="first", child_css="", scroll=False, text_from="innerText", allow_coords=False):
    if not has_selector(control):
        coords = control.get("fallback_coords") or {}
        x, y = coords.get("x"), coords.get("y")
        if allow_coords and x is not None and y is not None:
            return {"found": True, "source": "coords", "x": float(x), "y": float(y), "text": ""}
        return {"found": False, "total": 0, "visible": 0}
    raw = js(match_js(control, mode=mode, child_css=child_css, scroll=scroll, text_from=text_from))
    return json.loads(raw)


def wait_find(control, timeout_ms=8000, mode="first", scroll=True):
    deadline = time.time() + max(1, int(timeout_ms)) / 1000.0
    while time.time() < deadline:
        hit = find(control, mode=mode, scroll=scroll)
        if hit.get("found"):
            return hit
        time.sleep(0.4)
    return {"found": False}


def page_url():
    try:
        return s(js("location.href"))
    except Exception:
        return ""


def capture_failure_evidence():
    if not RESULT.get("screenshot"):
        try:
            path = capture_screenshot(os.path.join(RUN_DIR, "fail-%s.png" % s(RESULT.get("step") or "unknown")))
            RESULT["screenshot"] = path
        except Exception:
            pass
    if not RESULT.get("dom_excerpt"):
        try:
            RESULT["dom_excerpt"] = s(js("(document.body && document.body.innerText || '').slice(0, 2000)"))
        except Exception:
            pass
    if not RESULT.get("page_url"):
        RESULT["page_url"] = page_url()


def fail(step, error_class, selector="", hint=None, partial_answer=None):
    RESULT["ok"] = False
    RESULT["step"] = step
    RESULT["error_class"] = error_class
    RESULT["selector"] = selector or ""
    if hint:
        RESULT["hint"] = hint
    if partial_answer:
        RESULT["partial_answer"] = partial_answer
    capture_failure_evidence()
    write_result()
    raise Stop()


def connection_error_hint(exc):
    return ("无法连接 Chrome。请在已登录目标站点的 Chrome 打开 "
            "chrome://inspect/#remote-debugging，勾选 \"Allow remote debugging for this browser instance\" "
            "并点击 Allow 后重试（%s）" % s(exc)[:200])


def auth_signal_hit():
    """返回第一个命中的登录/验证码信号：(error_class, selector) 或 None。"""
    signals = (MAP.get("auth_stop") or {}).get("signals") or []
    url = page_url()
    body = None
    for signal in signals:
        if not isinstance(signal, dict):
            continue
        if signal.get("url_contains") and s(signal["url_contains"]).lower() in url.lower():
            return ("login_wall", "url~" + s(signal["url_contains"]))
        if signal.get("css") and find({"css": signal["css"]}).get("found"):
            return ("login_wall", "css=" + s(signal["css"]))
        if signal.get("xpath") and find({"xpath": signal["xpath"]}).get("found"):
            return ("login_wall", "xpath=" + s(signal["xpath"]))
        if signal.get("text_contains"):
            if body is None:
                body = s(js("(document.body && document.body.innerText || '').slice(0, 20000)"))
            keyword = s(signal["text_contains"])
            if keyword in body:
                error_class = "captcha" if keyword in ("验证码", "使用环境异常", "访问异常") else "login_wall"
                return (error_class, "text~" + keyword)
    return None


def check_auth(settle=False):
    """settle=True 时先等登录态/语言资源落定，避免把加载中间态误报成登录墙。"""
    hit = auth_signal_hit()
    if hit and settle:
        time.sleep(float(flow_value("auth_settle_ms", 2500)) / 1000.0)
        hit = auth_signal_hit()
    if hit:
        error_class, selector = hit
        instruction = s((MAP.get("auth_stop") or {}).get("instruction"))
        if error_class == "login_wall":
            instruction = "需要人工登录：请在当前 Chrome 登录后重试。" + (instruction or "")
        fail("auth", error_class, selector=selector, hint=instruction)


def input_text_now():
    try:
        return s(js("(() => { const e = document.activeElement; "
                    "return e ? (e.innerText || e.value || '') : ''; })()"))
    except Exception:
        return ""


def normalized(text):
    return re.sub(r"\s+", "", text or "")


def prompt_visible():
    want = normalized(PROMPT)
    if not want:
        return True
    return want[:10] in normalized(input_text_now())


def dispatch_input_event():
    try:
        js("(() => { const e = document.activeElement; if (!e) return false;"
           "e.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: null }));"
           "e.dispatchEvent(new Event('change', { bubbles: true })); return true; })()")
    except Exception:
        pass


def input_is_empty(control):
    hit = find(control, mode="first")
    if not hit.get("found"):
        return False
    return normalized(hit.get("text") or "") == ""


def type_prompt(control):
    hit = wait_find(control, timeout_ms=8000, scroll=True)
    if not hit.get("found"):
        fail("input", "selector_miss", selector_desc(control),
             hint="未找到输入框，地图选择器可能已失效")
    click_at_xy(hit["x"], hit["y"])
    time.sleep(0.2)
    type_text(PROMPT)
    time.sleep(0.15)
    dispatch_input_event()
    time.sleep(float(flow_value("after_type_ms", 200)) / 1000.0)
    if prompt_visible():
        return
    css = s(control.get("css"))
    if css:
        try:
            fill_input(css, PROMPT)
            time.sleep(0.2)
            dispatch_input_event()
        except Exception:
            pass
    if not prompt_visible():
        # 先复查登录墙：很多“输入失败”其实是登录态未就绪
        check_auth(settle=True)
        fail("input", "input_failed", selector_desc(control),
             hint="输入框可见但未能写入文本，需要医生校准")


def send_prompt(input_control, send_control):
    send_by = s((send_control or {}).get("send_by") or "either")
    wait_s = (float(flow_value("after_send_ms", 300)) + 300) / 1000.0
    sent = False

    # 点击优先：发送钮能点到比键盘更确定；点完必须验证输入框已清空
    if send_by in ("click", "either"):
        hit = find(send_control, scroll=True, allow_coords=True) if send_control else {"found": False}
        if not hit.get("found"):
            hit = wait_find(send_control, timeout_ms=3000, scroll=True) if send_control else {"found": False}
        if hit.get("found"):
            click_at_xy(hit["x"], hit["y"])
            time.sleep(wait_s)
            sent = input_is_empty(input_control)

    # 点击无效再走键盘；先回焦点，避免编辑器丢焦点后 Enter 只换行
    if not sent and send_by in ("enter", "either"):
        hit = find(input_control, scroll=True)
        if hit.get("found"):
            click_at_xy(hit["x"], hit["y"])
            time.sleep(0.2)
        press_key("Enter")
        time.sleep(wait_s)
        sent = input_is_empty(input_control)
        if not sent:
            check_auth(settle=True)

    if not sent:
        fail("send", "selector_miss", selector_desc(send_control or {}),
             hint="发送未成功：输入框仍有内容，需医生校准发送钮或按键")


def settle_and_extract(assistant_control):
    extract = assistant_control.get("extract") or {}
    child_css = s(extract.get("child_css"))
    text_from = s(extract.get("text_from") or "innerText")
    streaming_control = (MAP.get("controls") or {}).get("streaming") or {}
    stop_control = (MAP.get("controls") or {}).get("stop") or {}
    timeout_s = float(flow_value("reply_timeout_ms", 120000)) / 1000.0
    quiet_s = float(flow_value("stream_gone_quiet_ms", 1500)) / 1000.0 * 2

    start = time.time()
    last_text = None
    stable_since = None
    last_auth_check = 0.0
    while time.time() - start < timeout_s:
        if time.time() - last_auth_check > 2.0:
            check_auth()
            last_auth_check = time.time()
        hit = find(assistant_control, mode="last", child_css=child_css, text_from=text_from)
        text = s(hit.get("text")) if hit.get("found") else ""
        streaming_on = bool(has_selector(streaming_control) and find(streaming_control, mode="last").get("found"))
        stop_on = bool(has_selector(stop_control) and find(stop_control, mode="last").get("found"))
        if streaming_on or stop_on:
            stable_since = None
        elif text:
            if text == last_text:
                if stable_since is None:
                    stable_since = time.time()
                elif time.time() - stable_since >= quiet_s:
                    RESULT["ok"] = True
                    RESULT["step"] = "done"
                    RESULT["error_class"] = None
                    RESULT["answer"] = text
                    write_result()
                    return
            else:
                stable_since = None
        else:
            stable_since = None
        last_text = text
        time.sleep(0.3)

    if last_text:
        fail("wait", "stream_stuck", selector_desc(assistant_control),
             hint="回复在硬超时内未稳定结束，需医生补充 streaming/stop 判据", partial_answer=last_text)
    fail("wait", "answer_empty", selector_desc(assistant_control),
         hint="未取到助手回复文本，需医生核对 assistant_message")


def run_flow():
    RESULT["step"] = "preflight"
    # 只探测浏览器级 CDP；不碰当前标签页的 JS 线程（后台冻结页会让 Runtime.evaluate 超时）。
    try:
        list_tabs(include_chrome=False)
    except Exception as exc:
        fail("preflight", "browser_unavailable", hint=connection_error_hint(exc))

    site = MAP.get("site") or {}
    entry = s(site.get("entry_url"))
    if not entry:
        fail("map", "map_missing", selector="site.entry_url",
             hint="地图缺少入口 URL，需要重新标定")

    RESULT["step"] = "open"
    try:
        new_tab(entry)
    except Exception as exc:
        message = s(exc)
        if re.search(r"timed out|connect|daemon|websocket", message, re.I):
            fail("open", "browser_unavailable", hint=connection_error_hint(exc))
        fail("open", "site_down", selector=entry, hint="打开站点失败：" + message[:200])
    try:
        wait_for_load(15.0)
    except Exception:
        pass

    ready = site.get("ready") or {}
    if ready.get("css") or ready.get("xpath"):
        timeout_ms = int(ready.get("timeout_ms") or 20000)
        deadline = time.time() + timeout_ms / 1000.0
        while time.time() < deadline:
            if find({"css": ready.get("css"), "xpath": ready.get("xpath")}).get("found"):
                break
            time.sleep(0.4)
        else:
            fail("open", "selector_miss", selector=selector_desc(ready),
                 hint="站点未在就绪超时内出现地图标记的 ready 元素")
    check_auth(settle=True)

    controls = MAP.get("controls") or {}
    new_chat = controls.get("new_chat") or {}
    if new_chat.get("presence") in ("required", "optional") and (has_selector(new_chat) or new_chat.get("fallback_coords")):
        RESULT["step"] = "new_chat"
        hit = wait_find(new_chat, timeout_ms=6000 if new_chat.get("presence") == "required" else 1000, scroll=True)
        if hit.get("found"):
            click_at_xy(hit["x"], hit["y"])
            time.sleep(float(flow_value("after_open_ms", 800)) / 1000.0)
            check_auth(settle=True)
        elif new_chat.get("presence") == "required":
            fail("new_chat", "selector_miss", selector_desc(new_chat),
                 hint="找不到新建会话控件，地图可能需要校准")

    input_control = controls.get("input") or {}
    if not input_control or input_control.get("presence") == "absent":
        fail("map", "map_missing", selector="controls.input", hint="地图缺少可用的输入框定义")
    RESULT["step"] = "input"
    check_auth(settle=True)
    type_prompt(input_control)

    send_control = controls.get("send") or {}
    if not send_control or send_control.get("presence") == "absent":
        fail("map", "map_missing", selector="controls.send", hint="地图缺少可用的发送控件定义")
    RESULT["step"] = "send"
    send_prompt(input_control, send_control)
    check_auth()

    assistant_control = controls.get("assistant_message") or {}
    if not assistant_control or assistant_control.get("presence") == "absent":
        fail("map", "map_missing", selector="controls.assistant_message",
             hint="地图缺少助手回复控件定义")
    RESULT["step"] = "wait"
    settle_and_extract(assistant_control)


def main():
    try:
        run_flow()
    except Stop:
        pass
    except Exception as exc:
        if not RESULT.get("error_class"):
            RESULT["step"] = RESULT.get("step") or "unknown"
            RESULT["error_class"] = "executor_error"
            RESULT["hint"] = (s(exc) or exc.__class__.__name__)[:500]
            RESULT["traceback"] = traceback.format_exc()[-2000:]
            capture_failure_evidence()
    write_result()


main()
