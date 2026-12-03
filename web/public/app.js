const state = {
  meta: null,
  runs: [],
  asks: [],
  activeDir: null,
  activeRunId: null,
  askDetail: null,
  mode: 'image',
  selectedSites: [],
}

const $ = (id) => document.getElementById(id)

async function fetchJson(url) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} → ${res.status}`)
  return res.json()
}

function siteSupported(site, mode) {
  const row = (state.meta?.sites_all || []).find((s) => s.site_id === site)
  if (!row) return { ok: false, reason: '未知站点' }
  if (mode === 'image') {
    return { ok: !!row.gen_image, reason: row.reason || '不支持生图', label: row.display_name || site }
  }
  // 对话模式：有 map 即可灰显未标定
  return { ok: !!row.mapped, reason: row.reason || '尚未标定', label: row.display_name || site }
}

function renderModes() {
  const box = $('modes')
  box.innerHTML = ''
  for (const m of [
    { id: 'image', label: '生图' },
    { id: 'chat', label: '对话' },
  ]) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = state.mode === m.id ? 'chip on' : 'chip'
    btn.textContent = m.label
    if (m.id === 'chat') btn.title = '二期：多列对照'
    btn.addEventListener('click', () => {
      state.mode = m.id
      // 切到生图时踢掉不支持站
      if (m.id === 'image') {
        state.selectedSites = state.selectedSites.filter((s) => siteSupported(s, 'image').ok)
      }
      renderModes()
      renderSites()
      renderMasonry()
    })
    box.appendChild(btn)
  }
}

function renderSites() {
  const box = $('sites')
  box.innerHTML = ''
  const all = state.meta?.sites_all || []
  if (!all.length) {
    box.innerHTML = '<span class="muted">无站点目录</span>'
    return
  }

  // 生图模式：P0+已标定的都展示；不支持灰显。P1/P2 未标定默认不展示，避免刷屏
  const list =
    state.mode === 'image'
      ? all.filter((s) => s.mapped || s.priority === 'P0')
      : all.filter((s) => s.mapped)

  for (const row of list) {
    const support = siteSupported(row.site_id, state.mode)
    const selected = state.selectedSites.includes(row.site_id)
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = row.display_name || row.site_id

    if (!support.ok) {
      btn.className = 'chip disabled'
      btn.disabled = true
      btn.title = `${row.site_id}：${support.reason}`
      btn.setAttribute('aria-disabled', 'true')
    } else {
      btn.className = selected ? 'chip on' : 'chip'
      btn.title = row.site_id
      btn.addEventListener('click', () => {
        if (state.selectedSites.includes(row.site_id)) {
          state.selectedSites = state.selectedSites.filter((s) => s !== row.site_id)
        } else {
          state.selectedSites = [...state.selectedSites, row.site_id]
        }
        renderSites()
      })
    }
    box.appendChild(btn)
  }

  const unsupported = list.filter((s) => !siteSupported(s.site_id, state.mode).ok)
  let hint = $('sites-hint')
  if (!hint) {
    hint = document.createElement('p')
    hint.id = 'sites-hint'
    hint.className = 'sites-hint'
    box.parentElement?.appendChild(hint)
  }
  if (unsupported.length) {
    hint.hidden = false
    hint.textContent =
      '灰色不可选：' +
      unsupported.map((s) => `${s.display_name || s.site_id}（${s.reason || '不支持'}）`).join('；')
  } else {
    hint.hidden = true
    hint.textContent = ''
  }
}

function renderRail() {
  const rail = $('run-rail')
  rail.innerHTML = ''
  if (!state.runs.length) {
    rail.innerHTML = '<p class="empty-rail">还没有 run。先用 Skill 生成并落盘，或检查 output.dir。</p>'
    return
  }
  for (const r of state.runs) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = r.dir === state.activeDir ? 'run-pill on' : 'run-pill'
    btn.setAttribute('role', 'listitem')
    btn.innerHTML = `<span class="run-id">${escapeHtml(r.run_id)}</span><span class="run-count">${r.result_count} 件</span>`
    btn.addEventListener('click', () => {
      state.activeDir = r.dir
      renderRail()
      renderMasonry()
    })
    rail.appendChild(btn)
  }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function renderMasonry() {
  const root = $('masonry-root')
  const run = state.runs.find((r) => r.dir === state.activeDir)
  if (!run) {
    root.innerHTML = '<p class="empty">选择上方一次 run 查看瀑布流</p>'
    return
  }
  if (state.mode === 'chat') {
    root.innerHTML = `<div class="chat-soon"><p>对话多列对照二期再做。</p><p class="muted">当前 run 提示词：${escapeHtml(run.prompt || '（manifest 未写 prompt）')}</p></div>`
    return
  }
  const images = (run.media || []).filter((m) => m.kind === 'image')
  if (!images.length) {
    root.innerHTML = `<div class="empty"><p>这次 run 还没有图片文件。</p><p class="muted">${escapeHtml(run.prompt || '')}</p></div>`
    return
  }
  const cards = images
    .map(
      (item) => `
    <article class="card">
      <a href="${item.url}" target="_blank" rel="noreferrer" class="card-media">
        <img src="${item.url}" alt="${escapeHtml(item.site_id)} ${escapeHtml(item.path)}" loading="lazy" />
      </a>
      <footer class="card-foot">
        <span class="site">${escapeHtml(item.site_id)}</span>
        <span class="status ${escapeHtml(item.status)}">${escapeHtml(item.status)}</span>
      </footer>
    </article>`,
    )
    .join('')
  root.innerHTML = `
    <div class="masonry-wrap">
      <header class="run-head">
        <h2>${escapeHtml(run.prompt || run.run_id)}</h2>
        <p>${escapeHtml(run.run_id)}${run.created_at ? ` · ${escapeHtml(run.created_at)}` : ''}</p>
      </header>
      <div class="masonry">${cards}</div>
    </div>`
}

function defaultSelectedSites(meta) {
  // 只默认勾选：config.sites 里且支持当前模式的
  const preferred = meta.sites || []
  return preferred.filter((id) => siteSupported(id, state.mode).ok)
}

function statusBadge(status) {
  const cls = status === 'ok' ? 'ok' : status === 'failed' ? 'failed' : 'unknown'
  return `<span class="status ${cls}">${escapeHtml(status)}</span>`
}

function renderAskRail() {
  const rail = $('ask-rail')
  rail.innerHTML = ''
  if (!state.asks.length) {
    rail.innerHTML = '<p class="empty-rail">还没有问答记录。跑一次 maw ask 后会出现在这里。</p>'
    return
  }
  for (const ask of state.asks) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = ask.run_id === state.activeRunId ? 'run-pill on' : 'run-pill'
    btn.setAttribute('role', 'listitem')
    btn.innerHTML = `<span class="run-id">${escapeHtml(ask.run_id)}</span><span class="run-count">${escapeHtml(ask.site || '')} · ${escapeHtml(ask.status)}</span>`
    btn.addEventListener('click', () => {
      state.activeRunId = ask.run_id
      renderAskRail()
      void loadAskDetail(ask.run_id)
    })
    rail.appendChild(btn)
  }
}

function renderAskDetail() {
  const box = $('ask-detail')
  const detail = state.askDetail
  if (!detail) {
    box.innerHTML = '<p class="empty">选择一次问答，查看答案或失败工单</p>'
    return
  }
  if (!detail.found) {
    box.innerHTML = `<p class="empty">未找到 run：${escapeHtml(detail.run_id || '')}</p>`
    return
  }

  const f = detail.failure
  const parts = []
  parts.push(
    `<div class="ask-head"><h2>${escapeHtml(detail.run_id)}</h2><div class="ask-tags"><span class="site">${escapeHtml(detail.site || '-')}</span>${statusBadge(detail.status)}${detail.meta?.map_version != null ? `<span class="muted">map v${escapeHtml(detail.meta.map_version)}</span>` : ''}</div></div>`,
  )
  if (detail.meta?.prompt) parts.push(`<p class="ask-prompt">${escapeHtml(detail.meta.prompt)}</p>`)

  if (f) {
    const rows = [
      ['error_class', f.error_class],
      ['step', f.step],
      ['hint', f.hint],
      ['selector', f.selector],
    ].filter(([, value]) => value)
    parts.push('<div class="ask-failure">')
    for (const [key, value] of rows) {
      parts.push(`<p><span class="k">${escapeHtml(key)}</span>${escapeHtml(value)}</p>`)
    }
    if (detail.screenshot_file) {
      const url = `/ask-evidence/${encodeURIComponent(detail.run_id)}/${encodeURIComponent(detail.screenshot_file)}`
      parts.push(
        `<a href="${url}" target="_blank" rel="noreferrer"><img class="ask-shot" src="${url}" alt="失败截图" loading="lazy" /></a>`,
      )
    }
    if (f.dom_excerpt) {
      parts.push(`<details><summary>DOM 摘要</summary><pre>${escapeHtml(f.dom_excerpt)}</pre></details>`)
    }
    parts.push('</div>')
  }

  if (detail.answer) parts.push(`<pre class="ask-answer">${escapeHtml(detail.answer)}</pre>`)
  else if (detail.status === 'ok') parts.push('<p class="muted">（答案正文缺失）</p>')

  box.innerHTML = parts.join('')
}

async function loadAskDetail(runId) {
  $('asks-sync').hidden = false
  $('asks-error').hidden = true
  try {
    const detail = await fetchJson(`/api/asks/${encodeURIComponent(runId)}`)
    state.askDetail = detail
    renderAskDetail()
  } catch (e) {
    $('asks-error').hidden = false
    $('asks-error').textContent = e.message || String(e)
  } finally {
    $('asks-sync').hidden = true
  }
}

async function reload() {
  $('sync').hidden = false
  $('error').hidden = true
  try {
    const [meta, data, askData] = await Promise.all([
      fetchJson('/api/meta'),
      fetchJson('/api/runs'),
      fetchJson('/api/asks'),
    ])
    state.meta = meta
    state.runs = data.runs || []
    state.asks = askData.asks || []
    $('output-path').textContent = meta.output_dir_display || meta.output_dir
    if (!$('prompt').value) $('prompt').value = meta.prompt_default || ''
    if (!state.selectedSites.length) {
      state.selectedSites = defaultSelectedSites(meta)
    } else {
      state.selectedSites = state.selectedSites.filter((s) => siteSupported(s, state.mode).ok)
    }
    if (!state.activeDir || !state.runs.some((r) => r.dir === state.activeDir)) {
      state.activeDir = state.runs[0]?.dir ?? null
    }
    if (!state.activeRunId || !state.asks.some((a) => a.run_id === state.activeRunId)) {
      state.activeRunId = state.asks[0]?.run_id ?? null
      state.askDetail = null
    }
    renderModes()
    renderSites()
    renderRail()
    renderMasonry()
    renderAskRail()
    if (state.activeRunId) void loadAskDetail(state.activeRunId)
    else renderAskDetail()
  } catch (e) {
    $('error').hidden = false
    $('error').textContent = e.message || String(e)
  } finally {
    $('sync').hidden = true
  }
}

$('btn-refresh').addEventListener('click', () => void reload())
void reload()
setInterval(() => void reload(), 8000)
