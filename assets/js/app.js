/* LocalLink client */
(() => {
  'use strict';

  const LL = window.LL || {};
  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    const u = ['KB','MB','GB','TB'];
    let i = -1, v = n;
    do { v /= 1024; i++; } while (v >= 1024 && i < u.length - 1);
    return (v >= 10 ? v.toFixed(1) : v.toFixed(2)) + ' ' + u[i];
  }
  function fmtDate(utcStr) {
    if (!utcStr) return '—';
    const d = new Date(utcStr.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return utcStr;
    return d.toLocaleString([], {year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  }
  function fmtDuration(sec) {
    if (sec == null) return '—';
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + 's';
    const m = Math.floor(sec/60), s = sec%60;
    if (m < 60) return m + 'm ' + s + 's';
    const h = Math.floor(m/60); return h + 'h ' + (m%60) + 'm';
  }
  function toast(msg, type='') {
    const wrap = $('#toastWrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => { el.style.opacity='0'; el.style.transition='opacity .2s'; setTimeout(()=>el.remove(), 220); }, 3200);
  }
  function uid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
      const r = Math.random()*16|0; return (c==='x'?r:(r&0x3|0x8)).toString(16);
    });
  }

  async function api(url, opts={}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: { 'Accept': 'application/json', ...(opts.body ? {'Content-Type':'application/json'} : {}), ...(opts.headers||{}) },
      ...opts,
    });
    const data = await res.json().catch(() => ({ok:false,error:'Invalid server response'}));
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || ('Request failed ('+res.status+')'));
      err.status = res.status; err.data = data; throw err;
    }
    return data;
  }
  function get(url) { return api(url); }
  function post(url, body) { return api(url, {method:'POST', body: JSON.stringify(body||{})}); }

  /* Theme */
  function initTheme() {
    const saved = localStorage.getItem('ll_theme');
    const preferDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (preferDark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#111113' : '#f5f5f7');
  }
  function toggleTheme() {
    const cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    const next = cur === 'dark' ? 'light' : 'dark';
    localStorage.setItem('ll_theme', next);
    initTheme();
  }

  /* Device identity */
  function getDeviceUUID() {
    let id = localStorage.getItem('ll_device_uuid');
    if (!id) { id = uid(); localStorage.setItem('ll_device_uuid', id); }
    return id;
  }
  function detectDevice() {
    const ua = navigator.userAgent;
    let type = 'desktop';
    if (/tablet|ipad/i.test(ua)) type = 'tablet';
    else if (/mobile|android|iphone|ipod/i.test(ua)) type = 'mobile';
    let browser = 'Browser';
    if (/edg\//i.test(ua)) browser = 'Edge';
    else if (/chrome\//i.test(ua) && !/edg\//i.test(ua)) browser = 'Chrome';
    else if (/safari\//i.test(ua) && !/chrome\//i.test(ua)) browser = 'Safari';
    else if (/firefox\//i.test(ua)) browser = 'Firefox';
    const defName = (type === 'mobile' ? 'My Phone' : type === 'tablet' ? 'My Tablet' : 'My Computer');
    const name = localStorage.getItem('ll_device_name') || defName;
    return { device_uuid: getDeviceUUID(), device_name: name, device_type: type, browser };
  }
  function deviceIconSvg(type) {
    if (type === 'mobile') return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="7" y="3" width="10" height="18" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M10 17h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
    if (type === 'tablet') return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="18" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M10 17h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="12" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M8 20h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  }

  /* ---------- LOCAL HISTORY ---------- */
  const HISTORY_KEY = 'll_history_v1';
  function loadHistoryStore() {
    try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; }
  }
  function saveHistoryStore(items) {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 500)));
  }
  function addHistoryEntry(entry) {
    const items = loadHistoryStore();
    items.unshift(entry);
    saveHistoryStore(items);
  }
  function updateHistoryEntry(transferUuid, patch) {
    const items = loadHistoryStore();
    const i = items.findIndex(x => x.transfer_uuid === transferUuid);
    if (i >= 0) { items[i] = { ...items[i], ...patch }; saveHistoryStore(items); }
  }
  function clearHistoryStore() { localStorage.removeItem(HISTORY_KEY); }
  /* ---------- APP ---------- */
  const state = {
    device: null,
    devices: [],
    selectedRecipient: null,
    files: [], // {file, name, size, type, path}
    outgoing: null,
    incoming: null,
    incomingRequests: [],
    pollTimer: null,
    deviceTimer: null,
    lastSignalId: 0,
    history: { direction: 'all', page: 1, perPage: 10, status:'', q:'', from:'', to:'' },
  };

  function setNet(label, kind='neutral') {
    const dot = $('#networkDot'); const txt = $('#networkLabel');
    if (txt) txt.textContent = label;
    if (dot) dot.className = 'dot ' + (kind==='green'?'dot-green':kind==='amber'?'dot-amber':kind==='red'?'dot-red':kind==='blue'?'dot-blue':'dot-neutral');
  }

  function showPage(name) {
    $$('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
    $$('.nav-item[data-page]').forEach(n => n.classList.toggle('active', n.dataset.page === name));
    const titles = {dashboard:['Overview','Dashboard'], send:['Transfer','Send files'], receive:['Transfer','Receive files'], history:['Records','Transfer history']};
    const t = titles[name] || ['','LocalLink'];
    $('#pageEyebrow').textContent = t[0]; $('#pageTitle').textContent = t[1];
    if (name === 'history') loadHistory();
    if (name === 'dashboard') { loadDashboard(); loadDevices(); }
    if (name === 'send' || name === 'receive') loadDevices();
  }

  function statusBadge(status) {
    const map = {
      completed: ['Completed','badge-green'], failed:['Failed','badge-red'], cancelled:['Cancelled','badge-red'],
      rejected:['Rejected','badge-red'], pending:['Pending','badge-amber'], accepted:['Accepted','badge-blue'],
      connecting:['Connecting','badge-blue'], transferring:['Transferring','badge-blue'], expired:['Expired','badge-gray'],
    };
    const m = map[status] || [status,'badge-gray'];
    return `<span class="badge ${m[1]}">${esc(m[0])}</span>`;
  }

  async function registerDevice() {
    const d = detectDevice();
    const res = await post('api/devices.php?action=register', d);
    state.device = { ...d, ...res.device };
    localStorage.setItem('ll_device_name', state.device.device_name);
    renderThisDevice();
  }

  function renderThisDevice() {
    const d = state.device; if (!d) return;
    const icon = deviceIconSvg(d.device_type);
    $('#thisDeviceIcon').innerHTML = icon;
    $('#thisDeviceName').textContent = d.device_name;
    $('#thisDeviceSub').textContent = d.browser + ' · ' + d.device_type;
    $('#receiveDeviceIcon').innerHTML = icon.replace('width="20" height="20"', 'width="26" height="26"');
    $('#receiveDeviceName').textContent = d.device_name;
    $('#receiveDeviceMeta').textContent = d.browser + ' · ' + d.device_type + ' · Registered on this account';
    const nameInput = $('#deviceNameInput');
    if (nameInput && document.activeElement !== nameInput) nameInput.value = d.device_name;
  }

  async function loadDevices() {
    if (!state.device) return;
    try {
      const res = await get(`api/devices.php?action=list&exclude=${encodeURIComponent(state.device.device_uuid)}`);
      state.devices = res.devices || [];
      renderDevices();
    } catch (e) { /* silent on poll */ }
  }

  function renderDevices() {
    const list = state.devices;
    const dash = $('#dashboardDevices');
    if (dash) {
      if (!list.length) dash.innerHTML = '<div class="empty-inline">No other devices found. Open LocalLink on another device and sign in with the same account.</div>';
      else dash.innerHTML = list.map(d => deviceCardHtml(d, true)).join('');
    }
    const sel = $('#sendDeviceList');
    if (sel) {
      if (!list.length) sel.innerHTML = '<div class="empty-inline">No other devices available. Open this site on another device on the same Wi-Fi and sign in.</div>';
      else sel.innerHTML = list.map(d => deviceSelectHtml(d)).join('');
      $$('.device-select', sel).forEach(btn => btn.addEventListener('click', () => {
        if (btn.disabled) return;
        state.selectedRecipient = btn.dataset.uuid;
        $$('.device-select', sel).forEach(b => b.classList.toggle('selected', b.dataset.uuid === state.selectedRecipient));
        renderSelectedRecipient();
        syncSendButton();
      }));
      // preserve selection
      if (state.selectedRecipient) {
        const btn = $(`.device-select[data-uuid="${CSS.escape(state.selectedRecipient)}"]`, sel);
        if (btn) btn.classList.add('selected'); else state.selectedRecipient = null;
      }
      renderSelectedRecipient();
    }
  }

  function deviceCardHtml(d, showAction) {
    const status = d.status === 'online' ? ['Online','dot-green'] : d.status === 'idle' ? ['Idle','dot-amber'] : ['Offline','dot-neutral'];
    return `<div class="device-card">
      <div class="device-card-top">
        <div class="device-icon">${deviceIconSvg(d.device_type)}</div>
        <div style="min-width:0">
          <p class="device-card-name">${esc(d.device_name)}</p>
          <p class="device-card-meta">${esc(d.browser)} · ${esc(d.device_type)}</p>
        </div>
      </div>
      <div class="device-card-foot">
        <span class="status-pill"><span class="dot ${status[1]}"></span>${status[0]}</span>
        ${showAction && d.status !== 'offline' ? `<button class="btn btn-ghost btn-sm" data-send-to="${esc(d.device_uuid)}">Send</button>` : ''}
      </div>
    </div>`;
  }

  function deviceSelectHtml(d) {
    const off = d.status === 'offline';
    const status = d.status === 'online' ? ['Online','dot-green'] : d.status === 'idle' ? ['Idle','dot-amber'] : ['Offline','dot-neutral'];
    return `<button class="device-select" data-uuid="${esc(d.device_uuid)}" ${off?'disabled':''}>
      <div class="device-icon">${deviceIconSvg(d.device_type)}</div>
      <div class="device-select-main">
        <p class="device-select-name">${esc(d.device_name)}</p>
        <p class="device-select-meta">${esc(d.browser)} · ${esc(d.device_type)}</p>
      </div>
      <span class="status-pill"><span class="dot ${status[1]}"></span>${status[0]}</span>
    </button>`;
  }

  function renderSelectedRecipient() {
    const wrap = $('#selectedReceiver');
    const card = $('#selectedReceiverCard');
    const d = state.devices.find(x => x.device_uuid === state.selectedRecipient);
    if (!d) { wrap.hidden = true; card.innerHTML=''; return; }
    wrap.hidden = false;
    card.innerHTML = `<strong>${esc(d.device_name)}</strong> <span style="color:var(--text-muted)">· ${esc(d.browser)} · ${esc(d.device_type)}</span>`;
  }
  /* ---------- FILE PICKING ---------- */
  function addFiles(fileList) {
    const arr = Array.from(fileList || []);
    for (const f of arr) {
      const path = f.webkitRelativePath || f.name;
      // avoid exact duplicates
      if (state.files.some(x => x.path === path && x.size === f.size && x.name === f.name)) continue;
      state.files.push({ file: f, name: f.name, size: f.size, type: f.type || 'application/octet-stream', path });
    }
    renderFiles();
    syncSendButton();
  }
  function renderFiles() {
    const list = $('#fileList');
    const summary = $('#fileListSummary');
    const clear = $('#clearFilesBtn');
    const total = state.files.reduce((a,b)=>a+b.size,0);
    summary.textContent = state.files.length ? `${state.files.length} file${state.files.length===1?'':'s'} · ${fmtBytes(total)}` : 'No files selected';
    clear.hidden = state.files.length === 0;
    if (!state.files.length) { list.innerHTML = ''; return; }
    list.innerHTML = state.files.map((f, i) => `
      <div class="file-row">
        <div class="file-row-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/><path d="M14 3v5h5" stroke="currentColor" stroke-width="1.5"/></svg></div>
        <div class="file-row-main">
          <p class="file-row-name" title="${esc(f.path)}">${esc(f.name)}</p>
          <p class="file-row-meta">${esc(f.type || 'file')}${f.path !== f.name ? ' · '+esc(f.path) : ''}</p>
        </div>
        <span class="file-row-size">${fmtBytes(f.size)}</span>
        <button class="file-remove" data-remove-file="${i}" aria-label="Remove file" title="Remove"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
      </div>`).join('');
    $$('[data-remove-file]', list).forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.removeFile);
      state.files.splice(idx, 1);
      renderFiles(); syncSendButton();
    }));
  }
  function syncSendButton() {
    const btn = $('#sendRequestBtn');
    if (!btn) return;
    const activeOutgoing = state.outgoing && ['pending','accepted','connecting','transferring'].includes(state.outgoing.status);
    const ok = state.files.length > 0 && !!state.selectedRecipient && !activeOutgoing;
    btn.disabled = !ok;
    btn.textContent = activeOutgoing ? 'Transfer in progress…' : 'Send transfer request';
  }

  /* ---------- DASHBOARD ---------- */
  async function loadDashboard() {
    const items = loadHistoryStore();
    const sent = items.filter(t => t.direction === 'sent' && t.status === 'completed');
    const received = items.filter(t => t.direction === 'received' && t.status === 'completed');
    const sentBytes = sent.reduce((a,b)=>a + Number(b.total_size||0), 0);
    const receivedBytes = received.reduce((a,b)=>a + Number(b.total_size||0), 0);
    const active = (state.outgoing && ['pending','accepted','connecting','transferring'].includes(state.outgoing.status) ? 1 : 0)
      + (state.incoming && ['pending','accepted','connecting','transferring'].includes(state.incoming.status) ? 1 : 0)
      + state.incomingRequests.length;
    $('#statSent').textContent = String(sent.length);
    $('#statReceived').textContent = String(received.length);
    $('#statSentBytes').textContent = fmtBytes(sentBytes) + ' transferred';
    $('#statReceivedBytes').textContent = fmtBytes(receivedBytes) + ' transferred';
    $('#statVolume').textContent = fmtBytes(sentBytes + receivedBytes);
    $('#statActive').textContent = String(active);
    renderRecent(items.slice(0, 8));
  }

  function renderRecent(items) {
    const wrap = $('#recentList');
    if (!items.length) { wrap.innerHTML = '<div class="empty-inline">No transfers yet. Send a file to get started.</div>'; return; }
    wrap.innerHTML = items.map(t => {
      const name = t.first_file_name || 'Transfer';
      const more = (Number(t.file_count) > 1) ? ` +${Number(t.file_count)-1} more` : '';
      const who = t.direction === 'sent' ? `To ${esc(t.peer_name || 'device')}` : `From ${esc(t.peer_name || 'device')}`;
      return `<div class="recent-item">
        <div class="recent-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/></svg></div>
        <div class="recent-main">
          <p class="recent-title">${esc(name)}${more}</p>
          <p class="recent-sub">${who} · ${fmtBytes(t.total_size)}</p>
        </div>
        <div class="recent-side">${statusBadge(t.status)}</div>
      </div>`;
    }).join('');
  }
  /* ---------- WEBRTC / TRANSFER CORE ---------- */
  const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }], iceCandidatePoolSize: 2 };
  const CHUNK = 64 * 1024; // 64KB
  const BUF_LOW = 512 * 1024;

  function isRelayCandidate(cand) {
    if (!cand) return false;
    const s = typeof cand === 'string' ? cand : (cand.candidate || '');
    return /\btyp\s+relay\b/i.test(s);
  }
  function isHostOrSrflxPair(pair) {
    if (!pair) return false;
    const a = (pair.local && pair.local.candidateType) || '';
    const b = (pair.remote && pair.remote.candidateType) || '';
    // allow host/srflx/prflx (direct-ish). reject relay.
    return a !== 'relay' && b !== 'relay';
  }

  async function getSelectedPair(pc) {
    try {
      const stats = await pc.getStats();
      let selected = null;
      stats.forEach(report => {
        if (report.type === 'transport' && report.selectedCandidatePairId) {
          selected = stats.get(report.selectedCandidatePairId) || selected;
        }
        // chrome fallback
        if (report.type === 'candidate-pair' && (report.selected || report.nominated) && report.state === 'succeeded') {
          selected = report;
        }
      });
      if (!selected) return null;
      // resolve candidate types
      let localType = '', remoteType = '';
      stats.forEach(report => {
        if (report.type === 'local-candidate' && selected.localCandidateId === report.id) localType = report.candidateType || '';
        if (report.type === 'remote-candidate' && selected.remoteCandidateId === report.id) remoteType = report.candidateType || '';
        // fallback ids used by some browsers
        if (report.type === 'local-candidate' && selected.localCandidateId === report.id) localType = report.candidateType;
      });
      // Some browsers expose candidate pair with local/remote ids; normalize
      if (!localType || !remoteType) {
        stats.forEach(report => {
          if (report.type === 'local-candidate' && report.id === selected.localCandidateId) localType = report.candidateType || localType;
          if (report.type === 'remote-candidate' && report.id === selected.remoteCandidateId) remoteType = report.candidateType || remoteType;
        });
      }
      return { local: { candidateType: localType }, remote: { candidateType: remoteType }, raw: selected };
    } catch (e) { return null; }
  }

  async function verifyDirectConnection(pc) {
    // wait briefly for stats to settle
    for (let i = 0; i < 10; i++) {
      const pair = await getSelectedPair(pc);
      if (pair && (pair.local.candidateType || pair.remote.candidateType)) {
        if (!isHostOrSrflxPair(pair)) {
          return { ok:false, reason:`Relay connection detected (${pair.local.candidateType || 'unknown'} ↔ ${pair.remote.candidateType || 'unknown'}). Transfer blocked because file data must not pass through servers.` };
        }
        return { ok:true, pair };
      }
      await sleep(250);
    }
    // if unknown, be conservative but allow host-less srflx? require at least non-relay evidence
    // check any succeeded pair
    const stats = await pc.getStats();
    let anyRelay = false; let anySucceeded = false;
    stats.forEach(r => {
      if (r.type === 'candidate-pair' && r.state === 'succeeded') {
        anySucceeded = true;
        // try to read types
      }
      if (r.type === 'local-candidate' && r.candidateType === 'relay') anyRelay = true;
    });
    if (anyRelay) return { ok:false, reason:'Relay candidate detected. Transfer blocked.' };
    if (anySucceeded) return { ok:true, pair:null };
    return { ok:false, reason:'Could not verify a direct local connection. Transfer blocked.' };
  }

  function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }

  function makeTransferState(kind) {
    return {
      kind, // 'outgoing'|'incoming'
      transferUuid: null,
      peerName: '',
      peerDeviceUuid: '',
      status: 'pending',
      files: [],
      totalSize: 0,
      bytesDone: 0,
      fileIndex: 0,
      fileBytesDone: 0,
      startedAt: 0,
      speedBps: 0,
      lastSampleAt: 0,
      lastSampleBytes: 0,
      pc: null,
      dc: null,
      cancelled: false,
      logLines: [],
      verified: false,
    };
  }

  function tlog(t, msg) {
    const time = new Date().toLocaleTimeString();
    t.logLines.push(`[${time}] ${msg}`);
    if (t.logLines.length > 80) t.logLines.shift();
    renderTransferLive();
  }
  async function sendSignal(type, transferUuid, payload) {
    await post('api/signals.php?action=send', {
      device_uuid: state.device.device_uuid,
      transfer_uuid: transferUuid,
      type,
      payload,
    });
  }

  async function pollSignalsOnce() {
    if (!state.device) return;
    try {
      const url = `api/signals.php?action=poll&device_uuid=${encodeURIComponent(state.device.device_uuid)}&after_id=${state.lastSignalId}`;
      const res = await get(url);
      const signals = res.signals || [];
      for (const sig of signals) {
        state.lastSignalId = Math.max(state.lastSignalId, sig.id || 0);
        await handleSignal(sig);
      }
    } catch (e) {
      // keep quiet; next poll retries
    }
  }

  async function handleSignal(sig) {
    const { type, payload, transfer_uuid } = sig;
    if (type === 'transfer_request') {
      await onIncomingRequest(payload, transfer_uuid);
      return;
    }
    if (type === 'transfer_response') {
      await onTransferResponse(payload, transfer_uuid);
      return;
    }
    if (type === 'transfer_status') {
      onRemoteStatus(payload, transfer_uuid);
      return;
    }
    // WebRTC signaling for active transfer
    const t = getTransferByUuid(transfer_uuid);
    if (!t) return;
    if (type === 'offer') await onOffer(t, payload);
    else if (type === 'answer') await onAnswer(t, payload);
    else if (type === 'ice') await onRemoteIce(t, payload);
    else if (type === 'ice_done') { /* noop */ }
    else if (type === 'cancel') await onRemoteCancel(t, payload);
    else if (type === 'error') onRemoteError(t, payload);
  }

  function getTransferByUuid(uuid) {
    if (state.outgoing && state.outgoing.transferUuid === uuid) return state.outgoing;
    if (state.incoming && state.incoming.transferUuid === uuid) return state.incoming;
    return null;
  }

  /* ---------- OUTGOING FLOW ---------- */
  async function startSendRequest() {
    if (!state.device || !state.selectedRecipient || !state.files.length || state.outgoing) return;
    const recipient = state.devices.find(d => d.device_uuid === state.selectedRecipient);
    if (!recipient) { toast('Select a recipient device.', 'error'); return; }
    const btn = $('#sendRequestBtn');
    btn.disabled = true;
    try {
      const filesMeta = state.files.map(f => ({name:f.name, size:f.size, type:f.type, path:f.path}));
      const res = await post('api/transfers.php?action=create', {
        sender_device_uuid: state.device.device_uuid,
        receiver_device_uuid: recipient.device_uuid,
        files: filesMeta,
      });
      const t = makeTransferState('outgoing');
      t.transferUuid = res.transfer.transfer_uuid;
      t.peerName = recipient.device_name;
      t.peerDeviceUuid = recipient.device_uuid;
      t.status = 'pending';
      t.files = state.files.map(x => ({...x}));
      t.totalSize = t.files.reduce((a,b)=>a+b.size,0);
      t.pairingToken = res.transfer.pairing_token || '';
      t.logLines = [];
      state.outgoing = t;
      tlog(t, `Request sent to ${recipient.device_name}. Waiting for approval…`);
      if (t.pairingToken) tlog(t, `Transfer code (alt pairing): ${t.pairingToken}`);
      addHistoryEntry({
        transfer_uuid: t.transferUuid,
        direction: 'sent',
        peer_name: t.peerName,
        first_file_name: t.files[0]?.name || 'Transfer',
        file_count: t.files.length,
        total_size: t.totalSize,
        status: 'pending',
        created_at: new Date().toISOString(),
        completed_at: null,
        duration_seconds: null,
        method: 'Direct Local Wi-Fi',
        files: t.files.map(f => ({name:f.name,size:f.size,type:f.type,path:f.path})),
        failure_reason: null,
      });
      setNet('Waiting for approval', 'amber');
      renderTransferLive();
      syncSendButton();
      toast('Transfer request sent.');
      loadDashboard();
    } catch (e) {
      toast(e.message, 'error');
      btn.disabled = false;
    }
  }

  async function onTransferResponse(payload, transferUuid) {
    const t = state.outgoing;
    if (!t || t.transferUuid !== transferUuid) return;
    if (payload.decision === 'reject') {
      t.status = 'rejected';
      tlog(t, 'Receiver rejected the transfer.');
      setNet('Transfer rejected', 'red');
      updateHistoryEntry(t.transferUuid, { status:'rejected', completed_at: new Date().toISOString(), failure_reason:'Rejected by receiver' });
      renderTransferLive();
      syncSendButton();
      loadDashboard(); loadHistory();
      return;
    }
    if (payload.decision === 'accept') {
      t.status = 'connecting';
      updateHistoryEntry(t.transferUuid, { status:'connecting' });
      tlog(t, 'Receiver accepted. Creating direct local connection…');
      setNet('Connecting locally…', 'amber');
      renderTransferLive();
      try {
        await beginSenderConnection(t);
      } catch (e) {
        await failOutgoing(t, e.message || 'Connection failed.');
      }
    }
  }

  async function beginSenderConnection(t) {
    t.pc = new RTCPeerConnection(RTC_CFG);
    t.dc = t.pc.createDataChannel('locallink', { ordered: true });
    wireDataChannelSender(t);
    wirePeerConnection(t, async () => {
      // on connected
    });

    t.pc.onicecandidate = async (ev) => {
      if (ev.candidate) {
        if (isRelayCandidate(ev.candidate.candidate)) {
          tlog(t, 'Blocked relay ICE candidate (server relay not allowed).');
          return; // do not send relay candidates
        }
        try { await sendSignal('ice', t.transferUuid, { candidate: ev.candidate.toJSON() }); } catch (_) {}
      } else {
        try { await sendSignal('ice_done', t.transferUuid, { done: true }); } catch (_) {}
      }
    };

    const offer = await t.pc.createOffer();
    await t.pc.setLocalDescription(offer);
    await sendSignal('offer', t.transferUuid, { sdp: t.pc.localDescription.toJSON() });
    tlog(t, 'Offer sent. Waiting for receiver…');
    // timeout
    t.connectTimeout = setTimeout(async () => {
      if (t.status === 'connecting' && !t.verified) {
        await failOutgoing(t, 'Could not establish a direct local Wi-Fi/WebRTC connection. Make sure both devices are on the same network. Server relay is disabled, so file data was not sent through the server.');
      }
    }, 20000);
  }

  function wirePeerConnection(t, onConnected) {
    t.pc.onconnectionstatechange = async () => {
      const s = t.pc.connectionState;
      tlog(t, `Connection state: ${s}`);
      if (s === 'connected') {
        const v = await verifyDirectConnection(t.pc);
        if (!v.ok) {
          await failOutgoing(t, v.reason);
          return;
        }
        t.verified = true;
        tlog(t, 'Direct local connection verified (no relay).');
        setNet('Connected locally', 'green');
        if (onConnected) onConnected();
      } else if (s === 'failed' || s === 'disconnected') {
        if (!t.cancelled && t.status !== 'completed' && t.status !== 'failed') {
          // give brief grace for transient disconnect
          setTimeout(async () => {
            if (t.pc && (t.pc.connectionState === 'failed' || t.pc.connectionState === 'disconnected') && t.status !== 'completed') {
              await failOutgoing(t, 'Direct connection lost before transfer completed.');
            }
          }, 3000);
        }
      }
    };
  }
  /* ---------- SENDER DATA CHANNEL ---------- */
  function wireDataChannelSender(t) {
    const dc = t.dc;
    dc.binaryType = 'arraybuffer';
    dc.onopen = async () => {
      tlog(t, 'Data channel open. Verifying direct path…');
      // wait for pc connected + verified
      await waitForVerified(t);
      if (t.cancelled || t.status === 'failed') return;
      try {
        await sendTransferMeta(t);
      } catch (e) {
        await failOutgoing(t, e.message || 'Failed to start transfer.');
      }
    };
    dc.onclose = () => { if (!t.cancelled && t.status === 'transferring') tlog(t, 'Data channel closed.'); };
    dc.onerror = () => { tlog(t, 'Data channel error.'); };
    dc.onmessage = async (ev) => {
      try {
        const msg = typeof ev.data === 'string' ? JSON.parse(ev.data) : null;
        if (!msg) return;
        if (msg.type === 'receiver-ready') {
          tlog(t, 'Receiver ready. Starting file transfer…');
          t.status = 'transferring';
          t.startedAt = Date.now();
          t.lastSampleAt = Date.now();
          t.lastSampleBytes = 0;
          await postStatus(t, 'transferring');
          updateHistoryEntry(t.transferUuid, { status: 'transferring' });
          setNet('Transferring locally', 'blue');
          renderTransferLive();
          sendFiles(t).catch(async (e) => { await failOutgoing(t, e.message || 'Send failed.'); });
        } else if (msg.type === 'file-ack') {
          // optional
        } else if (msg.type === 'all-received') {
          await completeOutgoing(t);
        } else if (msg.type === 'cancel') {
          await failOutgoing(t, 'Receiver cancelled the transfer.', 'cancelled');
        } else if (msg.type === 'error') {
          await failOutgoing(t, msg.reason || 'Receiver reported an error.');
        }
      } catch (_) {}
    };
  }

  async function waitForVerified(t) {
    for (let i=0;i<80;i++) {
      if (t.cancelled) return;
      if (t.verified && t.pc && t.pc.connectionState === 'connected') return;
      await sleep(250);
    }
    if (!t.verified) throw new Error('Direct local connection was not verified in time.');
  }

  async function sendTransferMeta(t) {
    const meta = {
      type: 'meta',
      transferUuid: t.transferUuid,
      totalSize: t.totalSize,
      files: t.files.map((f, i) => ({ id: i, name: f.name, size: f.size, type: f.type, path: f.path })),
    };
    t.dc.send(JSON.stringify(meta));
    tlog(t, `Sent transfer metadata (${t.files.length} file${t.files.length===1?'':'s'}, ${fmtBytes(t.totalSize)}).`);
    await postStatus(t, 'connecting');
  }

  async function sendFiles(t) {
    for (let i=0;i<t.files.length;i++) {
      if (t.cancelled) return;
      t.fileIndex = i;
      t.fileBytesDone = 0;
      const f = t.files[i];
      t.dc.send(JSON.stringify({type:'file-start', id:i, name:f.name, size:f.size, type:f.type, path:f.path}));
      tlog(t, `Sending: ${f.path || f.name}`);
      await sendOneFile(t, f);
      t.dc.send(JSON.stringify({type:'file-end', id:i}));
    }
    t.dc.send(JSON.stringify({type:'all-done'}));
    tlog(t, 'All bytes sent. Waiting for receiver confirmation…');
  }

  async function sendOneFile(t, f) {
    const file = f.file;
    let offset = 0;
    while (offset < file.size) {
      if (t.cancelled) throw new Error('Transfer cancelled.');
      if (!t.dc || t.dc.readyState !== 'open') throw new Error('Connection closed.');
      if (t.dc.bufferedAmount > BUF_LOW) {
        await waitForBuffer(t.dc);
        continue;
      }
      const end = Math.min(offset + CHUNK, file.size);
      const buf = await file.slice(offset, end).arrayBuffer();
      t.dc.send(buf);
      offset = end;
      t.fileBytesDone = offset;
      t.bytesDone = t.files.slice(0, t.fileIndex).reduce((a,x)=>a+x.size,0) + offset;
      updateSpeed(t);
      renderTransferLive();
    }
    // zero-byte file
    if (file.size === 0) {
      t.fileBytesDone = 0;
      t.bytesDone = t.files.slice(0, t.fileIndex+1).reduce((a,x)=>a+x.size,0);
      updateSpeed(t);
      renderTransferLive();
    }
  }

  function waitForBuffer(dc) {
    return new Promise((resolve) => {
      dc.bufferedAmountLowThreshold = BUF_LOW;
      const onlow = () => { dc.removeEventListener('bufferedamountlow', onlow); resolve(); };
      dc.addEventListener('bufferedamountlow', onlow);
      // fallback
      setTimeout(() => { dc.removeEventListener('bufferedamountlow', onlow); resolve(); }, 300);
    });
  }

  function updateSpeed(t) {
    const now = Date.now();
    if (!t.lastSampleAt) { t.lastSampleAt = now; t.lastSampleBytes = t.bytesDone; return; }
    const dt = (now - t.lastSampleAt) / 1000;
    if (dt >= 0.5) {
      t.speedBps = (t.bytesDone - t.lastSampleBytes) / dt;
      t.lastSampleAt = now;
      t.lastSampleBytes = t.bytesDone;
    }
  }

  async function postStatus(t, status, reason) {
    try {
      await post('api/transfers.php?action=status', {
        transfer_uuid: t.transferUuid,
        status,
        device_uuid: state.device.device_uuid,
        reason: reason || '',
      });
    } catch (_) {}
  }
  /* ---------- RECEIVER FLOW ---------- */
  async function onIncomingRequest(payload, transferUuid) {
    // avoid duplicate
    if (state.incomingRequests.some(r => r.transfer_uuid === transferUuid)) return;
    if (state.incoming && state.incoming.transferUuid === transferUuid) return;
    state.incomingRequests.push({
      transfer_uuid: transferUuid,
      from: payload.from || {},
      files: payload.files || [],
      total_size: payload.total_size || 0,
      file_count: payload.file_count || (payload.files||[]).length,
      received_at: new Date().toISOString(),
    });
    renderIncomingRequests();
    toast(`Incoming transfer from ${payload.from?.name || 'a device'}`);
    setReceiveConn('Request received', 'amber');
    loadDashboard();
  }

  function renderIncomingRequests() {
    const wrap = $('#incomingList');
    const badge = $('#receiveBadge');
    const n = state.incomingRequests.length;
    badge.hidden = n === 0;
    badge.textContent = String(n);
    if (!n) { wrap.innerHTML = '<div class="empty-inline">No incoming requests.</div>'; return; }
    wrap.innerHTML = state.incomingRequests.map(r => {
      const files = r.files || [];
      const preview = files.slice(0,4).map(f => `${esc(f.name)} (${fmtBytes(f.size)})`).join('<br>');
      const more = files.length > 4 ? `<br>+${files.length - 4} more` : '';
      return `<div class="request-card" data-req="${esc(r.transfer_uuid)}">
        <div class="request-top">
          <div class="device-icon">${deviceIconSvg(r.from.type || 'desktop')}</div>
          <div style="min-width:0">
            <p class="request-title">${esc(r.from.name || 'Device')} wants to send files</p>
            <p class="request-meta">${esc(r.from.browser || '')} · ${esc(r.from.type || '')}<br>${r.file_count} file${r.file_count===1?'':'s'} · ${fmtBytes(r.total_size)}</p>
          </div>
        </div>
        <div class="request-files">${preview || 'No file details'}${more}</div>
        <div class="request-actions">
          <button class="btn btn-primary btn-sm" data-accept="${esc(r.transfer_uuid)}">Accept</button>
          <button class="btn btn-secondary btn-sm" data-reject="${esc(r.transfer_uuid)}">Decline</button>
        </div>
      </div>`;
    }).join('');

    $$('[data-accept]', wrap).forEach(btn => btn.addEventListener('click', () => acceptRequest(btn.dataset.accept)));
    $$('[data-reject]', wrap).forEach(btn => btn.addEventListener('click', () => rejectRequest(btn.dataset.reject)));
  }

  function setReceiveConn(text, kind) {
    const pill = $('#receiveConnPill');
    if (!pill) return;
    const dotClass = kind==='green'?'dot-green':kind==='amber'?'dot-amber':kind==='red'?'dot-red':kind==='blue'?'dot-blue':'dot-neutral';
    pill.innerHTML = `<span class="dot ${dotClass}"></span>${esc(text)}`;
  }

  async function rejectRequest(transferUuid) {
    try {
      await post('api/transfers.php?action=respond', { transfer_uuid: transferUuid, decision: 'reject' });
      state.incomingRequests = state.incomingRequests.filter(r => r.transfer_uuid !== transferUuid);
      renderIncomingRequests();
      toast('Transfer declined.');
      loadDashboard();
    } catch (e) { toast(e.message, 'error'); }
  }

  async function acceptRequest(transferUuid) {
    const req = state.incomingRequests.find(r => r.transfer_uuid === transferUuid);
    if (!req) return;
    if (state.incoming) { toast('Another incoming transfer is already active.', 'error'); return; }

    // Ask for destination folder when supported (must be user gesture)
    let dirHandle = null;
    if (window.showDirectoryPicker) {
      try {
        dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      } catch (e) {
        // user cancelled picker -> cancel acceptance? ask to continue with downloads
        const cont = confirm('No folder selected. Continue and save each file as a download instead?');
        if (!cont) return;
        dirHandle = null;
      }
    } else {
      // fallback: downloads
      // no prompt needed
    }

    try {
      await post('api/transfers.php?action=respond', { transfer_uuid: transferUuid, decision: 'accept', device_uuid: state.device.device_uuid });
    } catch (e) { toast(e.message, 'error'); return; }

    state.incomingRequests = state.incomingRequests.filter(r => r.transfer_uuid !== transferUuid);
    renderIncomingRequests();

    const t = makeTransferState('incoming');
    t.transferUuid = transferUuid;
    t.peerName = req.from?.name || 'Sender';
    t.peerDeviceUuid = req.from?.device_uuid || '';
    t.status = 'connecting';
    t.filesMeta = req.files || [];
    t.totalSize = req.total_size || 0;
    t.dirHandle = dirHandle;
    t.incomingFiles = new Map(); // id -> {meta, receivedBytes, chunks:[], writable, handle}
    t.currentFileId = null;
    state.incoming = t;
    addHistoryEntry({
      transfer_uuid: t.transferUuid,
      direction: 'received',
      peer_name: t.peerName,
      first_file_name: (t.filesMeta[0]?.name) || 'Transfer',
      file_count: t.filesMeta.length,
      total_size: t.totalSize,
      status: 'connecting',
      created_at: new Date().toISOString(),
      completed_at: null,
      duration_seconds: null,
      method: 'Direct Local Wi-Fi',
      files: t.filesMeta.map(f => ({name:f.name,size:f.size,type:f.type,path:f.path})),
      failure_reason: null,
    });
    tlog(t, `Accepted transfer from ${t.peerName}. Waiting for direct local connection…`);
    setReceiveConn('Connecting…', 'amber');
    setNet('Connecting locally…', 'amber');
    renderTransferLive();
    loadDashboard();
  }

  async function onOffer(t, payload) {
    if (t.kind !== 'incoming') return;
    try {
      t.pc = new RTCPeerConnection(RTC_CFG);
      t.pc.ondatachannel = (ev) => {
        t.dc = ev.channel;
        wireDataChannelReceiver(t);
      };
      wirePeerConnection(t);
      t.pc.onicecandidate = async (ev) => {
        if (ev.candidate) {
          if (isRelayCandidate(ev.candidate.candidate)) { tlog(t, 'Blocked relay ICE candidate.'); return; }
          try { await sendSignal('ice', t.transferUuid, { candidate: ev.candidate.toJSON() }); } catch (_) {}
        } else {
          try { await sendSignal('ice_done', t.transferUuid, { done: true }); } catch (_) {}
        }
      };
      await t.pc.setRemoteDescription(payload.sdp);
      const answer = await t.pc.createAnswer();
      await t.pc.setLocalDescription(answer);
      await sendSignal('answer', t.transferUuid, { sdp: t.pc.localDescription.toJSON() });
      tlog(t, 'Answer sent. Establishing direct connection…');
      t.connectTimeout = setTimeout(async () => {
        if (t.status === 'connecting' && !t.verified) {
          await failIncoming(t, 'Could not establish a direct local connection. Ensure both devices are on the same Wi-Fi. Server relay is disabled.');
        }
      }, 20000);
    } catch (e) {
      await failIncoming(t, 'Failed to handle connection offer: ' + e.message);
    }
  }

  async function onAnswer(t, payload) {
    if (t.kind !== 'outgoing' || !t.pc) return;
    try {
      await t.pc.setRemoteDescription(payload.sdp);
      tlog(t, 'Receiver answer received.');
    } catch (e) {
      await failOutgoing(t, 'Failed to apply answer: ' + e.message);
    }
  }

  async function onRemoteIce(t, payload) {
    if (!t.pc || !payload.candidate) return;
    try {
      const cand = payload.candidate;
      if (isRelayCandidate(cand.candidate || cand)) { tlog(t, 'Ignored relay ICE candidate from peer.'); return; }
      await t.pc.addIceCandidate(cand);
    } catch (e) {
      // ignore late candidates
    }
  }
  /* ---------- RECEIVER DATA CHANNEL ---------- */
  function wireDataChannelReceiver(t) {
    const dc = t.dc;
    dc.binaryType = 'arraybuffer';
    dc.onopen = async () => {
      tlog(t, 'Data channel open. Verifying direct path…');
    };
    dc.onclose = () => { if (!t.cancelled && t.status === 'transferring') tlog(t, 'Data channel closed.'); };
    dc.onerror = () => tlog(t, 'Data channel error.');
    dc.onmessage = async (ev) => {
      try {
        if (typeof ev.data === 'string') {
          const msg = JSON.parse(ev.data);
          await handleReceiverControl(t, msg);
        } else {
          await handleReceiverChunk(t, ev.data);
        }
      } catch (e) {
        await failIncoming(t, e.message || 'Receive error.');
      }
    };
  }

  async function handleReceiverControl(t, msg) {
    if (msg.type === 'meta') {
      t.meta = msg;
      t.totalSize = msg.totalSize || t.totalSize;
      t.filesMeta = msg.files || t.filesMeta;
      // wait for verified direct connection
      await waitForVerified(t);
      if (t.cancelled || t.status === 'failed') return;
      t.status = 'transferring';
      t.startedAt = Date.now();
      t.lastSampleAt = Date.now();
      t.lastSampleBytes = 0;
      await postStatus(t, 'transferring');
      setNet('Receiving locally', 'blue');
      setReceiveConn('Receiving…', 'blue');
      renderTransferLive();
      t.dc.send(JSON.stringify({type:'receiver-ready'}));
      tlog(t, 'Receiver ready. Accepting file bytes…');
      return;
    }
    if (msg.type === 'file-start') {
      t.currentFileId = msg.id;
      const entry = { meta: msg, receivedBytes: 0, chunks: [], writable: null, handle: null, name: msg.name, size: msg.size, type: msg.type, path: msg.path || msg.name };
      if (t.dirHandle) {
        const safePath = sanitizePath(msg.path || msg.name);
        entry.handle = await createFileHandle(t.dirHandle, safePath);
        entry.writable = await entry.handle.createWritable();
      }
      t.incomingFiles.set(msg.id, entry);
      t.fileIndex = msg.id;
      t.fileBytesDone = 0;
      tlog(t, `Receiving: ${msg.path || msg.name}`);
      renderTransferLive();
      return;
    }
    if (msg.type === 'file-end') {
      const entry = t.incomingFiles.get(msg.id);
      if (entry) {
        if (entry.writable) {
          await entry.writable.close();
          entry.writable = null;
        } else {
          // fallback: trigger download
          downloadBlob(entry.chunks, entry.name, entry.type);
          entry.chunks = [];
        }
      }
      t.currentFileId = null;
      return;
    }
    if (msg.type === 'all-done') {
      await completeIncoming(t);
      return;
    }
    if (msg.type === 'cancel') {
      await failIncoming(t, 'Sender cancelled the transfer.', 'cancelled');
    }
  }

  async function handleReceiverChunk(t, buf) {
    const id = t.currentFileId;
    if (id == null) return;
    const entry = t.incomingFiles.get(id);
    if (!entry) return;
    const chunk = buf instanceof ArrayBuffer ? buf : buf.buffer;
    if (entry.writable) {
      await entry.writable.write(new Uint8Array(chunk));
    } else {
      entry.chunks.push(chunk);
    }
    entry.receivedBytes += (chunk.byteLength || chunk.length || 0);
    t.fileBytesDone = entry.receivedBytes;
    // compute total bytes
    let done = 0;
    for (const [fid, e] of t.incomingFiles.entries()) done += e.receivedBytes || 0;
    t.bytesDone = done;
    updateSpeed(t);
    renderTransferLive();
  }

  function sanitizePath(path) {
    const parts = String(path || 'file').split(/[\\\/]+/).filter(Boolean);
    const safe = parts.map(p => p.replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/^\.+$/, '_').slice(0, 120) || 'file');
    return safe.length ? safe : ['file'];
  }

  async function createFileHandle(root, parts) {
    let dir = root;
    for (let i=0;i<parts.length-1;i++) {
      dir = await dir.getDirectoryHandle(parts[i], { create: true });
    }
    const name = parts[parts.length - 1] || 'file';
    return await dir.getFileHandle(name, { create: true });
  }

  function downloadBlob(chunks, name, type) {
    const blob = new Blob(chunks, { type: type || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name || 'download';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /* ---------- COMPLETION / FAILURE ---------- */
  async function completeOutgoing(t) {
    if (t.status === 'completed') return;
    t.status = 'completed';
    t.bytesDone = t.totalSize;
    t.speedBps = 0;
    tlog(t, 'Transfer completed. Receiver confirmed all files.');
    setNet('Transfer completed', 'green');
    try { t.dc && t.dc.readyState === 'open' && t.dc.send(JSON.stringify({type:'sender-confirmed'})); } catch(_){}
    await postStatus(t, 'completed');
    updateHistoryEntry(t.transferUuid, { status:'completed', completed_at:new Date().toISOString(), duration_seconds: t.startedAt ? Math.max(0, Math.round((Date.now()-t.startedAt)/1000)) : null });
    cleanupTransfer(t);
    renderTransferLive();
    syncSendButton();
    toast('Files sent successfully.', 'success');
    loadDashboard(); loadHistory();
  }

  async function completeIncoming(t) {
    if (t.status === 'completed') return;
    // close any open writable
    for (const [, entry] of t.incomingFiles.entries()) {
      if (entry.writable) { try { await entry.writable.close(); } catch(_){} entry.writable = null; }
      if (!t.dirHandle && entry.chunks && entry.chunks.length) {
        downloadBlob(entry.chunks, entry.name, entry.type);
        entry.chunks = [];
      }
    }
    t.status = 'completed';
    t.bytesDone = t.totalSize || t.bytesDone;
    tlog(t, 'All files received and saved locally.');
    setNet('Transfer completed', 'green');
    setReceiveConn('Completed', 'green');
    try { t.dc && t.dc.readyState === 'open' && t.dc.send(JSON.stringify({type:'all-received'})); } catch(_){}
    await postStatus(t, 'completed');
    updateHistoryEntry(t.transferUuid, { status:'completed', completed_at:new Date().toISOString(), duration_seconds: t.startedAt ? Math.max(0, Math.round((Date.now()-t.startedAt)/1000)) : null });
    cleanupTransfer(t);
    renderTransferLive();
    toast('Files received and saved on this device.', 'success');
    loadDashboard(); loadHistory();
  }

  async function failOutgoing(t, reason, status='failed') {
    if (!t || t.status === 'completed' || t.status === 'failed' || t.status === 'cancelled') return;
    t.status = status;
    tlog(t, 'Error: ' + reason);
    setNet(status === 'cancelled' ? 'Transfer cancelled' : 'Transfer failed', 'red');
    try { if (t.dc && t.dc.readyState === 'open') t.dc.send(JSON.stringify({type:'error', reason})); } catch(_){}
    try { await sendSignal('error', t.transferUuid, { reason }); } catch(_){}
    await postStatus(t, status, reason);
    updateHistoryEntry(t.transferUuid, { status, failure_reason: reason, completed_at:new Date().toISOString(), duration_seconds: t.startedAt ? Math.max(0, Math.round((Date.now()-t.startedAt)/1000)) : null });
    cleanupTransfer(t);
    renderTransferLive();
    syncSendButton();
    toast(reason, 'error');
    loadDashboard(); loadHistory();
  }

  async function failIncoming(t, reason, status='failed') {
    if (!t || t.status === 'completed' || t.status === 'failed' || t.status === 'cancelled') return;
    t.status = status;
    tlog(t, 'Error: ' + reason);
    setNet(status === 'cancelled' ? 'Transfer cancelled' : 'Transfer failed', 'red');
    setReceiveConn(status === 'cancelled' ? 'Cancelled' : 'Failed', 'red');
    try { if (t.dc && t.dc.readyState === 'open') t.dc.send(JSON.stringify({type:'error', reason})); } catch(_){}
    try { await sendSignal('error', t.transferUuid, { reason }); } catch(_){}
    await postStatus(t, status, reason);
    updateHistoryEntry(t.transferUuid, { status, failure_reason: reason, completed_at:new Date().toISOString(), duration_seconds: t.startedAt ? Math.max(0, Math.round((Date.now()-t.startedAt)/1000)) : null });
    cleanupTransfer(t);
    renderTransferLive();
    toast(reason, 'error');
    loadDashboard(); loadHistory();
  }

  function cleanupTransfer(t) {
    if (t.connectTimeout) { clearTimeout(t.connectTimeout); t.connectTimeout = null; }
    try { if (t.dc) { t.dc.onopen=t.dc.onclose=t.dc.onerror=t.dc.onmessage=null; t.dc.close(); } } catch(_){}
    try { if (t.pc) { t.pc.onicecandidate=null; t.pc.onconnectionstatechange=null; t.pc.ondatachannel=null; t.pc.close(); } } catch(_){}
  }

  async function cancelOutgoing() {
    const t = state.outgoing;
    if (!t) return;
    t.cancelled = true;
    t.status = 'cancelled';
    tlog(t, 'Cancelled by sender.');
    try { if (t.dc && t.dc.readyState === 'open') t.dc.send(JSON.stringify({type:'cancel'})); } catch(_){}
    try { await sendSignal('cancel', t.transferUuid, { reason: 'Cancelled by sender' }); } catch(_){}
    await postStatus(t, 'cancelled', 'Cancelled by sender');
    updateHistoryEntry(t.transferUuid, { status:'cancelled', failure_reason:'Cancelled by sender', completed_at:new Date().toISOString() });
    cleanupTransfer(t);
    setNet('Cancelled', 'red');
    renderTransferLive();
    syncSendButton();
    toast('Transfer cancelled.');
    loadDashboard(); loadHistory();
  }

  async function cancelIncoming() {
    const t = state.incoming;
    if (!t) return;
    t.cancelled = true;
    t.status = 'cancelled';
    tlog(t, 'Cancelled by receiver.');
    try { if (t.dc && t.dc.readyState === 'open') t.dc.send(JSON.stringify({type:'cancel'})); } catch(_){}
    try { await sendSignal('cancel', t.transferUuid, { reason: 'Cancelled by receiver' }); } catch(_){}
    await postStatus(t, 'cancelled', 'Cancelled by receiver');
    updateHistoryEntry(t.transferUuid, { status:'cancelled', failure_reason:'Cancelled by receiver', completed_at:new Date().toISOString() });
    cleanupTransfer(t);
    setNet('Cancelled', 'red');
    setReceiveConn('Cancelled', 'red');
    renderTransferLive();
    toast('Transfer cancelled.');
    loadDashboard(); loadHistory();
  }

  async function onRemoteCancel(t, payload) {
    const reason = payload?.reason || 'Cancelled by other device.';
    if (t.kind === 'outgoing') await failOutgoing(t, reason, 'cancelled');
    else await failIncoming(t, reason, 'cancelled');
  }
  function onRemoteError(t, payload) {
    const reason = payload?.reason || 'Transfer failed on other device.';
    if (t.kind === 'outgoing') failOutgoing(t, reason, 'failed');
    else failIncoming(t, reason, 'failed');
  }
  function onRemoteStatus(payload, transferUuid) {
    // informational; main flow uses explicit signals
    const t = getTransferByUuid(transferUuid);
    if (!t) { loadDashboard(); loadHistory(); return; }
    if (payload.status === 'cancelled') {
      if (t.kind === 'outgoing') failOutgoing(t, payload.reason || 'Cancelled.', 'cancelled');
      else failIncoming(t, payload.reason || 'Cancelled.', 'cancelled');
    }
  }
  /* ---------- RENDER TRANSFER PANELS ---------- */
  function renderTransferLive() {
    renderOutgoing();
    renderIncoming();
  }

  function renderOutgoing() {
    const t = state.outgoing;
    const body = $('#outgoingBody');
    const sub = $('#outgoingSub');
    const cancel = $('#cancelOutgoingBtn');
    if (!t) {
      sub.textContent = 'No active outgoing transfer.';
      cancel.hidden = true;
      body.className = 'transfer-live empty-inline';
      body.innerHTML = 'Pick files and a recipient to start.';
      return;
    }
    cancel.hidden = !(['pending','accepted','connecting','transferring'].includes(t.status));
    sub.textContent = `To ${t.peerName} · ${statusText(t.status)}`;
    body.className = 'transfer-live';
    body.innerHTML = transferCardHtml(t);
  }

  function renderIncoming() {
    const t = state.incoming;
    const body = $('#incomingBody');
    const sub = $('#incomingSub');
    const cancel = $('#cancelIncomingBtn');
    if (!t) {
      sub.textContent = 'No active incoming transfer.';
      cancel.hidden = true;
      body.className = 'transfer-live empty-inline';
      body.innerHTML = 'Accepted transfers appear here.';
      return;
    }
    cancel.hidden = !(['pending','accepted','connecting','transferring'].includes(t.status));
    sub.textContent = `From ${t.peerName} · ${statusText(t.status)}`;
    body.className = 'transfer-live';
    body.innerHTML = transferCardHtml(t);
  }

  function statusText(s) {
    return ({pending:'Waiting for approval',accepted:'Accepted',connecting:'Connecting locally',transferring:'Transferring',completed:'Completed',failed:'Failed',cancelled:'Cancelled',rejected:'Rejected'}[s] || s);
  }

  function transferCardHtml(t) {
    const pct = t.totalSize > 0 ? Math.min(100, (t.bytesDone / t.totalSize) * 100) : (t.status==='completed'?100:0);
    const speed = t.status === 'transferring' ? fmtBytes(t.speedBps) + '/s' : '—';
    const eta = (t.status === 'transferring' && t.speedBps > 0) ? fmtDuration((t.totalSize - t.bytesDone) / t.speedBps) : '—';
    const filesCount = t.files ? t.files.length : (t.filesMeta ? t.filesMeta.length : 0);
    const current = (t.files && t.files[t.fileIndex]) ? (t.files[t.fileIndex].path || t.files[t.fileIndex].name) : (t.filesMeta && t.filesMeta[t.fileIndex] ? (t.filesMeta[t.fileIndex].path || t.filesMeta[t.fileIndex].name) : '—');
    const log = (t.logLines || []).slice(-6).join('\n');
    const code = t.pairingToken ? `<div class="mini-stat" style="grid-column:1/-1"><span class="mini-stat-label">Transfer code (alternative pairing reference)</span><span class="mini-stat-value" style="font-family:var(--mono);font-size:.78rem;word-break:break-all">${esc(t.pairingToken)}</span><div style="margin-top:8px;font-size:.74rem;color:var(--text-muted)">Transfer ID: <span style="font-family:var(--mono)">${esc(t.transferUuid||'')}</span></div></div>` : '';
    return `<div class="transfer-card">
      <div class="transfer-card-top">
        <div>
          <p class="transfer-card-title">${t.kind === 'outgoing' ? 'Sending to' : 'Receiving from'} ${esc(t.peerName)}</p>
          <p class="transfer-card-sub">${filesCount} file${filesCount===1?'':'s'} · ${fmtBytes(t.totalSize)} · Direct Local Wi-Fi (WebRTC data channel)</p>
        </div>
        ${statusBadge(t.status)}
      </div>
      <div class="progress-track" aria-label="Transfer progress"><div class="progress-bar" style="width:${pct.toFixed(2)}%"></div></div>
      <div class="progress-meta">
        <span>${fmtBytes(t.bytesDone)} / ${fmtBytes(t.totalSize)} (${pct.toFixed(1)}%)</span>
        <span>${t.verified ? 'Direct local path verified' : 'Awaiting direct local path verification'}</span>
      </div>
      <div class="transfer-stats">
        <div class="mini-stat"><span class="mini-stat-label">Status</span><span class="mini-stat-value">${esc(statusText(t.status))}</span></div>
        <div class="mini-stat"><span class="mini-stat-label">Speed</span><span class="mini-stat-value">${esc(speed)}</span></div>
        <div class="mini-stat"><span class="mini-stat-label">Time left</span><span class="mini-stat-value">${esc(eta)}</span></div>
        <div class="mini-stat"><span class="mini-stat-label">Current file</span><span class="mini-stat-value" title="${esc(current)}" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(current)}</span></div>
        ${code}
      </div>
      <div class="transfer-log" aria-label="Transfer log">${esc(log || 'No activity yet.')}</div>
    </div>`;
  }
/* ---------- HISTORY / DETAILS / MISC UI ---------- */
  function filteredHistory() {
    const h = state.history;
    let items = loadHistoryStore();
    if (h.direction !== 'all') items = items.filter(t => t.direction === h.direction);
    if (h.status) items = items.filter(t => t.status === h.status);
    if (h.q) {
      const q = h.q.toLowerCase();
      items = items.filter(t => (t.first_file_name || '').toLowerCase().includes(q) || (t.files||[]).some(f => (f.name||f.original_name||'').toLowerCase().includes(q)));
    }
    if (h.from) items = items.filter(t => (t.created_at || '').slice(0,10) >= h.from);
    if (h.to) items = items.filter(t => (t.created_at || '').slice(0,10) <= h.to);
    return items;
  }

  async function loadHistory() {
    const b = $('#historyBody');
    const h = state.history;
    const items = filteredHistory();
    const total = items.length;
    const pages = Math.max(1, Math.ceil(total / h.perPage));
    h.page = Math.min(h.page, pages);
    const startIdx = (h.page - 1) * h.perPage;
    const pageItems = items.slice(startIdx, startIdx + h.perPage);
    if (!pageItems.length) {
      b.innerHTML = '<tr><td colspan="6" class="table-empty">No transfers found.</td></tr>';
    } else {
      b.innerHTML = pageItems.map(t => {
        const name = t.first_file_name || 'Transfer';
        const more = (Number(t.file_count) > 1) ? ` <span style="color:var(--text-faint)">+${Number(t.file_count)-1}</span>` : '';
        const peer = t.peer_name || '—';
        const dir = t.direction === 'sent' ? 'Sent to' : 'Received from';
        return `<tr data-detail="${esc(t.transfer_uuid)}">
          <td><div style="font-weight:500">${esc(name)}${more}</div><div style="font-size:.74rem;color:var(--text-faint)">${Number(t.file_count)} file${Number(t.file_count)===1?'':'s'} · ${esc(t.direction || '')}</div></td>
          <td><span style="color:var(--text-faint);font-size:.74rem">${dir}</span> ${esc(peer)}</td>
          <td>${fmtBytes(t.total_size)}</td>
          <td>${statusBadge(t.status)}</td>
          <td>${fmtDate(t.created_at)}</td>
          <td><span style="color:var(--text-muted);font-size:.78rem">${esc(t.method || 'Direct Local Wi-Fi')}</span></td>
        </tr>`;
      }).join('');
      $$('tr[data-detail]', b).forEach(tr => tr.addEventListener('click', () => openDetail(tr.dataset.detail)));
    }
    renderPagination(total, h.page, h.perPage);
  }

  function renderPagination(total, page, perPage) {
    const wrap = $('#historyPagination');
    const pages = Math.max(1, Math.ceil(total / perPage));
    const from = total ? ((page-1)*perPage + 1) : 0;
    const to = Math.min(total, page*perPage);
    wrap.innerHTML = `
      <div class="page-info">${total ? `Showing ${from}–${to} of ${total}` : 'No results'}</div>
      <div class="page-btns">
        <button class="btn btn-secondary btn-sm" id="pgPrev" ${page<=1?'disabled':''}>Previous</button>
        <button class="btn btn-secondary btn-sm" id="pgNext" ${page>=pages?'disabled':''}>Next</button>
      </div>`;
    $('#pgPrev')?.addEventListener('click', () => { state.history.page = Math.max(1, page-1); loadHistory(); });
    $('#pgNext')?.addEventListener('click', () => { state.history.page = Math.min(pages, page+1); loadHistory(); });
  }

  async function openDetail(uuid) {
    const t = loadHistoryStore().find(x => x.transfer_uuid === uuid);
    if (!t) { toast('Transfer not found.', 'error'); return; }
    $('#detailTitle').textContent = (t.first_file_name || 'Transfer') + ((Number(t.file_count)>1)?` +${Number(t.file_count)-1} more`:'');
    const filesHtml = (t.files||[]).map(f => `<div class="detail-file"><span class="detail-file-name">${esc(f.name || f.original_name || 'file')}${(f.path && f.path!==(f.name||f.original_name)) ? `<div style="color:var(--text-faint);font-size:.72rem">${esc(f.path)}</div>`:''}</span><span class="detail-file-size">${fmtBytes(f.size || f.file_size || 0)}</span></div>`).join('');
    const peerLabel = t.direction === 'sent' ? 'To' : 'From';
    $('#detailBody').innerHTML = `
      <div class="detail-grid">
        <div class="detail-item"><span class="detail-label">Status</span><div class="detail-value">${statusBadge(t.status)}</div></div>
        <div class="detail-item"><span class="detail-label">Transfer method</span><div class="detail-value">${esc(t.method || 'Direct Local Wi-Fi')}</div></div>
        <div class="detail-item"><span class="detail-label">${peerLabel}</span><div class="detail-value">${esc(t.peer_name || '—')}</div></div>
        <div class="detail-item"><span class="detail-label">Direction</span><div class="detail-value">${esc(t.direction || '—')}</div></div>
        <div class="detail-item"><span class="detail-label">Total size</span><div class="detail-value">${fmtBytes(t.total_size)} (${t.file_count} file${Number(t.file_count)===1?'':'s'})</div></div>
        <div class="detail-item"><span class="detail-label">Duration</span><div class="detail-value">${fmtDuration(t.duration_seconds)}</div></div>
        <div class="detail-item"><span class="detail-label">Started / Requested</span><div class="detail-value">${fmtDate(t.created_at)}</div></div>
        <div class="detail-item"><span class="detail-label">Completed</span><div class="detail-value">${fmtDate(t.completed_at)}</div></div>
      </div>
      ${t.failure_reason ? `<div class="detail-item" style="margin-top:8px"><span class="detail-label">Note</span><div class="detail-value" style="color:var(--red)">${esc(t.failure_reason)}</div></div>` : ''}
      <div class="detail-item" style="margin-top:8px"><span class="detail-label">Transfer code</span><div class="detail-value" style="font-family:var(--mono);font-size:.74rem;word-break:break-all">${esc(t.transfer_uuid)}</div></div>
      <div class="detail-files"><h4>Files</h4>${filesHtml || '<div class="muted-note">No file metadata.</div>'}</div>`;
    $('#detailModal').classList.add('show');
    $('#detailModal').setAttribute('aria-hidden','false');
  }

  function closeDetail() {
    $('#detailModal').classList.remove('show');
    $('#detailModal').setAttribute('aria-hidden','true');
  }
  /* ---------- WIRING ---------- */
  function bindUI() {
    // nav
    $$('.nav-item[data-page]').forEach(btn => btn.addEventListener('click', () => showPage(btn.dataset.page)));
    $$('[data-go]').forEach(btn => btn.addEventListener('click', () => showPage(btn.dataset.go)));

    $('#themeToggle')?.addEventListener('click', toggleTheme);


    $('#refreshDevicesBtn')?.addEventListener('click', () => { loadDevices(); toast('Device list refreshed.'); });
    $('#refreshDevicesBtn2')?.addEventListener('click', () => { loadDevices(); toast('Device list refreshed.'); });

    // file picking
    const dz = $('#dropzone');
    const fileInput = $('#fileInput');
    const folderInput = $('#folderInput');
    $('#pickFilesBtn')?.addEventListener('click', (e) => { e.stopPropagation(); fileInput.click(); });
    $('#pickFolderBtn')?.addEventListener('click', (e) => { e.stopPropagation(); folderInput.click(); });
    dz?.addEventListener('click', (e) => { if (e.target.closest('button')) return; fileInput.click(); });
    dz?.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
    fileInput?.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value=''; });
    folderInput?.addEventListener('change', () => { addFiles(folderInput.files); folderInput.value=''; });
    dz?.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('dragover'); });
    dz?.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz?.addEventListener('drop', (e) => {
      e.preventDefault(); dz.classList.remove('dragover');
      if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
    });
    $('#clearFilesBtn')?.addEventListener('click', () => { state.files = []; renderFiles(); syncSendButton(); });

    $('#sendRequestBtn')?.addEventListener('click', startSendRequest);
    $('#cancelOutgoingBtn')?.addEventListener('click', cancelOutgoing);
    $('#cancelIncomingBtn')?.addEventListener('click', cancelIncoming);

    // device rename
    $('#saveDeviceNameBtn')?.addEventListener('click', async () => {
      const name = $('#deviceNameInput').value.trim();
      if (!name) return;
      try {
        await post('api/devices.php?action=rename', { device_uuid: state.device.device_uuid, device_name: name });
        state.device.device_name = name;
        localStorage.setItem('ll_device_name', name);
        renderThisDevice();
        toast('Device name saved.');
      } catch (e) { toast(e.message, 'error'); }
    });

    // history filters
    $$('.seg[data-direction]').forEach(btn => btn.addEventListener('click', () => {
      $$('.seg[data-direction]').forEach(b => { b.classList.toggle('active', b===btn); b.setAttribute('aria-selected', b===btn?'true':'false'); });
      state.history.direction = btn.dataset.direction;
      state.history.page = 1;
      loadHistory();
    }));
    $('#historyApply')?.addEventListener('click', () => {
      state.history.q = $('#historySearch').value.trim();
      state.history.status = $('#historyStatus').value;
      state.history.from = $('#historyFrom').value;
      state.history.to = $('#historyTo').value;
      state.history.page = 1;
      loadHistory();
    });
    $('#historySearch')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#historyApply').click(); } });
    $('#clearHistoryBtn')?.addEventListener('click', () => {
      if (!confirm('Clear transfer history from this browser?')) return;
      clearHistoryStore();
      loadHistory();
      loadDashboard();
      toast('History cleared.');
    });

    // detail modal
    $('#detailClose')?.addEventListener('click', closeDetail);
    $('#detailBackdrop')?.addEventListener('click', closeDetail);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDetail(); });

    // dashboard send button delegation
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-send-to]');
      if (!btn) return;
      state.selectedRecipient = btn.dataset.sendTo;
      showPage('send');
      renderDevices();
      syncSendButton();
    });
  }

  async function refreshPending() {
    if (!state.device) return;
    try {
      const res = await get(`api/transfers.php?action=pending&device_uuid=${encodeURIComponent(state.device.device_uuid)}`);
      const items = res.items || [];
      for (const it of items) {
        if (it.status !== 'pending') continue;
        if (state.incomingRequests.some(r => r.transfer_uuid === it.transfer_uuid)) continue;
        if (state.incoming && state.incoming.transfer_uuid === it.transfer_uuid) continue;
        const files = (it.files || []).map(f => ({name:f.original_name || f.name, size:f.file_size || f.size || 0, type:f.file_type || f.type || '', path:f.relative_path || f.path || f.name}));
        state.incomingRequests.push({
          transfer_uuid: it.transfer_uuid,
          from: { name: it.sender_name, device_uuid: it.sender_uuid, type: it.sender_type || 'desktop', browser: it.sender_browser || '' },
          files,
          total_size: it.total_size || 0,
          file_count: it.file_count || files.length,
          received_at: it.created_at,
        });
      }
      renderIncomingRequests();
    } catch (_) {}
  }

  async function heartbeat() {
    if (!state.device) return;
    try { await post('api/devices.php?action=heartbeat', { device_uuid: state.device.device_uuid, device_name: state.device.device_name }); } catch(_){}
  }

  function startLoops() {
    if (state.pollTimer) clearInterval(state.pollTimer);
    if (state.deviceTimer) clearInterval(state.deviceTimer);
    state.pollTimer = setInterval(pollSignalsOnce, 1500);
    state.deviceTimer = setInterval(async () => {
      await heartbeat();
      await loadDevices();
      if (!state.outgoing && !state.incoming) loadDashboard();
    }, 8000);
  }

  async function initApp() {
    initTheme();
    bindUI();
    setNet('Registering device…', 'amber');
    try {
      await registerDevice();
      setNet('Local transfer ready', 'green');
    } catch (e) {
      toast('Device registration failed: ' + e.message, 'error');
      setNet('Registration failed', 'red');
      return;
    }
    await Promise.all([loadDevices(), loadDashboard(), refreshPending()]);
    await pollSignalsOnce();
    startLoops();
    // If URL has transfer code (pairing)
    const params = new URLSearchParams(location.search);
    const pair = params.get('pair');
    if (pair) {
      $('#historySearch').value = pair;
      showPage('history');
    }
  }

  // boot
  document.addEventListener('DOMContentLoaded', () => {
    initTheme();
    initApp();
  });

})();
