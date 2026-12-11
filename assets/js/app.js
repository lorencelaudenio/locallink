/* LocalLink - code-paired WebRTC transfer. No accounts, no device table. History in localStorage. */
(() => {
  'use strict';

  const $ = (s, r=document) => r.querySelector(s);
  const $$ = (s, r=document) => Array.from(r.querySelectorAll(s));
  const esc = (str) => String(str ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmtBytes = (n) => {
    n = Number(n || 0);
    if (n < 1024) return n + ' B';
    const u = ['KB','MB','GB','TB']; let i = -1; let v = n;
    do { v /= 1024; i++; } while (v >= 1024 && i < u.length - 1);
    return (v >= 10 || i === 0 ? v.toFixed(1) : v.toFixed(2)) + ' ' + u[i];
  };
  const fmtDate = (iso) => {
    if (!iso) return '—';
    const d = new Date((iso || '').endsWith('Z') ? iso : String(iso).replace(' ', 'T') + 'Z');
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString([], {year:'numeric',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  };
  const fmtDuration = (sec) => {
    if (sec == null || sec === '') return '—';
    sec = Math.max(0, Math.round(Number(sec)));
    const m = Math.floor(sec/60), s = sec%60; if (m===0) return s+'s'; const h=Math.floor(m/60), mm=m%60; return h?`${h}h ${mm}m`:`${m}m ${s}s`;
  };
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r=Math.random()*16|0; return (c==='x'?r:(r&0x3|0x8)).toString(16); }));
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const nowIso = () => new Date().toISOString();
  function toast(msg, type='info', timeout=3200) {
    const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = msg; $('#toastWrap').appendChild(el);
    setTimeout(() => { el.style.opacity='0'; el.style.transform='translateY(6px)'; setTimeout(()=>el.remove(), 180); }, timeout);
  }
  async function api(url, opts={}) {
    const res = await fetch(url, { credentials:'same-origin', headers:{'Accept':'application/json', ...(opts.body?{'Content-Type':'application/json'}:{}), ...(opts.headers||{})}, ...opts });
    const data = await res.json().catch(() => ({ok:false,error:'Invalid server response'}));
    if (!res.ok || data.ok === false) { const err = new Error(data.error || ('Request failed ('+res.status+')')); err.status = res.status; err.data = data; throw err; }
    return data;
  }
  const get = (url) => api(url);
  const post = (url, body) => api(url, {method:'POST', body: JSON.stringify(body||{})});

  function initTheme() {
    const saved = localStorage.getItem('ll_theme');
    const theme = saved || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    document.documentElement.dataset.theme = theme; updateThemeIcon();
  }
  function toggleTheme() { const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = next; localStorage.setItem('ll_theme', next); updateThemeIcon(); }
  function updateThemeIcon() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const icon = $('#themeIcon');
    if (icon) icon.innerHTML = dark
      ? '<path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" stroke="currentColor" stroke-width="1.5"/>'
      : '<path d="M12 3a7 7 0 100 14 7 7 0 000-14z" stroke="currentColor" stroke-width="1.5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>';
  }

  const HISTORY_KEY = 'll_history_v1';
  const loadHistoryStore = () => { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; } };
  const saveHistoryStore = (items) => localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, 500)));
  function addHistoryEntry(entry) { const items = loadHistoryStore(); items.unshift(entry); saveHistoryStore(items); }
  function updateHistoryEntry(transferUuid, patch) { const items = loadHistoryStore(); const i = items.findIndex(x => x.transfer_uuid === transferUuid); if (i >= 0) { items[i] = { ...items[i], ...patch }; saveHistoryStore(items); } }
  function clearHistoryStore() { localStorage.removeItem(HISTORY_KEY); }

  const state = {
    deviceName: localStorage.getItem('ll_device_name') || ('My ' + (/Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'Phone' : 'Computer')),
    files: [],
    outgoing: null, // {transferUuid, code, key, role:'sender', peerName, status, files, totalSize, ...webrtc}
    incoming: null, // {transferUuid, code, key, role:'receiver', peerName, status, filesMeta, totalSize, ...webrtc}
    lookedUp: null,
    pollTimer: null,
    lastSignalId: 0,
    history: { direction: 'all', page: 1, perPage: 10, status:'', q:'', from:'', to:'' },
  };

  function setNet(text, tone='neutral') { const l=$('#networkLabel'); if(l) l.textContent = text; const dot = $('#networkDot'); if(dot) dot.className = 'dot ' + ({green:'dot-green',amber:'dot-amber',red:'dot-red',blue:'dot-blue'}[tone] || 'dot-neutral'); }
  function setReceiveConn(text, tone='neutral') { const pill = $('#receiveConnPill'); if (!pill) return; pill.innerHTML = `<span class="dot ${ ({green:'dot-green',amber:'dot-amber',red:'dot-red',blue:'dot-blue'}[tone]||'dot-neutral') }"></span>${esc(text)}`; }
  function pageName(name) {
    const send = $('#page-send'); const recv = $('#page-receive');
    if (send) send.classList.toggle('hidden', name !== 'send');
    if (recv) recv.classList.toggle('hidden', name !== 'receive');
    $$('.big-action[data-mode]').forEach(b => b.classList.toggle('active', b.dataset.mode === name));
  }

  function initApp() {
    const ni=$('#deviceNameInput'); if(ni) ni.value = state.deviceName;
    const nr=$('#deviceNameInputReceive'); if(nr) nr.value = state.deviceName;
    setReceiveConn('Waiting for code', 'neutral');
    $$('.big-action[data-mode]').forEach(btn => btn.addEventListener('click', () => pageName(btn.dataset.mode)));
    const tt=$('#themeToggle'); if(tt) tt.addEventListener('click', toggleTheme);
    const syncName = (v) => { state.deviceName = (v||'').trim().slice(0,100) || state.deviceName; localStorage.setItem('ll_device_name', state.deviceName); const a=$('#deviceNameInput'); if(a) a.value = state.deviceName; const b=$('#deviceNameInputReceive'); if(b) b.value = state.deviceName; };
    const dn=$('#deviceNameInput'); if(dn) dn.addEventListener('change', () => syncName(dn.value));
    const dr=$('#deviceNameInputReceive'); if(dr) dr.addEventListener('change', () => syncName(dr.value));
    const histBtn = $('#toggleHistoryBtn'); if (histBtn) histBtn.addEventListener('click', () => { const sec=$('#historySection'); if(!sec) return; sec.classList.toggle('hidden'); if(!sec.classList.contains('hidden')) loadHistory(); });

    initSendPage(); initReceivePage(); initHistoryPage();
    const dc=$('#detailClose'); if(dc) dc.addEventListener('click', closeDetail);
    const db=$('#detailBackdrop'); if(db) db.addEventListener('click', closeDetail);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDetail(); });
    pageName('send');
    loadDashboard();
    startPollLoop();
  }

  function deviceIcon(type) {
    if (type === 'mobile') return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="7" y="3" width="10" height="18" rx="2.5" stroke="currentColor" stroke-width="1.5"/><path d="M10 17h4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><rect x="3" y="4" width="18" height="12" rx="2" stroke="currentColor" stroke-width="1.5"/><path d="M8 20h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
  }

  /* SEND */
  function initSendPage() {
    const dz = $('#dropzone'); const fileInput = $('#fileInput'); const folderInput = $('#folderInput');
    const pf=$('#pickFilesBtn'); if(pf) pf.addEventListener('click', () => fileInput.click());
    const pfo=$('#pickFolderBtn'); if(pfo) pfo.addEventListener('click', () => folderInput.click());
    if(dz) dz.addEventListener('click', (e) => { if (e.target.closest('button')) return; fileInput.click(); });
    if(dz) dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
    if(fileInput) fileInput.addEventListener('change', () => addFiles(fileInput.files));
    if(folderInput) folderInput.addEventListener('change', () => addFiles(folderInput.files));
    if(dz) ['dragenter','dragover'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('drag'); }));
    if(dz) ['dragleave','drop'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('drag'); }));
    if(dz) dz.addEventListener('drop', (e) => { const files = e.dataTransfer?.files; if (files?.length) addFiles(files); });
    const cfb=$('#clearFilesBtn'); if(cfb) cfb.addEventListener('click', () => { state.files = []; renderFiles(); syncCreateButton(); });
    const ccb=$('#createCodeBtn'); if(ccb) ccb.addEventListener('click', createTransferCode);
    const cpb=$('#copyCodeBtn'); if(cpb) cpb.addEventListener('click', async () => { const c = $('#transferCodeValue').textContent.trim(); if (!c) return; try { await navigator.clipboard.writeText(c); toast('Code copied.'); } catch { toast('Copy failed.', 'error'); } });
    const cob=$('#cancelOutgoingBtn'); if(cob) cob.addEventListener('click', cancelOutgoing);
  }
  function addFiles(fileList) {
    for (const f of Array.from(fileList || [])) {
      const path = f.webkitRelativePath || f.name;
      const key = path + '|' + f.size + '|' + f.lastModified;
      if (state.files.some(x => x.key === key)) continue;
      state.files.push({ key, file:f, name:f.name, size:f.size, type:f.type || 'application/octet-stream', path });
    }
    renderFiles(); syncCreateButton();
  }
  function renderFiles() {
    const wrap = $('#fileList'); const total = state.files.reduce((a,b)=>a+b.size,0);
    $('#fileListSummary').textContent = state.files.length ? `${state.files.length} file${state.files.length===1?'':'s'} · ${fmtBytes(total)}` : 'No files selected';
    $('#clearFilesBtn').hidden = state.files.length === 0;
    if (!state.files.length) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = state.files.map((f, i) => `<div class="file-row"><div class="file-row-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/></svg></div><div class="file-row-main"><p class="file-row-name" title="${esc(f.path)}">${esc(f.name)}</p><p class="file-row-meta">${esc(f.path !== f.name ? f.path : (f.type || 'file'))}</p></div><span class="file-row-size">${fmtBytes(f.size)}</span><button class="file-row-remove" data-remove-file="${i}" aria-label="Remove"><svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></div>`).join('');
    $$('[data-remove-file]', wrap).forEach(btn => btn.addEventListener('click', () => { state.files.splice(Number(btn.dataset.removeFile), 1); renderFiles(); syncCreateButton(); }));
  }
  function syncCreateButton() { $('#createCodeBtn').disabled = !(state.files.length > 0 && !state.outgoing); }

  async function createTransferCode() {
    if (!state.files.length || state.outgoing) return;
    const btn = $('#createCodeBtn'); btn.disabled = true;
    try {
      const filesMeta = state.files.map(f => ({name:f.name,size:f.size,type:f.type,path:f.path}));
      const res = await post('api/transfers.php?action=create', { sender_name: state.deviceName, files: filesMeta });
      const tr = res.transfer;
      const t = makeTransferState('outgoing');
      Object.assign(t, { transferUuid: tr.transfer_uuid, code: tr.code, key: tr.sender_key, role:'sender', peerName:'Receiver', status:'pending', files: state.files.map(x=>({...x})), totalSize: tr.total_size || state.files.reduce((a,b)=>a+b.size,0) });
      state.outgoing = t;
      $('#codeBox').hidden = false; $('#transferCodeValue').textContent = t.code; $('#codeHint').textContent = 'Share this code. Waiting for receiver…';
      tlog(t, `Code created: ${t.code}. Waiting for receiver to enter code and accept.`);
      addHistoryEntry({ transfer_uuid:t.transferUuid, direction:'sent', peer_name:'(code '+t.code+')', first_file_name:t.files[0]?.name || 'Transfer', file_count:t.files.length, total_size:t.totalSize, status:'pending', created_at: nowIso(), completed_at:null, duration_seconds:null, method:'Direct Local Wi-Fi', files:t.files.map(f=>({name:f.name,size:f.size,type:f.type,path:f.path})), failure_reason:null, code:t.code });
      setNet('Waiting for receiver', 'amber'); renderTransferLive(); syncCreateButton(); loadDashboard();
      toast('Transfer code created.');
    } catch (e) { toast(e.message, 'error'); syncCreateButton(); }
  }

  /* RECEIVE */
  function initReceivePage() {
    const lb=$('#lookupCodeBtn'); if(lb) lb.addEventListener('click', lookupCode);
    const rci=$('#receiveCodeInput'); if(rci) rci.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); lookupCode(); } });
    const cib=$('#cancelIncomingBtn'); if(cib) cib.addEventListener('click', cancelIncoming);
  }

  async function lookupCode() {
    const code = ($('#receiveCodeInput').value || '').trim().toUpperCase();
    if (!code) { toast('Enter a transfer code.', 'error'); return; }
    const btn = $('#lookupCodeBtn'); btn.disabled = true;
    try {
      const res = await post('api/transfers.php?action=lookup', { code });
      state.lookedUp = res.transfer;
      renderLookupResult();
      setReceiveConn('Code found', 'amber');
    } catch (e) { toast(e.message, 'error'); }
    finally { btn.disabled = false; }
  }

  function renderLookupResult() {
    const wrap = $('#incomingList');
    const r = state.lookedUp;
    if (!r) { wrap.innerHTML = '<div class="empty-inline">No transfer code looked up yet.</div>'; return; }
    const files = r.files || [];
    const first = files[0]?.name || 'Transfer';
    const more = files.length > 1 ? ` +${files.length-1} more` : '';
    const fileRows = files.slice(0,5).map(f => `<div class="incoming-file"><span class="incoming-file-name">${esc(f.name)}</span><span>${fmtBytes(f.size)}</span></div>`).join('');
    const extra = files.length > 5 ? `<div class="incoming-file"><span class="incoming-file-name">…and ${files.length-5} more</span><span></span></div>` : '';
    wrap.innerHTML = `<div class="incoming-card"><div class="incoming-top"><div class="incoming-from"><div class="device-avatar" style="width:36px;height:36px">${deviceIcon('desktop')}</div><div><p class="incoming-from-name">${esc(r.sender_name || 'Sender')}</p><p class="incoming-from-meta">Code ${esc(r.code)} · ${fmtDate(r.expires_at)}</p></div></div><span class="status-pill"><span class="dot dot-amber"></span>Pending</span></div><div class="incoming-files"><div class="incoming-file"><span class="incoming-file-name" style="font-weight:500;color:var(--text)">${esc(first)}${more}</span><span>${fmtBytes(r.total_size)}</span></div>${fileRows}${extra}</div><div class="incoming-actions"><button class="btn btn-primary btn-sm" id="acceptLookupBtn">Accept</button><button class="btn btn-secondary btn-sm" id="rejectLookupBtn">Decline</button></div></div>`;
    $('#acceptLookupBtn').addEventListener('click', () => acceptLookup());
    $('#rejectLookupBtn').addEventListener('click', () => rejectLookup());
  }

  async function acceptLookup() {
    const r = state.lookedUp; if (!r || state.incoming) { if (state.incoming) toast('Another incoming transfer is already active.', 'error'); return; }
    const receiverKey = (crypto.randomUUID ? crypto.randomUUID().replace(/-/g,'').slice(0,32) : uid().replace(/-/g,'').slice(0,32));
    try {
      const res = await post('api/transfers.php?action=respond', { transfer_uuid: r.transfer_uuid, decision:'accept', receiver_name: state.deviceName, receiver_key: receiverKey });
      const key = res.receiver_key || receiverKey;
      const t = makeTransferState('incoming');
      Object.assign(t, { transferUuid: r.transfer_uuid, code:r.code, key, role:'receiver', peerName:r.sender_name || 'Sender', status:'connecting', filesMeta:r.files||[], totalSize:r.total_size||0, incomingFiles:new Map(), currentFileId:null });
      state.incoming = t; state.lookedUp = null; renderLookupResult();
      addHistoryEntry({ transfer_uuid:t.transferUuid, direction:'received', peer_name:t.peerName, first_file_name:(t.filesMeta[0]?.name)||'Transfer', file_count:t.filesMeta.length, total_size:t.totalSize, status:'connecting', created_at: nowIso(), completed_at:null, duration_seconds:null, method:'Direct Local Wi-Fi', files:t.filesMeta.map(f=>({name:f.name,size:f.size,type:f.type,path:f.path})), failure_reason:null, code:t.code });
      tlog(t, `Accepted transfer from ${t.peerName}. Waiting for direct local connection…`);
      setReceiveConn('Connecting…', 'amber'); setNet('Connecting locally…', 'amber'); renderTransferLive(); loadDashboard();
      toast('Accepted. Connecting…');
    } catch (e) { toast(e.message, 'error'); }
  }

  async function rejectLookup() {
    const r = state.lookedUp; if (!r) return;
    try {
      await post('api/transfers.php?action=respond', { transfer_uuid: r.transfer_uuid, decision:'reject', receiver_name: state.deviceName });
      state.lookedUp = null; renderLookupResult(); toast('Transfer declined.'); setReceiveConn('Waiting for code', 'neutral');
    } catch (e) { toast(e.message, 'error'); }
  }


  /* DASHBOARD */
  async function loadDashboard() {
    const items = loadHistoryStore();
    const sent = items.filter(t => t.direction === 'sent' && t.status === 'completed');
    const received = items.filter(t => t.direction === 'received' && t.status === 'completed');
    const sentBytes = sent.reduce((a,b)=>a + Number(b.total_size||0), 0);
    const receivedBytes = received.reduce((a,b)=>a + Number(b.total_size||0), 0);
    const active = (state.outgoing && ['pending','accepted','connecting','transferring'].includes(state.outgoing.status) ? 1 : 0)
      + (state.incoming && ['pending','accepted','connecting','transferring'].includes(state.incoming.status) ? 1 : 0);
    const set=(id,v)=>{const el=$(id); if(el) el.textContent=v;};
    set('#statSent', String(sent.length));
    set('#statReceived', String(received.length));
    set('#statSentBytes', fmtBytes(sentBytes) + ' transferred');
    set('#statReceivedBytes', fmtBytes(receivedBytes) + ' transferred');
    set('#statVolume', fmtBytes(sentBytes + receivedBytes));
    set('#statActive', String(active));
    renderRecent(items.slice(0, 8));
  }
  function renderRecent(items) {
    const wrap = $('#recentList'); if (!wrap) return;
    if (!items.length) { wrap.innerHTML = '<div class="empty-inline">No transfers yet. Send a file to get started.</div>'; return; }
    wrap.innerHTML = items.map(t => {
      const name = t.first_file_name || 'Transfer';
      const more = (Number(t.file_count) > 1) ? ` +${Number(t.file_count)-1} more` : '';
      const who = t.direction === 'sent' ? `To ${esc(t.peer_name || 'receiver')}` : `From ${esc(t.peer_name || 'sender')}`;
      return `<div class="recent-item"><div class="recent-icon"><svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M7 3h7l5 5v11a2 2 0 01-2 2H7a2 2 0 01-2-2V5a2 2 0 012-2z" stroke="currentColor" stroke-width="1.5"/></svg></div><div class="recent-main"><p class="recent-title">${esc(name)}${more}</p><p class="recent-sub">${who} · ${fmtBytes(t.total_size)}</p></div><div class="recent-side">${statusBadge(t.status)}</div></div>`;
    }).join('');
  }

  /* POLLING */
  function startPollLoop() { stopPollLoop(); pollOnce(); state.pollTimer = setInterval(pollOnce, 1800); }
  function stopPollLoop() { if (state.pollTimer) { clearInterval(state.pollTimer); state.pollTimer = null; } }

  async function pollOnce() {
    const active = activeTransfer();
    if (!active) return;
    try {
      const params = new URLSearchParams({ action:'poll', transfer_uuid: active.transferUuid, role: active.role, key: active.key, after_id: String(state.lastSignalId||0) });
      const res = await get(`api/signals.php?${params.toString()}`);
      (res.signals || []).forEach(sig => {
        state.lastSignalId = Math.max(state.lastSignalId, Number(sig.id||0));
        handleSignal(sig).catch(err => console.error('signal error', err));
      });
    } catch (e) { /* silent poll */ }
  }

  function activeTransfer() { return state.incoming || state.outgoing || null; }

  async function handleSignal(sig) {
    const t = findTransfer(sig);
    const p = sig.payload || {};
    switch (sig.type) {
      case 'transfer_response':
        if (state.outgoing && state.outgoing.transferUuid === (sig.transfer_uuid || p.transfer_uuid)) await onTransferResponse(p);
        break;
      case 'offer': if (t && t.kind === 'incoming') await onOffer(t, p); break;
      case 'answer': if (t && t.kind === 'outgoing') await onAnswer(t, p); break;
      case 'ice': if (t) await onRemoteIce(t, p); break;
      case 'ice_done': break;
      case 'cancel': if (t) await onPeerCancel(t, p.reason || 'Cancelled by peer.'); break;
      case 'error': if (t) await onPeerError(t, p.reason || 'Transfer failed on peer.'); break;
      case 'transfer_status':
        if (p.status === 'cancelled' && t) await onPeerCancel(t, p.reason || 'Cancelled.');
        if (p.status === 'failed' && t) await onPeerError(t, p.reason || 'Transfer failed.');
        break;
      default: break;
    }
  }

  function findTransfer(sig) {
    const uuid = sig.transfer_uuid || sig.payload?.transfer_uuid;
    if (state.outgoing && state.outgoing.transferUuid === uuid) return state.outgoing;
    if (state.incoming && state.incoming.transferUuid === uuid) return state.incoming;
    return null;
  }

  async function onTransferResponse(payload) {
    const t = state.outgoing; if (!t) return;
    if (payload.decision === 'reject') {
      t.status = 'rejected'; tlog(t, 'Receiver rejected the transfer.'); setNet('Transfer rejected', 'red');
      updateHistoryEntry(t.transferUuid, { status:'rejected', completed_at: nowIso(), failure_reason:'Rejected by receiver', peer_name: payload.receiver_name || t.peerName });
      $('#codeHint').textContent = 'Receiver declined.';
      renderTransferLive(); syncCreateButton(); loadDashboard(); loadHistory(); return;
    }
    if (payload.decision === 'accept') {
      t.status = 'connecting'; t.peerName = payload.receiver_name || t.peerName;
      updateHistoryEntry(t.transferUuid, { status:'connecting', peer_name: t.peerName });
      $('#codeHint').textContent = 'Receiver accepted. Connecting directly…';
      tlog(t, `Receiver (${t.peerName}) accepted. Creating direct local connection…`); setNet('Connecting locally…', 'amber'); renderTransferLive();
      try { await beginSenderConnection(t); } catch (e) { await failOutgoing(t, e.message || 'Connection failed.'); }
    }
  }

  /* WebRTC */
  const RTC_CFG = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }], iceCandidatePoolSize: 2 };
  function isRelayCandidate(cand) { return / typ relay/i.test(cand || ''); }
  function makeTransferState(kind) { return { kind, transferUuid:null, code:null, key:null, role: kind==='outgoing'?'sender':'receiver', peerName:'', status:'pending', totalSize:0, bytesDone:0, speedBps:0, startedAt:null, lastSampleAt:null, lastSampleBytes:0, pc:null, dc:null, files:[], filesMeta:[], incomingFiles:new Map(), currentFileId:null, dirHandle:null, cancelled:false, logLines:[], verifiedLocal:false, pendingCandidates:[] }; }
  function tlog(t, msg) { const line = `[${new Date().toLocaleTimeString()}] ${msg}`; t.logLines.push(line); if (t.logLines.length > 200) t.logLines.shift(); renderTransferLive(); console.log('[LocalLink]', msg); }

  async function beginSenderConnection(t) {
    t.pc = new RTCPeerConnection(RTC_CFG); attachPcHandlers(t); t.dc = t.pc.createDataChannel('locallink', { ordered:true }); attachDcHandlers(t);
    const offer = await t.pc.createOffer({ offerToReceiveAudio:false, offerToReceiveVideo:false }); await t.pc.setLocalDescription(offer);
    await waitIceGatheringComplete(t.pc);
    await sendSignal('offer', t, { sdp: { type: t.pc.localDescription.type, sdp: t.pc.localDescription.sdp } });
    tlog(t, 'Offer sent. Waiting for receiver answer…');
  }

  async function onOffer(t, payload) {
    if (t.pc) return;
    t.pc = new RTCPeerConnection(RTC_CFG); attachPcHandlers(t);
    t.pc.ondatachannel = (ev) => { t.dc = ev.channel; attachDcHandlers(t); };
    await t.pc.setRemoteDescription(payload.sdp); tlog(t, 'Offer received.');
    const answer = await t.pc.createAnswer(); await t.pc.setLocalDescription(answer);
    await waitIceGatheringComplete(t.pc);
    await sendSignal('answer', t, { sdp: { type: t.pc.localDescription.type, sdp: t.pc.localDescription.sdp } });
    tlog(t, 'Answer sent. Finalizing local connection…');
  }

  async function onAnswer(t, payload) {
    if (t.kind !== 'outgoing' || !t.pc) return;
    try { await t.pc.setRemoteDescription(payload.sdp); tlog(t, 'Receiver answer received.'); updateHistoryEntry(t.transferUuid, { status:'connecting' }); }
    catch (e) { await failOutgoing(t, 'Failed to apply answer: ' + e.message); }
  }

  async function onRemoteIce(t, payload) {
    if (!t.pc || !payload.candidate) return;
    if (isRelayCandidate(payload.candidate.candidate)) { tlog(t, 'Ignored relay candidate from peer (relay not allowed).'); return; }
    try { await t.pc.addIceCandidate(payload.candidate); } catch (e) { console.warn('ICE add failed', e); }
  }

  function attachPcHandlers(t) {
    t.pc.onicecandidate = async (ev) => {
      if (!ev.candidate) { try { await sendSignal('ice_done', t, { done:true }); } catch(_){} return; }
      if (isRelayCandidate(ev.candidate.candidate)) { tlog(t, 'Blocked relay ICE candidate (server relay not allowed).'); return; }
      try { await sendSignal('ice', t, { candidate: ev.candidate.toJSON() }); } catch(_) {}
    };
    t.pc.oniceconnectionstatechange = () => {
      const s = t.pc.iceConnectionState; tlog(t, `ICE: ${s}`);
      if (s === 'failed' || s === 'disconnected') {
        if (t.status !== 'completed' && t.status !== 'cancelled') {
          const msg = 'Direct local connection failed. Keep both devices on the same Wi-Fi and try again.';
          if (t.kind === 'outgoing') failOutgoing(t, msg); else failIncoming(t, msg);
        }
      }
    };
    t.pc.onconnectionstatechange = () => { tlog(t, `Peer connection: ${t.pc.connectionState}`); };
  }

  function attachDcHandlers(t) {
    const dc = t.dc; if (!dc) return; dc.binaryType = 'arraybuffer';
    dc.onopen = async () => {
      tlog(t, 'Data channel open. Verifying direct local path…');
      try { await waitForVerified(t); }
      catch (e) { const msg = e.message || 'Direct local path could not be verified.'; if (t.kind === 'outgoing') return failOutgoing(t, msg); return failIncoming(t, msg); }
      if (t.kind === 'outgoing') {
        t.status = 'transferring'; t.startedAt = Date.now(); t.lastSampleAt = Date.now(); t.lastSampleBytes = 0;
        tlog(t, 'Direct local path verified (no relay). Sending files…');
        await postStatus(t, 'transferring'); updateHistoryEntry(t.transferUuid, { status:'transferring' });
        setNet('Transferring locally', 'blue'); renderTransferLive();
        sendFiles(t).catch(async (e) => { await failOutgoing(t, e.message || 'Send failed.'); });
      } else {
        t.status = 'transferring'; t.startedAt = Date.now(); t.lastSampleAt = Date.now(); t.lastSampleBytes = 0;
        await postStatus(t, 'transferring'); updateHistoryEntry(t.transferUuid, { status:'transferring' });
        setNet('Receiving locally', 'blue'); setReceiveConn('Receiving…', 'blue'); renderTransferLive();
        try { t.dc.send(JSON.stringify({type:'receiver-ready'})); } catch(_){}
        tlog(t, 'Direct local path verified. Ready to receive bytes.'); tlog(t, 'Save mode: browser Downloads (one file per download).');
      }
    };
    dc.onmessage = async (ev) => {
      if (typeof ev.data === 'string') { let msg; try { msg = JSON.parse(ev.data); } catch { return; } await handleControlMessage(t, msg); return; }
      if (t.kind === 'incoming') await handleBinaryChunk(t, ev.data);
    };
    dc.onerror = (e) => { console.error('DC error', e); tlog(t, 'Data channel error.'); };
    dc.onclose = () => { tlog(t, 'Data channel closed.'); if (t.status === 'transferring') { const msg = 'Connection closed before transfer completed.'; if (t.kind === 'outgoing') failOutgoing(t, msg); else failIncoming(t, msg); } };
  }

  function waitIceGatheringComplete(pc) { if (!pc || pc.iceGatheringState === 'complete') return Promise.resolve(); return new Promise(resolve => { const check = () => { if (pc.iceGatheringState === 'complete') { pc.removeEventListener('icegatheringstatechange', check); resolve(); } }; pc.addEventListener('icegatheringstatechange', check); setTimeout(() => { pc.removeEventListener('icegatheringstatechange', check); resolve(); }, 2000); }); }

  async function waitForVerified(t) {
    if (t.verifiedLocal) return;
    const start = Date.now(); const timeout = 15000;
    while (Date.now() - start < timeout) {
      if (t.cancelled) throw new Error('Transfer cancelled.');
      if (!t.pc) throw new Error('Connection not available.');
      const st = t.pc.iceConnectionState;
      if (st === 'failed') throw new Error('Direct local connection failed.');
      if (st === 'connected' || st === 'completed' || t.pc.connectionState === 'connected') {
        const info = await getSelectedCandidatePair(t.pc);
        if (info) {
          if (info.relay) throw new Error('Transfer used a relay/TURN path. Relay is not allowed by LocalLink.');
          t.verifiedLocal = true; tlog(t, `Direct path verified (${info.localType || 'local'} ↔ ${info.remoteType || 'remote'}).`); return;
        }
      }
      await sleep(250);
    }
    throw new Error('Could not verify a direct local connection (timeout).');
  }

  async function getSelectedCandidatePair(pc) {
    try {
      const stats = await pc.getStats();
      let selected = null; const byId = new Map(); stats.forEach(r => byId.set(r.id, r));
      stats.forEach(r => {
        if (r.type === 'transport' && r.selectedCandidatePairId) selected = byId.get(r.selectedCandidatePairId);
        if (!selected && r.type === 'candidate-pair' && (r.selected || r.nominated) && (r.state === 'succeeded' || !r.state)) selected = r;
      });
      if (!selected) {
        stats.forEach(r => { if (!selected && r.type === 'candidate-pair' && r.state === 'succeeded') selected = r; });
      }
      if (!selected) return null;
      const local = byId.get(selected.localCandidateId); const remote = byId.get(selected.remoteCandidateId);
      const localType = local?.candidateType || local?.type || ''; const remoteType = remote?.candidateType || remote?.type || '';
      const relay = localType === 'relay' || remoteType === 'relay' || /relay/i.test(local?.candidateType||'') || /relay/i.test(remote?.candidateType||'');
      return { localType, remoteType, relay };
    } catch { return null; }
  }

  async function sendSignal(type, t, payload) { await post('api/signals.php?action=send', { transfer_uuid: t.transferUuid, role: t.role, key: t.key, type, payload }); }
  async function postStatus(t, status, reason=null) { try { await post('api/transfers.php?action=status', { transfer_uuid: t.transferUuid, status, role:t.role, key:t.key, reason }); } catch (e) { console.warn('status update failed', e); } }


  async function sendFiles(t) {
    const dc = t.dc; const total = t.files.reduce((a,b)=>a+b.size,0); t.totalSize = total;
    dc.send(JSON.stringify({ type:'meta', transfer_uuid:t.transferUuid, totalSize: total, fileCount: t.files.length, files: t.files.map((f,i)=>({ id:i, name:f.name, size:f.size, type:f.type, path:f.path })) }));
    for (let i=0;i<t.files.length;i++) {
      if (t.cancelled) throw new Error('Cancelled.');
      const entry = t.files[i]; t.currentFileId = i; tlog(t, `Sending ${entry.name} (${fmtBytes(entry.size)})…`);
      dc.send(JSON.stringify({ type:'file-start', id:i, name:entry.name, size:entry.size, type:entry.type, path:entry.path }));
      await sendFileChunks(t, entry, i);
      dc.send(JSON.stringify({ type:'file-end', id:i })); renderTransferLive();
    }
    dc.send(JSON.stringify({ type:'transfer-complete' })); tlog(t, 'All bytes sent. Waiting for receiver confirmation…');
  }

  async function sendFileChunks(t, entry, fileId) {
    const dc = t.dc; const file = entry.file; const chunkSize = 64 * 1024; let offset = 0;
    while (offset < file.size) {
      if (t.cancelled) throw new Error('Cancelled.');
      if (dc.readyState !== 'open') throw new Error('Connection closed.');
      if (dc.bufferedAmount > 8 * 1024 * 1024) { await waitBufferedLow(dc); continue; }
      const end = Math.min(offset + chunkSize, file.size);
      const buf = await file.slice(offset, end).arrayBuffer();
      dc.send(buf); offset = end; t.bytesDone += buf.byteLength; updateSpeed(t, t.bytesDone); maybeRenderProgress(t);
      if ((offset % (1024*1024)) === 0) await sleep(0);
    }
  }

  function waitBufferedLow(dc) { return new Promise(resolve => { const limit = 2 * 1024 * 1024; if (dc.bufferedAmount <= limit) return resolve(); const prev = dc.bufferedAmountLowThreshold; dc.bufferedAmountLowThreshold = limit; const handler = () => { dc.removeEventListener('bufferedamountlow', handler); dc.bufferedAmountLowThreshold = prev; resolve(); }; dc.addEventListener('bufferedamountlow', handler); setTimeout(() => { dc.removeEventListener('bufferedamountlow', handler); resolve(); }, 1000); }); }
  function updateSpeed(t, bytesDone) { const now = Date.now(); if (!t.lastSampleAt) { t.lastSampleAt = now; t.lastSampleBytes = bytesDone; return; } const dt = (now - t.lastSampleAt) / 1000; if (dt >= 0.5) { const db = bytesDone - t.lastSampleBytes; const inst = db / dt; t.speedBps = t.speedBps ? (t.speedBps * 0.7 + inst * 0.3) : inst; t.lastSampleAt = now; t.lastSampleBytes = bytesDone; } }
  let _lastRender = 0; function maybeRenderProgress(t) { const now = Date.now(); if (now - _lastRender > 120) { _lastRender = now; renderTransferLive(); } }

  async function handleControlMessage(t, msg) {
    if (t.kind === 'incoming') return handleReceiverControl(t, msg);
    return handleSenderControl(t, msg);
  }

  async function handleSenderControl(t, msg) {
    if (msg.type === 'receiver-ready') { tlog(t, 'Receiver ready. Streaming bytes…'); }
    else if (msg.type === 'file-received') { tlog(t, `Receiver confirmed file: ${msg.name}`); }
    else if (msg.type === 'all-received') { await completeOutgoing(t); }
    else if (msg.type === 'cancel') { await onPeerCancel(t, 'Receiver cancelled the transfer.'); }
    else if (msg.type === 'error') { await onPeerError(t, msg.reason || 'Receiver reported an error.'); }
  }

  async function handleReceiverControl(t, msg) {
    if (msg.type === 'meta') {
      t.meta = msg; t.totalSize = msg.totalSize || t.totalSize; t.filesMeta = msg.files || t.filesMeta;
      await waitForVerified(t); if (t.cancelled || t.status === 'failed') return;
      t.status = 'transferring'; t.startedAt = Date.now(); t.lastSampleAt = Date.now(); t.lastSampleBytes = 0;
      await postStatus(t, 'transferring'); updateHistoryEntry(t.transferUuid, { status:'transferring' });
      setNet('Receiving locally', 'blue'); setReceiveConn('Receiving…', 'blue'); renderTransferLive();
      t.dc.send(JSON.stringify({type:'receiver-ready'})); tlog(t, 'Receiver ready. Accepting file bytes…'); tlog(t, 'Save mode: browser Downloads (one file per download).'); return;
    }
    if (msg.type === 'file-start') {
      const entry = { id: msg.id, name: msg.name, size: msg.size||0, type: msg.type || 'application/octet-stream', path: msg.path || msg.name, receivedBytes:0, chunks: [], writable: null, handle: null };
      t.incomingFiles.set(msg.id, entry); t.currentFileId = msg.id; tlog(t, `Receiving ${msg.name} (${fmtBytes(msg.size||0)})…`); renderTransferLive(); return;
    }
    if (msg.type === 'file-end') {
      const entry = t.incomingFiles.get(msg.id); if (!entry) return;
      if (entry.writable) { try { await entry.writable.close(); } catch(_){} entry.writable = null; tlog(t, `Saved to folder: ${entry.path || entry.name}`); }
      else { downloadBlob(entry.chunks, entry.name, entry.type); entry.chunks = []; tlog(t, `Saved to browser downloads: ${entry.name}`); }
      try { t.dc.send(JSON.stringify({type:'file-received', id: msg.id, name: entry.name})); } catch(_){} renderTransferLive(); return;
    }
    if (msg.type === 'transfer-complete') { await completeIncoming(t); return; }
    if (msg.type === 'cancel') { await onPeerCancel(t, 'Sender cancelled the transfer.'); return; }
    if (msg.type === 'error') { await onPeerError(t, msg.reason || 'Sender reported an error.'); return; }
  }

  async function handleBinaryChunk(t, data) {
    const entry = t.incomingFiles.get(t.currentFileId); if (!entry) { tlog(t, 'Received bytes with no active file.'); return; }
    const buf = data instanceof ArrayBuffer ? data : data.buffer;
    if (entry.writable) await entry.writable.write(buf); else entry.chunks.push(buf);
    entry.receivedBytes += buf.byteLength; t.bytesDone += buf.byteLength; updateSpeed(t, t.bytesDone); maybeRenderProgress(t);
  }

  function downloadBlob(chunks, filename, mime) { const blob = new Blob(chunks, { type: mime || 'application/octet-stream' }); const a = document.createElement('a'); const url = URL.createObjectURL(blob); a.href = url; a.download = filename || 'download'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(url), 4000); }

  async function completeOutgoing(t) {
    if (t.status === 'completed') return;
    t.status = 'completed'; t.bytesDone = t.totalSize; t.speedBps = 0; tlog(t, 'Transfer completed. Receiver confirmed all files.'); setNet('Transfer completed', 'green');
    try { t.dc && t.dc.readyState === 'open' && t.dc.send(JSON.stringify({type:'sender-confirmed'})); } catch(_){}
    await postStatus(t, 'completed'); updateHistoryEntry(t.transferUuid, { status:'completed', completed_at: nowIso(), duration_seconds: t.startedAt ? Math.max(0, Math.round((Date.now()-t.startedAt)/1000)) : null });
    cleanupTransfer(t); renderTransferLive(); syncCreateButton(); toast('Files sent successfully.', 'success'); loadDashboard(); loadHistory();
  }

  async function completeIncoming(t) {
    if (t.status === 'completed') return;
    for (const [, entry] of t.incomingFiles.entries()) {
      if (entry.writable) { try { await entry.writable.close(); } catch(_){} entry.writable = null; }
      if (entry.chunks && entry.chunks.length) { downloadBlob(entry.chunks, entry.name, entry.type); entry.chunks = []; }
    }
    t.status = 'completed'; t.bytesDone = t.totalSize || t.bytesDone; tlog(t, 'All files received and saved locally.'); setNet('Transfer completed', 'green'); setReceiveConn('Completed', 'green');
    try { t.dc && t.dc.readyState === 'open' && t.dc.send(JSON.stringify({type:'all-received'})); } catch(_){}
    await postStatus(t, 'completed'); updateHistoryEntry(t.transferUuid, { status:'completed', completed_at: nowIso(), duration_seconds: t.startedAt ? Math.max(0, Math.round((Date.now()-t.startedAt)/1000)) : null });
    cleanupTransfer(t); renderTransferLive(); toast('Files received and saved on this device.', 'success'); loadDashboard(); loadHistory();
  }

  async function failOutgoing(t, reason, status='failed') {
    if (!t || ['completed','failed','cancelled'].includes(t.status)) return;
    t.status = status; tlog(t, 'Error: ' + reason); setNet(status === 'cancelled' ? 'Transfer cancelled' : 'Transfer failed', 'red');
    try { if (t.dc && t.dc.readyState === 'open') t.dc.send(JSON.stringify({type:'error', reason})); } catch(_){}
    try { await sendSignal('error', t, { reason }); } catch(_){}
    await postStatus(t, status, reason); updateHistoryEntry(t.transferUuid, { status, failure_reason: reason, completed_at: nowIso(), duration_seconds: t.startedAt ? Math.max(0, Math.round((Date.now()-t.startedAt)/1000)) : null });
    cleanupTransfer(t); renderTransferLive(); syncCreateButton(); toast(reason, 'error'); loadDashboard(); loadHistory();
  }
  async function failIncoming(t, reason, status='failed') {
    if (!t || ['completed','failed','cancelled'].includes(t.status)) return;
    t.status = status; tlog(t, 'Error: ' + reason); setNet(status === 'cancelled' ? 'Transfer cancelled' : 'Transfer failed', 'red'); setReceiveConn(status === 'cancelled' ? 'Cancelled' : 'Failed', 'red');
    try { if (t.dc && t.dc.readyState === 'open') t.dc.send(JSON.stringify({type:'error', reason})); } catch(_){}
    try { await sendSignal('error', t, { reason }); } catch(_){}
    await postStatus(t, status, reason); updateHistoryEntry(t.transferUuid, { status, failure_reason: reason, completed_at: nowIso(), duration_seconds: t.startedAt ? Math.max(0, Math.round((Date.now()-t.startedAt)/1000)) : null });
    cleanupTransfer(t); renderTransferLive(); toast(reason, 'error'); loadDashboard(); loadHistory();
  }
  async function cancelOutgoing() {
    const t = state.outgoing; if (!t) return; t.cancelled = true; t.status='cancelled'; tlog(t,'Cancelled by sender.');
    try { if (t.dc && t.dc.readyState === 'open') t.dc.send(JSON.stringify({type:'cancel'})); } catch(_){}
    try { await sendSignal('cancel', t, { reason:'Cancelled by sender' }); } catch(_){}
    await postStatus(t,'cancelled','Cancelled by sender'); updateHistoryEntry(t.transferUuid,{status:'cancelled',failure_reason:'Cancelled by sender',completed_at:nowIso()});
    cleanupTransfer(t); setNet('Cancelled','red'); renderTransferLive(); syncCreateButton(); toast('Transfer cancelled.'); loadDashboard(); loadHistory();
  }
  async function cancelIncoming() {
    const t = state.incoming; if (!t) return; t.cancelled = true; t.status='cancelled'; tlog(t,'Cancelled by receiver.');
    try { if (t.dc && t.dc.readyState === 'open') t.dc.send(JSON.stringify({type:'cancel'})); } catch(_){}
    try { await sendSignal('cancel', t, { reason:'Cancelled by receiver' }); } catch(_){}
    await postStatus(t,'cancelled','Cancelled by receiver'); updateHistoryEntry(t.transferUuid,{status:'cancelled',failure_reason:'Cancelled by receiver',completed_at:nowIso()});
    cleanupTransfer(t); setNet('Cancelled','red'); setReceiveConn('Cancelled','red'); renderTransferLive(); toast('Transfer cancelled.'); loadDashboard(); loadHistory();
  }
  async function onPeerCancel(t, reason) { if (t.kind==='outgoing') await failOutgoing(t, reason, 'cancelled'); else await failIncoming(t, reason, 'cancelled'); }
  async function onPeerError(t, reason) { if (t.kind==='outgoing') await failOutgoing(t, reason, 'failed'); else await failIncoming(t, reason, 'failed'); }

  function cleanupTransfer(t) { try { t.dc && t.dc.close(); } catch(_){} try { t.pc && t.pc.close(); } catch(_){} t.dc=null; t.pc=null; }

  function statusBadge(status) {
    const map = { pending:['pending','Pending'], accepted:['pending','Accepted'], connecting:['pending','Connecting'], transferring:['progress','Transferring'], completed:['completed','Completed'], failed:['failed','Failed'], cancelled:['cancelled','Cancelled'], rejected:['rejected','Rejected'], expired:['cancelled','Expired'] };
    const m = map[status] || ['pending', status]; return `<span class="status-pill status-${m[0]}"><span class="dot"></span>${esc(m[1])}</span>`;
  }

  function renderTransferLive() {
    renderOutgoing(); renderIncoming(); updateBadges();
  }

  function renderOutgoing() {
    const box = $('#outgoingBody'); const sub = $('#outgoingSub'); const cancelBtn = $('#cancelOutgoingBtn'); const t = state.outgoing;
    if (!t) { sub.textContent = 'No active outgoing transfer.'; cancelBtn.hidden = true; box.className='transfer-live empty-inline'; box.textContent='Pick files and create a code to start.'; return; }
    sub.textContent = `To ${t.peerName} · ${statusText(t.status)}`; cancelBtn.hidden = !['pending','accepted','connecting','transferring'].includes(t.status);
    box.className='transfer-live'; box.innerHTML = buildTransferHtml(t);
  }
  function renderIncoming() {
    const box = $('#incomingBody'); const sub = $('#incomingSub'); const cancelBtn = $('#cancelIncomingBtn'); const t = state.incoming;
    if (!t) { sub.textContent = 'No active incoming transfer.'; cancelBtn.hidden = true; box.className='transfer-live empty-inline'; box.textContent='Accepted transfers appear here.'; return; }
    sub.textContent = `From ${t.peerName} · ${statusText(t.status)}`; cancelBtn.hidden = !['pending','accepted','connecting','transferring'].includes(t.status);
    box.className='transfer-live'; box.innerHTML = buildTransferHtml(t);
  }
  function statusText(s) { return ({pending:'Waiting for receiver',accepted:'Accepted',connecting:'Connecting locally',transferring:'Transferring locally',completed:'Completed',failed:'Failed',cancelled:'Cancelled',rejected:'Rejected'}[s] || s); }
  function updateBadges() { const b=$('#receiveBadge'); if(b) b.hidden = true; }

  function buildTransferHtml(t) {
    const total = t.totalSize || t.filesMeta.reduce((a,b)=>a+(b.size||0),0) || 0;
    const done = t.bytesDone || 0; const pct = total > 0 ? Math.min(100, (done/total)*100) : (t.status==='completed'?100:0);
    const speed = t.speedBps ? fmtBytes(t.speedBps) + '/s' : '—';
    const eta = (t.speedBps && total > done && t.status==='transferring') ? fmtDuration((total-done)/t.speedBps) : '—';
    const files = (t.kind==='outgoing' ? t.files : (t.filesMeta||[])).map((f,i) => ({ name:f.name, size:f.size, path:f.path||f.name }));
    const rows = files.map((f,i) => { const st = fileStatus(t,i,f); return `<div class="transfer-file-row"><span class="transfer-file-name" title="${esc(f.path||f.name)}">${esc(f.name)}</span><span>${fmtBytes(f.size)}</span><span class="file-status ${st.cls}">${esc(st.label)}</span></div>`; }).join('');
    const log = t.logLines.slice(-6).map(l => `<div>${esc(l)}</div>`).join('');
    const note = t.kind==='incoming' ? '<div class="save-note"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" style="vertical-align:-2px;flex:none"><path d="M12 3v10m0 0l4-4m-4 4L8 9M5 17h14" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span>Files save to your browser Downloads folder.</span></div>' : '';
    return `<div class="transfer-top"><div class="transfer-peer"><div class="device-avatar" style="width:36px;height:36px">${deviceIcon('desktop')}</div><div><p class="transfer-peer-name">${esc(t.peerName || 'Peer')}</p><p class="transfer-peer-meta">Direct local Wi-Fi (WebRTC) · no cloud relay</p></div></div>${statusBadge(t.status)}</div>
      <div class="progress-wrap"><div class="progress-meta"><span>${esc(statusText(t.status))}</span><span>${pct.toFixed(1)}%</span></div><div class="progress-bar"><div class="progress-fill" style="width:${pct}%"></div></div>
      <div class="transfer-stats"><div class="transfer-stat"><span class="transfer-stat-label">Speed</span><span class="transfer-stat-value">${speed}</span></div><div class="transfer-stat"><span class="transfer-stat-label">ETA</span><span class="transfer-stat-value">${eta}</span></div><div class="transfer-stat"><span class="transfer-stat-label">Transferred</span><span class="transfer-stat-value">${fmtBytes(done)} / ${fmtBytes(total)}</span></div></div></div>
      <div class="transfer-files"><h4>Files</h4>${rows || '<div class="muted-note">No file metadata.</div>'}</div>${note}${log ? `<div class="log-box">${log}</div>`:''}`;
  }

  function fileStatus(t, index, f) {
    if (t.status === 'completed') return {label:'Done', cls:'done'};
    if (t.status === 'failed' || t.status === 'cancelled' || t.status === 'rejected') return {label:'Stopped', cls:''};
    if (t.kind === 'outgoing') { if (index < (t.currentFileId||0)) return {label:'Sent', cls:'done'}; if (index === (t.currentFileId||0) && t.status==='transferring') return {label:'Sending', cls:'active'}; return {label:'Queued', cls:''}; }
    const entry = t.incomingFiles.get(index); if (!entry) return {label:'Queued', cls:''}; if (entry.size > 0 && entry.receivedBytes >= entry.size) return {label:'Saved', cls:'done'}; if (entry.receivedBytes > 0) return {label:'Receiving', cls:'active'}; return {label:'Queued', cls:''};
  }

  /* HISTORY */
  function filteredHistory() {
    const h = state.history; let items = loadHistoryStore();
    if (h.direction !== 'all') items = items.filter(t => t.direction === h.direction);
    if (h.status) items = items.filter(t => t.status === h.status);
    if (h.q) { const q = h.q.toLowerCase(); items = items.filter(t => (t.first_file_name||'').toLowerCase().includes(q) || (t.files||[]).some(f => (f.name||f.original_name||'').toLowerCase().includes(q))); }
    if (h.from) items = items.filter(t => (t.created_at||'').slice(0,10) >= h.from);
    if (h.to) items = items.filter(t => (t.created_at||'').slice(0,10) <= h.to);
    return items;
  }
  async function loadHistory() {
    const b = $('#historyBody'); const h = state.history; const items = filteredHistory(); const total = items.length;
    const pages = Math.max(1, Math.ceil(total / h.perPage)); h.page = Math.min(h.page, pages);
    const startIdx = (h.page - 1) * h.perPage; const pageItems = items.slice(startIdx, startIdx + h.perPage);
    if (!pageItems.length) { b.innerHTML = '<tr><td colspan="6" class="table-empty">No transfers found.</td></tr>'; }
    else {
      b.innerHTML = pageItems.map(t => { const name = t.first_file_name || 'Transfer'; const more = (Number(t.file_count) > 1) ? ` <span style="color:var(--text-faint)">+${Number(t.file_count)-1}</span>` : ''; const peer = t.peer_name || '—'; const dir = t.direction === 'sent' ? 'Sent to' : 'Received from'; return `<tr data-detail="${esc(t.transfer_uuid)}"><td><div style="font-weight:500">${esc(name)}${more}</div><div style="font-size:.74rem;color:var(--text-faint)">${Number(t.file_count)} file${Number(t.file_count)===1?'':'s'} · ${esc(t.direction||'')}</div></td><td><span style="color:var(--text-faint);font-size:.74rem">${dir}</span> ${esc(peer)}</td><td>${fmtBytes(t.total_size)}</td><td>${statusBadge(t.status)}</td><td>${fmtDate(t.created_at)}</td><td><span style="color:var(--text-muted);font-size:.78rem">${esc(t.method || 'Direct Local Wi-Fi')}</span></td></tr>`; }).join('');
      $$('tr[data-detail]', b).forEach(tr => tr.addEventListener('click', () => openDetail(tr.dataset.detail)));
    }
    renderPagination(total, h.page, h.perPage);
  }
  function renderPagination(total, page, perPage) {
    const wrap = $('#historyPagination'); const pages = Math.max(1, Math.ceil(total / perPage)); const from = total ? ((page-1)*perPage + 1) : 0; const to = Math.min(total, page*perPage);
    wrap.innerHTML = `<div class="page-info">${total ? `Showing ${from}–${to} of ${total}` : 'No results'}</div><div class="page-btns"><button class="btn btn-secondary btn-sm" id="pgPrev" ${page<=1?'disabled':''}>Previous</button><button class="btn btn-secondary btn-sm" id="pgNext" ${page>=pages?'disabled':''}>Next</button></div>`;
    $('#pgPrev')?.addEventListener('click', () => { state.history.page = Math.max(1, page-1); loadHistory(); });
    $('#pgNext')?.addEventListener('click', () => { state.history.page = Math.min(pages, page+1); loadHistory(); });
  }
  async function openDetail(uuid) {
    const t = loadHistoryStore().find(x => x.transfer_uuid === uuid); if (!t) { toast('Transfer not found.', 'error'); return; }
    $('#detailTitle').textContent = (t.first_file_name || 'Transfer') + ((Number(t.file_count)>1)?` +${Number(t.file_count)-1} more`:'');
    const filesHtml = (t.files||[]).map(f => `<div class="detail-file"><span class="detail-file-name">${esc(f.name || f.original_name || 'file')}${(f.path && f.path!==(f.name||f.original_name)) ? `<div style="color:var(--text-faint);font-size:.72rem">${esc(f.path)}</div>`:''}</span><span class="detail-file-size">${fmtBytes(f.size || f.file_size || 0)}</span></div>`).join('');
    const peerLabel = t.direction === 'sent' ? 'To' : 'From';
    $('#detailBody').innerHTML = `<div class="detail-grid"><div class="detail-item"><span class="detail-label">Status</span><div class="detail-value">${statusBadge(t.status)}</div></div><div class="detail-item"><span class="detail-label">Transfer method</span><div class="detail-value">${esc(t.method || 'Direct Local Wi-Fi')}</div></div><div class="detail-item"><span class="detail-label">${peerLabel}</span><div class="detail-value">${esc(t.peer_name || '—')}</div></div><div class="detail-item"><span class="detail-label">Direction</span><div class="detail-value">${esc(t.direction || '—')}</div></div><div class="detail-item"><span class="detail-label">Total size</span><div class="detail-value">${fmtBytes(t.total_size)} (${t.file_count} file${Number(t.file_count)===1?'':'s'})</div></div><div class="detail-item"><span class="detail-label">Duration</span><div class="detail-value">${fmtDuration(t.duration_seconds)}</div></div><div class="detail-item"><span class="detail-label">Started / Requested</span><div class="detail-value">${fmtDate(t.created_at)}</div></div><div class="detail-item"><span class="detail-label">Completed</span><div class="detail-value">${fmtDate(t.completed_at)}</div></div></div>${t.failure_reason ? `<div class="detail-item" style="margin-top:8px"><span class="detail-label">Note</span><div class="detail-value" style="color:var(--red)">${esc(t.failure_reason)}</div></div>` : ''}<div class="detail-item" style="margin-top:8px"><span class="detail-label">Code / ID</span><div class="detail-value" style="font-family:var(--mono);font-size:.74rem;word-break:break-all">${esc(t.code || t.transfer_uuid)}</div></div><div class="detail-files"><h4>Files</h4>${filesHtml || '<div class="muted-note">No file metadata.</div>'}</div>`;
    $('#detailModal').classList.add('show'); $('#detailModal').setAttribute('aria-hidden','false');
  }
  function closeDetail() { $('#detailModal').classList.remove('show'); $('#detailModal').setAttribute('aria-hidden','true'); }

  function initHistoryPage() {
    $$('.seg[data-direction]').forEach(btn => btn.addEventListener('click', () => { $$('.seg[data-direction]').forEach(b => { b.classList.toggle('active', b===btn); b.setAttribute('aria-selected', b===btn?'true':'false'); }); state.history.direction = btn.dataset.direction; state.history.page = 1; loadHistory(); }));
    const ha=$('#historyApply'); if(ha) ha.addEventListener('click', () => { state.history.status = $('#historyStatus').value; state.history.q = $('#historySearch').value.trim(); state.history.from = $('#historyFrom').value; state.history.to = $('#historyTo').value; state.history.page = 1; loadHistory(); });
    const hs=$('#historySearch'); if(hs) hs.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#historyApply')?.click(); } });
    const chb=$('#clearHistoryBtn'); if(chb) chb.addEventListener('click', () => { if (!confirm('Clear transfer history from this browser?')) return; clearHistoryStore(); loadHistory(); loadDashboard(); toast('History cleared.'); });
  }

  document.addEventListener('DOMContentLoaded', () => { initTheme(); initApp(); });
})();
