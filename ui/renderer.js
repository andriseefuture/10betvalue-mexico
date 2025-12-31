// State
let botRunning = false;
let logCount = 0;
let accounts = [];

// DOM Elements
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const saveBtn = document.getElementById('saveBtn');
const clearLogsBtn = document.getElementById('clearLogsBtn');
const accountsBtn = document.getElementById('accountsBtn');
const logsContent = document.getElementById('logsContent');
const statusIndicator = document.getElementById('statusIndicator');
const logCountEl = document.getElementById('logCount');

// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tabName = btn.dataset.tab;
    
    // Update tab buttons
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    
    // Update tab content
    document.querySelectorAll('.tab-content').forEach(content => {
      content.classList.remove('active');
    });
    document.getElementById(`${tabName}-tab`).classList.add('active');
  });
});

// Load settings on startup
window.addEventListener('DOMContentLoaded', async () => {
  await loadSettings();
  await loadAccounts();
});

async function loadSettings() {
  try {
    const result = await window.electronAPI.loadSettings();
    
    if (result.success) {
      const s = result.settings;
      
      // Proxy settings
      document.getElementById('proxyHost').value = s.PROXY_HOST || '';
      document.getElementById('proxyPort').value = s.PROXY_PORT || '';
      document.getElementById('proxyUsername').value = s.PROXY_USERNAME || '';
      document.getElementById('proxyPassword').value = s.PROXY_PASSWORD || '';
      document.getElementById('targetUrl').value = s.TARGET_URL || '';
      
      // Betting settings
      document.getElementById('betValue').value = s.BET_VALUE || '0.1';
      document.getElementById('minBalance').value = s.MIN_BALANCE || s.BET_VALUE || '0.1';
      document.getElementById('minOdd').value = s.MIN_ODD || '1.0';
      document.getElementById('maxOdd').value = s.MAX_ODD || '10.0';
      document.getElementById('delayBets').value = s.DELAY_BETWEEN_BETS || '2000';
      document.getElementById('loopDelay').value = s.LOOP_DELAY || '30000';
      document.getElementById('checkDuplicates').checked = s.CHECK_DUPLICATE_BETS !== 'false';
      
      // Asian Handicap settings
      document.getElementById('ahAll').checked = s.AH_ACCEPT_ALL === 'true';
      
      // API settings
      document.getElementById('betburgerToken').value = s.BETBURGER_ACCESS_TOKEN || '';
      document.getElementById('enableValuebet').checked = s.ENABLE_VALUEBET !== 'false';
      document.getElementById('enableSurebet').checked = s.ENABLE_SUREBET === 'true';
      
      if (result.isTemplate) {
        addLog('warning', 'First run - please configure settings and save.');
      } else {
        addLog('success', 'Settings loaded');
      }
    } else {
      addLog('error', `Failed to load settings: ${result.error}`);
    }
  } catch (error) {
    addLog('error', `Error loading settings: ${error.message}`);
  }
}

async function loadAccounts() {
  try {
    const result = await window.electronAPI.loadAccounts();
    
    if (result.success && result.accounts) {
      accounts = result.accounts;
      addLog('success', `Loaded ${accounts.length} account(s)`);
    } else {
      accounts = [];
      if (result.error) {
        addLog('warning', 'No accounts file found. Click "Accounts" to add accounts.');
      }
    }
  } catch (error) {
    addLog('error', `Error loading accounts: ${error.message}`);
  }
}

// Save settings
saveBtn.addEventListener('click', async () => {
  const settings = {
    PROXY_HOST: document.getElementById('proxyHost').value,
    PROXY_PORT: document.getElementById('proxyPort').value,
    PROXY_USERNAME: document.getElementById('proxyUsername').value,
    PROXY_PASSWORD: document.getElementById('proxyPassword').value,
    PROXY_PROTOCOL: 'http',
    TARGET_URL: document.getElementById('targetUrl').value,
    HEADLESS: 'false',
    LOGIN_MAX_RETRIES: '3', // Hardcoded default, not exposed in UI
    BETBURGER_ACCESS_TOKEN: document.getElementById('betburgerToken').value,
    BET_VALUE: document.getElementById('betValue').value,
    DELAY_BETWEEN_BETS: document.getElementById('delayBets').value,
    MIN_ODD: document.getElementById('minOdd').value,
    MAX_ODD: document.getElementById('maxOdd').value,
    LOOP_DELAY: document.getElementById('loopDelay').value,
    MIN_BALANCE: document.getElementById('minBalance').value,
    CHECK_DUPLICATE_BETS: document.getElementById('checkDuplicates').checked ? 'true' : 'false',
    AH_ACCEPT_ALL: document.getElementById('ahAll').checked ? 'true' : 'false',
    ENABLE_VALUEBET: document.getElementById('enableValuebet').checked ? 'true' : 'false',
    ENABLE_SUREBET: document.getElementById('enableSurebet').checked ? 'true' : 'false',
  };
  
  try {
    const result = await window.electronAPI.saveSettings(settings);
    
    if (result.success) {
      addLog('success', '✓ Settings saved');
      saveBtn.textContent = 'Saved!';
      setTimeout(() => {
        saveBtn.textContent = 'Save';
      }, 2000);
    } else {
      addLog('error', `Failed to save settings: ${result.error}`);
    }
  } catch (error) {
    addLog('error', `Error saving settings: ${error.message}`);
  }
});

// Start bot
startBtn.addEventListener('click', () => {
  window.electronAPI.startBot();
  startBtn.disabled = true;
  stopBtn.disabled = false;
});

// Stop bot
stopBtn.addEventListener('click', () => {
  window.electronAPI.stopBot();
  startBtn.disabled = false;
  stopBtn.disabled = true;
});

// Clear logs
clearLogsBtn.addEventListener('click', () => {
  logsContent.innerHTML = '';
  logCount = 0;
  updateLogCount();
  addLog('info', 'Logs cleared');
});

// Accounts modal
const accountsModal = document.getElementById('accountsModal');
const closeModal = document.getElementById('closeModal');
const cancelAccountsBtn = document.getElementById('cancelAccountsBtn');
const saveAccountsBtn = document.getElementById('saveAccountsBtn');
const addAccountBtn = document.getElementById('addAccountBtn');
const accountsList = document.getElementById('accountsList');

accountsBtn.addEventListener('click', () => {
  renderAccountsList();
  accountsModal.classList.add('show');
});

closeModal.addEventListener('click', () => {
  accountsModal.classList.remove('show');
});

cancelAccountsBtn.addEventListener('click', () => {
  accountsModal.classList.remove('show');
});

addAccountBtn.addEventListener('click', () => {
  accounts.push({ email: '', password: '', headless: false });
  renderAccountsList();
});

saveAccountsBtn.addEventListener('click', async () => {
  // Collect data from form
  const accountItems = accountsList.querySelectorAll('.account-item');
  const updatedAccounts = [];
  
  accountItems.forEach((item, index) => {
    const email = item.querySelector('.account-email').value;
    const password = item.querySelector('.account-password').value;
    const headless = item.querySelector('.account-headless').checked;
    
    if (email && password) {
      updatedAccounts.push({ email, password, headless });
    }
  });
  
  try {
    const result = await window.electronAPI.saveAccounts(updatedAccounts);
    
    if (result.success) {
      accounts = updatedAccounts;
      addLog('success', `✓ Saved ${accounts.length} account(s)`);
      accountsModal.classList.remove('show');
    } else {
      addLog('error', `Failed to save accounts: ${result.error}`);
    }
  } catch (error) {
    addLog('error', `Error saving accounts: ${error.message}`);
  }
});

function renderAccountsList() {
  accountsList.innerHTML = '';
  
  if (accounts.length === 0) {
    accountsList.innerHTML = '<p style="color: #666; font-size: 10px; text-align: center; padding: 20px;">No accounts. Click "Add Account" to create one.</p>';
    return;
  }
  
  accounts.forEach((account, index) => {
    const accountItem = document.createElement('div');
    accountItem.className = 'account-item';
    accountItem.innerHTML = `
      <div class="account-header">
        <span class="account-number">Account ${index + 1}</span>
        <button class="account-remove" data-index="${index}">Remove</button>
      </div>
      <div class="form-group">
        <label>Email</label>
        <input type="email" class="account-email" value="${account.email || ''}" placeholder="account@example.com">
      </div>
      <div class="form-group">
        <label>Password</label>
        <input type="password" class="account-password" value="${account.password || ''}" placeholder="password">
      </div>
      <div class="form-group">
        <label class="checkbox-label">
          <input type="checkbox" class="account-headless" ${account.headless ? 'checked' : ''}>
          Run in headless mode
        </label>
      </div>
    `;
    
    accountsList.appendChild(accountItem);
  });
  
  // Add remove button handlers
  accountsList.querySelectorAll('.account-remove').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const index = parseInt(e.target.dataset.index);
      accounts.splice(index, 1);
      renderAccountsList();
    });
  });
}

// Listen for logs
window.electronAPI.onLog((data) => {
  addLog(data.type, data.message);
});

// Listen for bot status
window.electronAPI.onBotStatus((data) => {
  botRunning = data.running;
  
  if (botRunning) {
    statusIndicator.classList.add('running');
    statusIndicator.querySelector('.status-text').textContent = 'Running';
  } else {
    statusIndicator.classList.remove('running');
    statusIndicator.querySelector('.status-text').textContent = 'Stopped';
  }
});

// Batch log updates for better performance
let logQueue = [];
let logBatchTimeout = null;

function addLog(type, message) {
  logQueue.push({ type, message, time: new Date() });
  
  // Debounce batch processing
  if (!logBatchTimeout) {
    logBatchTimeout = setTimeout(processBatchedLogs, 300);
  }
}

function processBatchedLogs() {
  if (logQueue.length === 0) {
    logBatchTimeout = null;
    return;
  }
  
  // Use DocumentFragment for efficient batch DOM updates
  const fragment = document.createDocumentFragment();
  
  logQueue.forEach(({ type, message, time }) => {
    const timeStr = time.toLocaleTimeString('en-GB', { hour12: false });
    
    const logEntry = document.createElement('div');
    logEntry.className = `log-entry ${type}`;
    logEntry.innerHTML = `
      <span class="log-time">${timeStr}</span>
      <span class="log-message">${escapeHtml(message)}</span>
    `;
    
    fragment.appendChild(logEntry);
    logCount++;
  });
  
  // Single DOM update instead of multiple
  logsContent.appendChild(fragment);
  
  // Clean up old logs in batches - keep only 300 for better performance
  const MAX_LOGS = 300;
  const excessLogs = logsContent.children.length - MAX_LOGS;
  if (excessLogs > 0) {
    // Remove in chunks for better performance
    const fragment = document.createDocumentFragment();
    for (let i = excessLogs; i < logsContent.children.length; i++) {
      fragment.appendChild(logsContent.children[i].cloneNode(true));
    }
    logsContent.innerHTML = ''; // Clear all at once
    logsContent.appendChild(fragment);
    logCount = MAX_LOGS;
  }
  
  // Single scroll operation
  logsContent.scrollTop = logsContent.scrollHeight;
  updateLogCount();
  
  // Clear queue
  logQueue = [];
  logBatchTimeout = null;
}

function updateLogCount() {
  logCountEl.textContent = `${logCount} ${logCount === 1 ? 'entry' : 'entries'}`;
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Close modal when clicking outside
accountsModal.addEventListener('click', (e) => {
  if (e.target === accountsModal) {
    accountsModal.classList.remove('show');
  }
});


