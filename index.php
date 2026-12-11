<?php
declare(strict_types=1);
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('Expires: 0');
?><!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f5f5f7">
  <title>LocalLink</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/app.css?v=<?php echo @filemtime(__DIR__ . '/assets/css/app.css') ?: '1'; ?>">
  <style>
    body{margin:0}.mini{max-width:980px;margin:0 auto;padding:24px 18px 40px}.mini-top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:22px}.mini-brand{display:flex;align-items:center;gap:10px;font-weight:600;font-size:1.05rem}.mini-actions{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:18px 0 22px}.big-action{border:1px solid var(--line);background:var(--surface);border-radius:20px;padding:28px 20px;text-align:left;cursor:pointer;box-shadow:var(--shadow);transition:transform .12s ease,border-color .12s ease}.big-action:hover{transform:translateY(-1px);border-color:var(--line-strong)}.big-action.active{border-color:var(--text);box-shadow:0 0 0 1px var(--text) inset}.big-action h2{margin:6px 0 4px;font-size:1.35rem}.big-action p{margin:0;color:var(--text-muted);font-size:.92rem}.big-icon{width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:var(--surface-alt);color:var(--text)}.panel{margin-bottom:16px}.hidden{display:none!important}.mini-note{color:var(--text-muted);font-size:.82rem;margin-top:18px;text-align:center}.mini-foot{display:flex;justify-content:center;gap:10px;margin-top:10px}@media (max-width:700px){.mini-actions{grid-template-columns:1fr}.mini-top{align-items:flex-start}}
  </style>
</head>
<body>
  <div class="mini" id="app">
    <div class="mini-top">
      <div class="mini-brand">
        <div class="brand-mark small" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M7 7l10 10M17 7v6a4 4 0 01-4 4H7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></div>
        <span>LocalLink</span>
      </div>
      <div style="display:flex;align-items:center;gap:10px">
        <div class="network-pill" id="networkPill" title="Local transfer status"><span class="dot dot-neutral" id="networkDot"></span><span id="networkLabel">Local transfer ready</span></div>
        <button class="ghost-btn" id="themeToggle" title="Toggle theme" aria-label="Toggle theme"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" id="themeIcon"><path d="M12 3a7 7 0 100 14 7 7 0 000-14z" stroke="currentColor" stroke-width="1.5"/></svg></button>
      </div>
    </div>

    <div style="text-align:center;margin:10px 0 6px">
      <p class="eyebrow" style="margin:0 0 8px">Same Wi-Fi · direct transfer</p>
      <h1 style="margin:0;font-size:clamp(1.8rem,4vw,2.8rem);letter-spacing:-.02em">Send files. Receive files.</h1>
      <p style="color:var(--text-muted);margin:10px 0 0">No account. Pair with a code. Files move directly between devices.</p>
    </div>

    <div class="mini-actions">
      <button class="big-action active" id="modeSendBtn" data-mode="send">
        <div class="big-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 19V5M7 10l5-5 5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></div>
        <h2>Send</h2>
        <p>Pick files and create a code.</p>
      </button>
      <button class="big-action" id="modeReceiveBtn" data-mode="receive">
        <div class="big-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M12 5v14M7 14l5 5 5-5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></div>
        <h2>Receive</h2>
        <p>Enter a code and accept.</p>
      </button>
    </div>

    <!-- SEND -->
    <section id="page-send">
      <div class="panel">
        <div class="panel-head"><div><h2 class="panel-title">Send files</h2><p class="panel-sub">Choose files, create a code, share code with receiver.</p></div></div>
        <label class="field" style="margin-bottom:14px"><span>Your device name</span><input type="text" id="deviceNameInput" maxlength="100" placeholder="My device"></label>
        <div class="dropzone" id="dropzone" tabindex="0" role="button" aria-label="Choose files to send">
          <input type="file" id="fileInput" multiple hidden>
          <input type="file" id="folderInput" webkitdirectory directory multiple hidden>
          <div class="dropzone-icon" aria-hidden="true"><svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M12 16V4M7 9l5-5 5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M4 20h16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></div>
          <p class="dropzone-title">Drop files here</p>
          <p class="dropzone-sub">or choose files / folder</p>
          <div class="dropzone-actions">
            <button class="btn btn-secondary btn-sm" id="pickFilesBtn" type="button">Choose files</button>
            <button class="btn btn-ghost btn-sm" id="pickFolderBtn" type="button">Choose folder</button>
          </div>
        </div>
        <div class="file-list-wrap">
          <div class="file-list-head"><span id="fileListSummary">No files selected</span><button class="btn btn-ghost btn-sm" id="clearFilesBtn" type="button" hidden>Clear</button></div>
          <div class="file-list" id="fileList"></div>
        </div>
        <div class="send-actions" style="margin-top:14px">
          <button class="btn btn-primary btn-full" id="createCodeBtn" disabled>Create transfer code</button>
        </div>
        <div class="selected-receiver" id="codeBox" hidden style="margin-top:14px">
          <p class="label">Transfer code</p>
          <div class="selected-receiver-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px">
            <div>
              <div id="transferCodeValue" style="font-size:1.8rem;font-weight:700;letter-spacing:.12em"></div>
              <p class="muted-note" id="codeHint" style="margin-top:6px">Waiting for receiver to enter this code…</p>
            </div>
            <button class="btn btn-secondary btn-sm" id="copyCodeBtn" type="button">Copy</button>
          </div>
        </div>
      </div>

      <div class="panel" id="outgoingPanel">
        <div class="panel-head"><div><h2 class="panel-title">Outgoing transfer</h2><p class="panel-sub" id="outgoingSub">No active outgoing transfer.</p></div><div class="panel-head-actions"><button class="btn btn-secondary btn-sm" id="cancelOutgoingBtn" hidden>Cancel</button></div></div>
        <div id="outgoingBody" class="transfer-live empty-inline">Pick files and create a code to start.</div>
      </div>
    </section>

    <!-- RECEIVE -->
    <section id="page-receive" class="hidden">
      <div class="panel">
        <div class="panel-head"><div><h2 class="panel-title">Receive files</h2><p class="panel-sub">Enter the code from sender.</p></div></div>
        <div class="this-device-card">
          <label class="field compact"><span>Your device name</span><input type="text" id="deviceNameInputReceive" maxlength="100" placeholder="My device"></label>
          <label class="field" style="margin-top:12px"><span>Transfer code</span>
            <div class="field-row">
              <input type="text" id="receiveCodeInput" maxlength="12" placeholder="ABCD2345" style="text-transform:uppercase;letter-spacing:.08em">
              <button class="btn btn-primary btn-sm" id="lookupCodeBtn" type="button">Look up</button>
            </div>
          </label>
          <div class="status-row" style="margin-top:12px"><span class="status-pill status-online"><span class="dot dot-green"></span>Ready</span><span class="status-pill" id="receiveConnPill"><span class="dot dot-neutral"></span>Waiting for code</span></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head"><div><h2 class="panel-title">Incoming request</h2><p class="panel-sub">Review files, then accept.</p></div></div>
        <div id="incomingList" class="incoming-list"><div class="empty-inline">No transfer code looked up yet.</div></div>
      </div>

      <div class="panel">
        <div class="panel-head"><div><h2 class="panel-title">Incoming transfer</h2><p class="panel-sub" id="incomingSub">No active incoming transfer.</p></div><div class="panel-head-actions"><button class="btn btn-secondary btn-sm" id="cancelIncomingBtn" hidden>Cancel</button></div></div>
        <div id="incomingBody" class="transfer-live empty-inline">Accepted transfers appear here.</div>
      </div>
    </section>

    <div class="mini-foot">
      <button class="btn btn-ghost btn-sm" id="toggleHistoryBtn" type="button">History</button>
    </div>
    <section id="historySection" class="hidden" style="margin-top:14px">
      <div class="panel">
        <div class="panel-head"><div><h2 class="panel-title">Transfer history</h2><p class="panel-sub">Saved locally in this browser only.</p></div><div class="panel-head-actions"><button class="btn btn-secondary btn-sm" id="clearHistoryBtn" type="button">Clear</button></div></div>
        <div class="history-toolbar">
          <div class="segmented" role="tablist" aria-label="History direction">
            <button class="seg active" data-direction="all" role="tab" aria-selected="true">All</button>
            <button class="seg" data-direction="sent" role="tab" aria-selected="false">Sent</button>
            <button class="seg" data-direction="received" role="tab" aria-selected="false">Received</button>
          </div>
          <div class="filters">
            <label class="filter-field"><span>Search</span><input type="text" id="historySearch" placeholder="Filename"></label>
            <label class="filter-field"><span>Status</span><select id="historyStatus"><option value="">All</option><option value="completed">Completed</option><option value="failed">Failed</option><option value="cancelled">Cancelled</option><option value="rejected">Rejected</option></select></label>
            <label class="filter-field"><span>From</span><input type="date" id="historyFrom"></label>
            <label class="filter-field"><span>To</span><input type="date" id="historyTo"></label>
            <button class="btn btn-secondary btn-sm" id="historyApply">Apply</button>
          </div>
        </div>
        <div class="table-wrap"><table class="table"><thead><tr><th>File</th><th>Peer</th><th>Size</th><th>Status</th><th>Date</th><th>Method</th></tr></thead><tbody id="historyBody"><tr><td colspan="6" class="table-empty">No history yet.</td></tr></tbody></table></div>
        <div class="pagination" id="historyPagination"></div>
      </div>
    </section>

    <p class="mini-note">Files transfer directly over local WebRTC. Server only coordinates code/signaling. History stays in this browser.</p>
  </div>

  <div class="modal" id="detailModal" aria-hidden="true">
    <div class="modal-backdrop" id="detailBackdrop"></div>
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="detailTitle">
      <div class="modal-head"><div><p class="eyebrow">Transfer details</p><h3 id="detailTitle" class="modal-title">Transfer</h3></div><button class="ghost-btn" id="detailClose" aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button></div>
      <div class="modal-body" id="detailBody"></div>
    </div>
  </div>
  <div class="toast-wrap" id="toastWrap" aria-live="polite" aria-atomic="true"></div>
  <script>window.LL = { page: 'app' };</script>
  <script src="assets/js/app.js?v=<?php echo @filemtime(__DIR__ . '/assets/js/app.js') ?: '1'; ?>"></script>
</body>
</html>
