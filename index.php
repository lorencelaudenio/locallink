<?php
declare(strict_types=1);
require_once __DIR__ . '/includes/auth.php';
start_session();
$user = current_user();
if (!$user) { header('Location: auth.php'); exit; }
$csrf = ensure_csrf();
$initial = strtoupper(mb_substr($user['name'], 0, 1));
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
  <link rel="stylesheet" href="assets/css/app.css">
</head>
<body>
  <div class="app" id="app">
    <aside class="sidebar">
      <div class="sidebar-top">
        <div class="brand-mark small" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M7 7l10 10M17 7v6a4 4 0 01-4 4H7" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>
        </div>
        <span class="sidebar-brand">LocalLink</span>
      </div>

      <nav class="nav" aria-label="Main">
        <button class="nav-item active" data-page="dashboard">
          <span class="nav-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.5"/><rect x="13" y="3" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.5"/><rect x="3" y="13" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.5"/><rect x="13" y="13" width="8" height="8" rx="2" stroke="currentColor" stroke-width="1.5"/></svg></span>
          <span>Dashboard</span>
        </button>
        <button class="nav-item" data-page="send">
          <span class="nav-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 19V5M7 10l5-5 5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span>
          <span>Send files</span>
        </button>
        <button class="nav-item" data-page="receive">
          <span class="nav-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M12 5v14M7 14l5 5 5-5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span>
          <span>Receive files</span>
          <span class="nav-badge" id="receiveBadge" hidden>0</span>
        </button>
        <button class="nav-item" data-page="history">
          <span class="nav-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8" stroke="currentColor" stroke-width="1.5"/><path d="M12 8v4l3 2" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span>
          <span>History</span>
        </button>
      </nav>

      <div class="sidebar-bottom">
        <div class="device-mini" id="thisDeviceMini">
          <div class="device-mini-icon" id="thisDeviceIcon" aria-hidden="true"></div>
          <div class="device-mini-meta">
            <p class="device-mini-name" id="thisDeviceName">This device</p>
            <p class="device-mini-sub" id="thisDeviceSub">Registering…</p>
          </div>
        </div>
        <div class="sidebar-actions">
          <button class="ghost-btn" id="themeToggle" title="Toggle theme" aria-label="Toggle theme">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" id="themeIcon"><path d="M12 3a7 7 0 100 14 7 7 0 000-14z" stroke="currentColor" stroke-width="1.5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          </button>
          <button class="ghost-btn" id="logoutBtn" title="Sign out" aria-label="Sign out">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          </button>
        </div>
      </div>
    </aside>

    <main class="main">
      <header class="topbar">
        <div>
          <p class="eyebrow" id="pageEyebrow">Overview</p>
          <h1 class="page-title" id="pageTitle">Dashboard</h1>
        </div>
        <div class="topbar-right">
          <div class="network-pill" id="networkPill" title="Local transfer status">
            <span class="dot dot-neutral" id="networkDot"></span>
            <span id="networkLabel">Local transfer ready</span>
          </div>
          <div class="avatar" title="<?php echo htmlspecialchars($user['name'], ENT_QUOTES, 'UTF-8'); ?>"><?php echo htmlspecialchars($initial, ENT_QUOTES, 'UTF-8'); ?></div>
        </div>
      </header>

      <!-- DASHBOARD -->
      <section class="page active" id="page-dashboard">
        <div class="stats-grid">
          <div class="stat-card">
            <p class="stat-label">Files sent</p>
            <p class="stat-value" id="statSent">0</p>
            <p class="stat-sub" id="statSentBytes">0 B transferred</p>
          </div>
          <div class="stat-card">
            <p class="stat-label">Files received</p>
            <p class="stat-value" id="statReceived">0</p>
            <p class="stat-sub" id="statReceivedBytes">0 B transferred</p>
          </div>
          <div class="stat-card">
            <p class="stat-label">Total volume</p>
            <p class="stat-value" id="statVolume">0 B</p>
            <p class="stat-sub">Across completed transfers</p>
          </div>
          <div class="stat-card">
            <p class="stat-label">Active transfers</p>
            <p class="stat-value" id="statActive">0</p>
            <p class="stat-sub">Pending or in progress</p>
          </div>
        </div>

        <div class="panel-grid">
          <div class="panel">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Available devices</h2>
                <p class="panel-sub">Devices on your account currently on this site. Connect them to the same Wi-Fi for local transfer.</p>
              </div>
              <button class="btn btn-secondary btn-sm" id="refreshDevicesBtn">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true" style="vertical-align:-2px"><path d="M4 4v5h.582m14.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-13.357 2m13.357-2H15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                Refresh
              </button>
            </div>
            <div class="device-grid" id="dashboardDevices">
              <div class="empty-inline">Looking for devices…</div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Recent transfers</h2>
                <p class="panel-sub">Your latest activity.</p>
              </div>
              <button class="btn btn-ghost btn-sm" data-go="history">View all</button>
            </div>
            <div class="recent-list" id="recentList">
              <div class="empty-inline">No transfers yet.</div>
            </div>
          </div>
        </div>
      </section>

      <!-- SEND -->
      <section class="page" id="page-send">
        <div class="send-layout">
          <div class="panel">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Choose files</h2>
                <p class="panel-sub">Files stay on your device until a direct local connection is established.</p>
              </div>
            </div>

            <div class="dropzone" id="dropzone" tabindex="0" role="button" aria-label="Choose files to send">
              <input type="file" id="fileInput" multiple hidden>
              <input type="file" id="folderInput" webkitdirectory directory multiple hidden>
              <div class="dropzone-icon" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none"><path d="M12 16V4M7 9l5-5 5 5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><path d="M4 20h16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
              </div>
              <p class="dropzone-title">Drop files here</p>
              <p class="dropzone-sub">or choose files / a folder from this device</p>
              <div class="dropzone-actions">
                <button class="btn btn-secondary btn-sm" id="pickFilesBtn" type="button">Choose files</button>
                <button class="btn btn-ghost btn-sm" id="pickFolderBtn" type="button">Choose folder</button>
              </div>
            </div>

            <div class="file-list-wrap">
              <div class="file-list-head">
                <span id="fileListSummary">No files selected</span>
                <button class="btn btn-ghost btn-sm" id="clearFilesBtn" type="button" hidden>Clear</button>
              </div>
              <div class="file-list" id="fileList"></div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Send to</h2>
                <p class="panel-sub">Select a device on your account. The receiver must accept before transfer starts.</p>
              </div>
              <button class="btn btn-secondary btn-sm" id="refreshDevicesBtn2">Refresh</button>
            </div>

            <div class="device-select-list" id="sendDeviceList">
              <div class="empty-inline">Looking for devices…</div>
            </div>

            <div class="selected-receiver" id="selectedReceiver" hidden>
              <p class="label">Selected recipient</p>
              <div class="selected-receiver-card" id="selectedReceiverCard"></div>
            </div>

            <div class="send-actions">
              <button class="btn btn-primary btn-full" id="sendRequestBtn" disabled>Send transfer request</button>
              <p class="muted-note">The server coordinates the request. File bytes go directly over local WebRTC.</p>
            </div>
          </div>
        </div>

        <div class="panel" id="outgoingPanel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Outgoing transfer</h2>
              <p class="panel-sub" id="outgoingSub">No active outgoing transfer.</p>
            </div>
            <div class="panel-head-actions">
              <button class="btn btn-secondary btn-sm" id="cancelOutgoingBtn" hidden>Cancel</button>
            </div>
          </div>
          <div id="outgoingBody" class="transfer-live empty-inline">Pick files and a recipient to start.</div>
        </div>
      </section>

      <!-- RECEIVE -->
      <section class="page" id="page-receive">
        <div class="receive-layout">
          <div class="panel">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">This device</h2>
                <p class="panel-sub">Keep this page open to receive transfer requests.</p>
              </div>
            </div>
            <div class="this-device-card">
              <div class="this-device-main">
                <div class="device-icon-lg" id="receiveDeviceIcon"></div>
                <div>
                  <p class="this-device-name" id="receiveDeviceName">This device</p>
                  <p class="this-device-meta" id="receiveDeviceMeta">Detecting…</p>
                  <div class="status-row">
                    <span class="status-pill status-online"><span class="dot dot-green"></span>Online</span>
                    <span class="status-pill" id="receiveConnPill"><span class="dot dot-neutral"></span>Waiting for requests</span>
                  </div>
                </div>
              </div>
              <label class="field compact">
                <span>Device name</span>
                <div class="field-row">
                  <input type="text" id="deviceNameInput" maxlength="100" placeholder="My device">
                  <button class="btn btn-secondary btn-sm" id="saveDeviceNameBtn" type="button">Save</button>
                </div>
              </label>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <div>
                <h2 class="panel-title">Incoming requests</h2>
                <p class="panel-sub">Accept to connect directly to the sender. Reject to decline.</p>
              </div>
            </div>
            <div id="incomingList" class="incoming-list">
              <div class="empty-inline">No incoming requests.</div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Incoming transfer</h2>
              <p class="panel-sub" id="incomingSub">No active incoming transfer.</p>
            </div>
            <div class="panel-head-actions">
              <button class="btn btn-secondary btn-sm" id="cancelIncomingBtn" hidden>Cancel</button>
            </div>
          </div>
          <div id="incomingBody" class="transfer-live empty-inline">Accepted transfers appear here.</div>
        </div>
      </section>

      <!-- HISTORY -->
      <section class="page" id="page-history">
        <div class="panel">
          <div class="panel-head">
            <div>
              <h2 class="panel-title">Transfer history</h2>
              <p class="panel-sub">Metadata only. No file contents are stored on the server.</p>
            </div>
          </div>

          <div class="history-toolbar">
            <div class="segmented" role="tablist" aria-label="History direction">
              <button class="seg active" data-direction="sent" role="tab" aria-selected="true">Sent</button>
              <button class="seg" data-direction="received" role="tab" aria-selected="false">Received</button>
            </div>
            <div class="filters">
              <label class="filter-field">
                <span>Search file</span>
                <input type="text" id="historySearch" placeholder="Filename">
              </label>
              <label class="filter-field">
                <span>Status</span>
                <select id="historyStatus">
                  <option value="">All statuses</option>
                  <option value="completed">Completed</option>
                  <option value="failed">Failed</option>
                  <option value="cancelled">Cancelled</option>
                  <option value="rejected">Rejected</option>
                  <option value="pending">Pending</option>
                  <option value="transferring">Transferring</option>
                </select>
              </label>
              <label class="filter-field">
                <span>From</span>
                <input type="date" id="historyFrom">
              </label>
              <label class="filter-field">
                <span>To</span>
                <input type="date" id="historyTo">
              </label>
              <button class="btn btn-secondary btn-sm" id="historyApply">Apply</button>
            </div>
          </div>

          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th>File</th>
                  <th>Peer device</th>
                  <th>Size</th>
                  <th>Status</th>
                  <th>Date</th>
                  <th>Method</th>
                </tr>
              </thead>
              <tbody id="historyBody">
                <tr><td colspan="6" class="table-empty">No history yet.</td></tr>
              </tbody>
            </table>
          </div>
          <div class="pagination" id="historyPagination"></div>
        </div>
      </section>
    </main>
  </div>

  <!-- Transfer detail modal -->
  <div class="modal" id="detailModal" aria-hidden="true">
    <div class="modal-backdrop" id="detailBackdrop"></div>
    <div class="modal-card" role="dialog" aria-modal="true" aria-labelledby="detailTitle">
      <div class="modal-head">
        <div>
          <p class="eyebrow">Transfer details</p>
          <h3 id="detailTitle" class="modal-title">Transfer</h3>
        </div>
        <button class="ghost-btn" id="detailClose" aria-label="Close"><svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button>
      </div>
      <div class="modal-body" id="detailBody"></div>
    </div>
  </div>

  <div class="toast-wrap" id="toastWrap" aria-live="polite" aria-atomic="true"></div>

  <script>
    window.LL = {
      csrf: <?php echo json_encode($csrf); ?>,
      user: <?php echo json_encode($user, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); ?>,
      page: 'app'
    };
  </script>
  <script src="assets/js/app.js"></script>
</body>
</html>
