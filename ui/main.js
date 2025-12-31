import { app, BrowserWindow, ipcMain } from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow;
let botProcess = null;

// Get user data directory for storing settings
const userDataPath = app.getPath('userData');
const settingsPath = path.join(userDataPath, 'settings.json');
const accountsPath = path.join(userDataPath, 'accounts.json');

// Get Documents folder for data files (cookies, valuebets, etc.)
const documentsPath = app.getPath('documents');
const dataFolderPath = path.join(documentsPath, '10Bet Data');

// Create data folder if it doesn't exist
async function ensureDataFolder() {
  try {
    await fs.mkdir(dataFolderPath, { recursive: true });
    console.log('Data folder created/verified at:', dataFolderPath);
  } catch (error) {
    console.error('Failed to create data folder:', error);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 550,
    height: 650,
    minWidth: 500,
    minHeight: 600,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
    autoHideMenuBar: true,
    backgroundColor: '#1a1a1a',
    title: '10Bet',
  });

  mainWindow.loadFile(path.join(__dirname, 'index.html'));
  
  // Open DevTools in development
  // mainWindow.webContents.openDevTools();
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// IPC Handlers
ipcMain.handle('load-settings', async () => {
  try {
    const settingsData = await fs.readFile(settingsPath, 'utf-8');
    const settings = JSON.parse(settingsData);
    return { success: true, settings };
  } catch (error) {
    // Return default settings if file doesn't exist
    const defaultSettings = {
      PROXY_HOST: '',
      PROXY_PORT: '',
      PROXY_USERNAME: '',
      PROXY_PASSWORD: '',
      PROXY_PROTOCOL: 'http',
      TARGET_URL: '',
      HEADLESS: 'false',
      LOGIN_MAX_RETRIES: '3',
      BETBURGER_ACCESS_TOKEN: '',
      BET_VALUE: '0.1',
      DELAY_BETWEEN_BETS: '2000',
      MIN_ODD: '1.0',
      MAX_ODD: '10.0',
      LOOP_DELAY: '30000',
      MIN_BALANCE: '0.1',
      CHECK_DUPLICATE_BETS: 'true',
      AH_ACCEPT_ALL: 'false',
    };
    return { success: true, settings: defaultSettings, isTemplate: true };
  }
});

ipcMain.handle('save-settings', async (event, settings) => {
  try {
    // Save settings as JSON
    await fs.writeFile(settingsPath, JSON.stringify(settings, null, 2), 'utf-8');
    
    // Also set process.env for the bot to use
    Object.keys(settings).forEach(key => {
      process.env[key] = settings[key];
    });
    
    // Set BETBURGER_URL
    process.env.BETBURGER_URL = 'https://www.betburger.com/api/v1/arbs';
    
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle('load-accounts', async () => {
  try {
    const accountsContent = await fs.readFile(accountsPath, 'utf-8');
    const accounts = JSON.parse(accountsContent);
    
    return { success: true, accounts };
  } catch (error) {
    return { success: false, error: error.message, accounts: [] };
  }
});

ipcMain.handle('save-accounts', async (event, accounts) => {
  try {
    await fs.writeFile(accountsPath, JSON.stringify(accounts, null, 2), 'utf-8');
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.on('start-bot', async (event) => {
  if (botProcess) {
    event.reply('log', { type: 'warning', message: 'Bot is already running!' });
    return;
  }

  try {
    // Ensure data folder exists
    await ensureDataFolder();
    
    // Load settings first
    let settings = {};
    try {
      const settingsData = await fs.readFile(settingsPath, 'utf-8');
      settings = JSON.parse(settingsData);
    } catch (err) {
      event.reply('log', { type: 'error', message: 'No settings configured. Please configure settings and save first.' });
      event.reply('bot-status', { running: false });
      return;
    }

    // Load process.env with settings
    Object.keys(settings).forEach(key => {
      process.env[key] = settings[key];
    });
    
    // Set BETBURGER_URL and DATA_FOLDER_PATH
    process.env.BETBURGER_URL = 'https://www.betburger.com/api/v1/arbs';
    process.env.DATA_FOLDER_PATH = dataFolderPath;
    
    event.reply('log', { type: 'info', message: `📁 Data folder: ${dataFolderPath}` });
    
    // Load accounts
    let accounts = [];
    try {
      const accountsContent = await fs.readFile(accountsPath, 'utf-8');
      accounts = JSON.parse(accountsContent);
    } catch (err) {
      event.reply('log', { type: 'error', message: 'No accounts configured. Please add accounts first.' });
      event.reply('bot-status', { running: false });
      return;
    }

    if (accounts.length === 0) {
      event.reply('log', { type: 'error', message: 'No accounts configured. Please add accounts first.' });
      event.reply('bot-status', { running: false });
      return;
    }

    // Dynamic import of the bot controller
    const botController = await import('./bot-controller.js');
    
    // Callback for logs from bot with accounts attached
    const onLog = (type, message) => {
      event.reply('log', { type, message });
    };
    onLog.accounts = accounts;
    
    event.reply('log', { type: 'success', message: '🚀 Starting bot...' });
    event.reply('bot-status', { running: true });
    
    // Start bot in background
    botProcess = botController;
    botController.startBot(onLog).catch((error) => {
      event.reply('log', { type: 'error', message: `Bot stopped with error: ${error.message}` });
      event.reply('bot-status', { running: false });
      botProcess = null;
    });
    
  } catch (error) {
    event.reply('log', { type: 'error', message: `Failed to start bot: ${error.message}` });
    event.reply('bot-status', { running: false });
    botProcess = null;
  }
});

ipcMain.on('stop-bot', async (event) => {
  if (!botProcess) {
    event.reply('log', { type: 'warning', message: 'Bot is not running!' });
    return;
  }

  try {
    event.reply('log', { type: 'warning', message: '⏸ Stopping bot...' });
    
    await botProcess.stopBot();
    botProcess = null;
    
    event.reply('log', { type: 'info', message: '✓ Bot stopped' });
    event.reply('bot-status', { running: false });
    
  } catch (error) {
    event.reply('log', { type: 'error', message: `Failed to stop bot: ${error.message}` });
  }
});

