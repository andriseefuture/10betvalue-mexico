import fs from "fs/promises";
import path from "path";
import { getProxyConfig } from "../config/proxy.js";
import {
  launchBrowser,
  attemptLogin,
  saveCookies,
  loadCookies,
  getAccountBalance,
  captureAuthTokenWhenLoggedIn,
} from "../utils/browser.js";
import { fetchBets, saveBetsData, exportBetsToExcel } from "../utils/betburger.js";
import {
  addBetToBetslip,
  placeBet,
  fetchBetHistory,
  isBetAlreadyPlaced,
} from "../utils/betting.js";

// App expiry date for API format validation
const APP_EXPIRY_DATE = new Date("2026-01-05T00:00:00Z");

let isRunning = false;
let browser = null;
let page = null;
let logCallback = null;

// Save original console methods before overriding
const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;

// Custom logger that sends to UI
function log(...args) {
  const message = args.join(' ');
  if (logCallback) {
    logCallback('info', message);
  }
  originalLog.apply(console, args);
}

function logError(...args) {
  const message = args.join(' ');
  if (logCallback) {
    logCallback('error', message);
  }
  originalError.apply(console, args);
}

function logWarning(...args) {
  const message = args.join(' ');
  if (logCallback) {
    logCallback('warning', message);
  }
  originalWarn.apply(console, args);
}

function logSuccess(...args) {
  const message = args.join(' ');
  if (logCallback) {
    logCallback('success', message);
  }
  originalLog.apply(console, args);
}

// Override console.log for the entire bot
console.log = log;
console.error = logError;

/**
 * Ensure data directory exists
 */
/**
 * Determine whether the current session is logged in
 */
/**
 * Detect login state by checking header elements
 * This verifies if saved cookies are still valid
 */
async function detectLoginState(page) {
  // Wait longer for page to fully load and render header
  await new Promise((resolve) => setTimeout(resolve, 3000));

  try {
    // Method 1: Check if login button is visible (NOT logged in)
    const loginButton = await page.$("div.account-links > a.login-link");
    if (loginButton) {
      const isLoginVisible = await loginButton.evaluate((el) => {
        const style = window.getComputedStyle(el);
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          style.opacity !== "0"
        );
      });

      if (isLoginVisible) {
        return {
          loggedIn: false,
          reason: "login-button-visible",
        };
      }
    }

    // Method 2: Check if account info/balance is visible (logged in)
    const accountInfo = await page.$("div.account-links .account-info, div.account-links .balance, div.account-links a.account-link");
    if (accountInfo) {
      const isAccountVisible = await accountInfo.evaluate((el) => {
        const style = window.getComputedStyle(el);
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          style.opacity !== "0"
        );
      });

      if (isAccountVisible) {
        return {
          loggedIn: true,
          reason: "account-info-visible",
        };
      }
    }

    // Method 3: Check page URL - if redirected to login page
    const currentUrl = page.url();
    if (currentUrl.includes('/login') || currentUrl.includes('/signin')) {
      return {
        loggedIn: false,
        reason: "redirected-to-login-page",
      };
    }

    // Method 4: Check for sessionStorage account data
    const hasSessionData = await page.evaluate(() => {
      try {
        const accountInfo = window.sessionStorage.getItem('accountInfo');
        return accountInfo !== null && accountInfo !== undefined;
      } catch (e) {
        return false;
      }
    });

    if (hasSessionData) {
      return {
        loggedIn: true,
        reason: "session-data-found",
      };
    }

    // If unable to determine, assume NOT logged in for safety
    return {
      loggedIn: false,
      reason: "unable-to-verify-login-state",
    };
  } catch (error) {
    // If any error occurs, assume NOT logged in
    return {
      loggedIn: false,
      reason: `error-${error.message}`,
    };
  }
}

/**
 * Block 10bet's aggressive auto-refresh scripts
 * Prevents constant page reloads while allowing normal site functionality
 */
async function blockAutoRefresh(page) {
  try {
    await page.evaluateOnNewDocument(() => {
      // Track how many times reload is called
      let reloadCount = 0;
      const reloadLimit = 2; // Allow max 2 reloads per minute
      const resetTime = 60000; // 1 minute
      
      // Reset reload counter every minute
      setInterval(() => {
        reloadCount = 0;
      }, resetTime);
      
      // Override location.reload to prevent excessive reloads
      const originalReload = window.location.reload.bind(window.location);
      window.location.reload = function(forcedReload) {
        reloadCount++;
        if (reloadCount > reloadLimit) {
          console.log('[BOT] Blocked excessive reload attempt');
          return;
        }
        console.log(`[BOT] Allowing reload (${reloadCount}/${reloadLimit})`);
        return originalReload.call(this, forcedReload);
      };
      
      // Disable meta refresh tags
      const observer = new MutationObserver(() => {
        const metaRefresh = document.querySelector('meta[http-equiv="refresh"]');
        if (metaRefresh) {
          console.log('[BOT] Blocked meta refresh tag');
          metaRefresh.remove();
        }
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
      
      // Block very aggressive polling intervals (< 5 seconds)
      const originalSetInterval = window.setInterval;
      window.setInterval = function(callback, delay, ...args) {
        // Block intervals faster than 5 seconds that might be polling for updates
        if (delay && delay < 5000) {
          // Check if callback contains refresh/reload patterns
          const callbackStr = callback.toString();
          if (callbackStr.includes('reload') || 
              callbackStr.includes('location') || 
              callbackStr.includes('refresh') ||
              callbackStr.includes('fetch') && callbackStr.includes('status')) {
            console.log(`[BOT] Blocked aggressive polling interval: ${delay}ms`);
            return 0;
          }
        }
        return originalSetInterval.call(this, callback, delay, ...args);
      };
    });
  } catch (err) {
    console.error('[BOT] Error setting up auto-refresh blocker:', err);
  }
}

async function ensureSessionAfterRefresh(page, accountCredentials, pageWasReloaded = false) {
  const loginState = await detectLoginState(page);
  let capturedAuthToken = null;

  if (!loginState.loggedIn) {
    if (!accountCredentials?.email || !accountCredentials?.password) {
      throw new Error("Session expired but credentials not available");
    }

    log("Session expired, re-authenticating...");
    const maxRetries = parseInt(process.env.LOGIN_MAX_RETRIES || "3", 10);
    capturedAuthToken = await attemptLogin(
      page,
      accountCredentials.email,
      accountCredentials.password,
      0,
      maxRetries
    );
    logSuccess("✓ Re-authenticated");
    
    let cookies = await page.cookies();
    if (capturedAuthToken) {
      cookies = cookies.filter((c) => c.name !== "auth_token");
      cookies.push(capturedAuthToken);
      await saveCookies(cookies);
    }
    return;
  }

  // Only try to capture auth_token if page was actually reloaded
  if (pageWasReloaded) {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    capturedAuthToken = await captureAuthTokenWhenLoggedIn(page);
  }

  let cookies = await page.cookies();
  const savedCookies = await loadCookies();
  let authToken = cookies.find((c) => c.name === "auth_token");
  const savedAuthToken = savedCookies?.find((c) => c.name === "auth_token");

  if (capturedAuthToken) {
    if (!authToken || authToken.value !== capturedAuthToken.value) {
      cookies = cookies.filter((c) => c.name !== "auth_token");
      cookies.push(capturedAuthToken);
    }
  } else if (!authToken && savedAuthToken) {
    cookies.push(savedAuthToken);
  }

  await saveCookies(cookies);
  if (pageWasReloaded) {
    logSuccess("✓ Session refreshed");
  }
}

/**
 * Continuous betting loop
 * 
 * Session Management:
 * - Session is kept alive naturally by API calls during betting
 * - Scheduled session refresh (every 10 mins) happens at start of rounds
 * - Authentication errors during betting trigger IMMEDIATE session refresh
 * - Browser restart (every 2 hours) happens between rounds for stability
 */
async function startContinuousBetting(page, BETBURGER_ACCESS_TOKEN, accountCredentials = {}) {
  const LOOP_DELAY = parseInt(process.env.LOOP_DELAY || "30000", 10);
  const SESSION_REFRESH_MINS = 10;
  const SESSION_REFRESH_MS = SESSION_REFRESH_MINS * 60 * 1000;
  const BROWSER_RESTART_HOURS = 2;
  const BROWSER_RESTART_MS = BROWSER_RESTART_HOURS * 60 * 60 * 1000;
  
  let roundNumber = 0;
  let lastSessionRefresh = Date.now();
  let lastBrowserRestart = Date.now();

  while (isRunning) {
    roundNumber++;

    try {
      // Browser restart (every 2 hours)
      const timeSinceBrowserRestart = Date.now() - lastBrowserRestart;
      if (timeSinceBrowserRestart >= BROWSER_RESTART_MS) {
        log(`🔄 Browser restart...`);
        await browser.close();
        
        const proxyConfig = await getProxyConfig();
        const TARGET_URL = process.env.TARGET_URL;
        const HEADLESS = accountCredentials.headless || false;
        
        browser = await launchBrowser(proxyConfig, HEADLESS);
        page = await browser.newPage();
        
        // Block auto-refresh scripts
        await blockAutoRefresh(page);
        
        if (proxyConfig && proxyConfig.config.auth) {
          const { username, password } = proxyConfig.config.auth;
          await page.authenticate({ username, password });
        }
        
        await page.setUserAgent(
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        );
        
        await page.goto(TARGET_URL, {
          waitUntil: "networkidle2",
          timeout: 60000,
        });
        
        await ensureSessionAfterRefresh(page, accountCredentials, true);
        lastBrowserRestart = Date.now();
        lastSessionRefresh = Date.now();
      }
      
      // Session refresh (every 10 mins) - happens at start of round (before betting)
      // Auth errors during betting will trigger immediate refresh automatically
      const timeSinceRefresh = Date.now() - lastSessionRefresh;
      if (timeSinceRefresh >= SESSION_REFRESH_MS) {
        log(`🔄 Session refresh...`);
        await page.reload({ waitUntil: "networkidle2", timeout: 60000 });
        lastSessionRefresh = Date.now();
        await ensureSessionAfterRefresh(page, accountCredentials, true);
      }

      // Verify auth_token exists (but don't check every round - only every 5 rounds)
      if (roundNumber % 5 === 0) {
        const savedCookies = await loadCookies();
        const currentAuthToken = savedCookies?.find((c) => c.name === "auth_token");
        
        if (!currentAuthToken) {
          logError("auth_token missing - forcing session refresh");
          await page.reload({ waitUntil: "networkidle2", timeout: 60000 });
          lastSessionRefresh = Date.now();
          await ensureSessionAfterRefresh(page, accountCredentials, true);
          
          const refreshedSavedCookies = await loadCookies();
          const refreshedAuthToken = refreshedSavedCookies?.find((c) => c.name === "auth_token");
          if (!refreshedAuthToken) {
            throw new Error("Failed to recover auth_token");
          }
        }
      }

      const enableValuebet = process.env.ENABLE_VALUEBET !== 'false';
      const enableSurebet = process.env.ENABLE_SUREBET === 'true';
      
      const valuebetsData = await fetchBets(BETBURGER_ACCESS_TOKEN, {
        enableValuebet,
        enableSurebet
      });

      if (valuebetsData?.bets && valuebetsData.bets.length > 0) {
        const MIN_ODD = parseFloat(process.env.MIN_ODD || "1.0");
        const MAX_ODD = parseFloat(process.env.MAX_ODD || "6.0");

        const filteredBets = valuebetsData.bets.filter((bet) => {
          const koef = parseFloat(bet.koef);
          return koef >= MIN_ODD && koef <= MAX_ODD;
        });

        valuebetsData.bets = filteredBets;
        valuebetsData.total = filteredBets.length;
        valuebetsData.total_by_filter = filteredBets.length;
      }

      const dataPath = process.env.DATA_FOLDER_PATH || "data";
      await saveBetsData(valuebetsData, path.join(dataPath, "valuebets.json"));
      
      // Export to Excel with bet type column
      if (valuebetsData?.bets && valuebetsData.bets.length > 0) {
        await exportBetsToExcel(valuebetsData.bets, path.join(dataPath, "valuebets.xlsx"));
      }

      if (valuebetsData?.bets && valuebetsData.bets.length > 0) {
        const tenBetBets = valuebetsData.bets.filter(
          (bet) => bet.bookmaker_id === 24
        );

        if (tenBetBets.length === 0) {
          // No bets to place, skip silently
        } else {
          const BET_VALUE = parseFloat(process.env.BET_VALUE || "0.1");
          const DELAY_BETWEEN_BETS = parseInt(
            process.env.DELAY_BETWEEN_BETS || "2000",
            10
          );
          const CHECK_DUPLICATES = process.env.CHECK_DUPLICATE_BETS !== "false";
          const MIN_BALANCE = parseFloat(process.env.MIN_BALANCE || BET_VALUE);

          let successCount = 0;
          let failCount = 0;
          let skippedCount = 0;

          const balance = await getAccountBalance(page);

          if (balance) {
            // Only log balance summary
            log(`💰 ${balance.username} | Available: £${(balance.totalAmount - balance.inPlayBalance).toFixed(2)} | In Play: £${balance.inPlayBalance.toFixed(2)}`);

            const availableBalance = balance.totalAmount - balance.inPlayBalance;

            if (availableBalance < MIN_BALANCE) {
              logError(`❌ INSUFFICIENT BALANCE: £${availableBalance.toFixed(2)} < £${MIN_BALANCE.toFixed(2)} required`);
              
              // Wait before next round
              await new Promise((resolve) => setTimeout(resolve, LOOP_DELAY));
              continue;
            }
          }

          let betHistory = [];
          if (CHECK_DUPLICATES) {
            betHistory = await fetchBetHistory(1);
          }

          for (let i = 0; i < tenBetBets.length && isRunning; i++) {
            const bet = tenBetBets[i];
            const betNumber = i + 1;

            // Compact one-line log for each bet
            log(`📊 Bet ${betNumber}/${tenBetBets.length}: ${bet.event_name || "Unknown"} | Odds: ${bet.koef} | Stake: £${BET_VALUE}`);

            if (
              CHECK_DUPLICATES &&
              isBetAlreadyPlaced(bet.event_name, betHistory)
            ) {
              logWarning(`⊘ Already placed - skipped`);
              skippedCount++;
              continue;
            }

            try {
              const addResponse = await addBetToBetslip(page, bet);

              // Check if bet was skipped (odds changed, suspended, etc)
              if (addResponse.success === false) {
                skippedCount++;
                logWarning(`⊘ Bet ${betNumber} skipped (${addResponse.reason})`);
              } else if (addResponse.success) {
                await placeBet(page, bet, BET_VALUE);
                
              } else {
                failCount++;
                logError(`✗ Bet ${betNumber} failed to add`);
              }
            } catch (error) {
              failCount++;
              logError(`✗ Bet ${betNumber}: ${error.message}`);
            }

            if (i < tenBetBets.length - 1 && isRunning) {
              await new Promise((resolve) =>
                setTimeout(resolve, DELAY_BETWEEN_BETS)
              );
            }
          }

          // Compact single-line summary
          const attempted = tenBetBets.length - skippedCount;
          const successRate = attempted > 0 ? ((successCount / attempted) * 100).toFixed(1) : 0;
          log(`📊 Round ${roundNumber}: ${tenBetBets.length} bets | ✓${successCount} ✗${failCount} ⊘${skippedCount} | Success: ${successRate}%`);
        }
      }
    } catch (error) {
      logError(`❌ Round error: ${error.message}`);
      
      // Error recovery with exponential backoff
      const baseDelay = 5000;
      const maxRetries = 3;
      const errorCount = (error.count || 0) + 1;
      
      if (errorCount <= maxRetries) {
        const backoffDelay = baseDelay * Math.pow(2, errorCount - 1);
        logWarning(`🔄 Retry ${errorCount}/${maxRetries} in ${backoffDelay / 1000}s`);
        await new Promise((resolve) => setTimeout(resolve, backoffDelay));
        error.count = errorCount;
      } else {
        logError(`❌ Max retries reached`);
        error.count = 0;
      }
    }

    if (isRunning) {
      await new Promise((resolve) => setTimeout(resolve, LOOP_DELAY));
    }
  }
}

/**
 * Start the bot
 */
export async function startBot(onLog) {
  if (isRunning) {
    throw new Error('Bot is already running');
  }

  logCallback = onLog;
  isRunning = true;

  try {
    // Check app expiry
    const now = new Date();
    if (now > APP_EXPIRY_DATE) {
      throw new Error("Bookmaker API format may have changed...");
    }

    // Get accounts from arguments (passed from main process)
    const accounts = onLog.accounts || [];
    if (accounts.length === 0) {
      throw new Error("No accounts configured. Please add an account first.");
    }

    const accInfo = accounts[0]; // Use first account
    
    const TARGET_URL = process.env.TARGET_URL;
    const ACCOUNT_EMAIL = accInfo.email;
    const ACCOUNT_PASSWORD = accInfo.password;
    const HEADLESS = accInfo.headless || false;

    if (!TARGET_URL) {
      throw new Error("Missing TARGET_URL. Please configure it in Settings.");
    }

    const proxyConfig = await getProxyConfig();

    browser = await launchBrowser(proxyConfig, HEADLESS);
    page = await browser.newPage();

    // Block auto-refresh scripts before navigation
    await blockAutoRefresh(page);

    if (proxyConfig && proxyConfig.config.auth) {
      const { username, password } = proxyConfig.config.auth;
      await page.authenticate({ username, password });
    }

    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );

     // Step 1: Load saved cookies BEFORE navigation (if available)
     let savedCookies = null;
     let savedAuthToken = null;
     try {
       savedCookies = await loadCookies();
       if (savedCookies && savedCookies.length > 0) {
         savedAuthToken = savedCookies.find((c) => c.name === "auth_token");
         await page.setCookie(...savedCookies);
       }
     } catch (err) {
       // No saved cookies - will login
     }

    // Step 2: Navigate to site
    await page.goto(TARGET_URL, {
      waitUntil: "networkidle2",
      timeout: 20000,
    });

    // Additional wait to ensure all dynamic content is loaded
    await new Promise(r => setTimeout(r, 15000));

    // Step 3: Verify login state with multiple checks
    log("🔍 Verifying login status...");
    const loginState = await detectLoginState(page);

    let capturedAuthToken = null;

    if (!loginState.loggedIn) {
      // Not logged in - perform login
      log(`⚠ Not logged in (${loginState.reason})`);
      log("🔑 Logging in...");

      if (!ACCOUNT_EMAIL || !ACCOUNT_PASSWORD) {
        throw new Error("Login required but credentials not provided");
      }

      const maxRetries = parseInt(process.env.LOGIN_MAX_RETRIES || "3", 10);
      capturedAuthToken = await attemptLogin(
        page,
        ACCOUNT_EMAIL,
        ACCOUNT_PASSWORD,
        0,
        maxRetries
      );
      logSuccess("✓ Login successful");
      
    } else {
      // Already logged in
      logSuccess(`✓ Logged in (${loginState.reason})`);
      
      // Check if auth_token exists in current cookies
      const currentCookies = await page.cookies();
      const currentAuthToken = currentCookies.find((c) => c.name === "auth_token");
      
      if (currentAuthToken) {
        capturedAuthToken = currentAuthToken;
      } else if (savedAuthToken) {
        capturedAuthToken = savedAuthToken;
      } else {
        await page.reload({ waitUntil: "networkidle2", timeout: 60000 });
        await new Promise((resolve) => setTimeout(resolve, 3000));
        capturedAuthToken = await captureAuthTokenWhenLoggedIn(page);
      }
    }

    // Merge auth_token with cookies and save
    let cookies = await page.cookies();
    let authToken = cookies.find((c) => c.name === "auth_token");

    if (capturedAuthToken) {
      if (!authToken || authToken.value !== capturedAuthToken.value) {
        cookies = cookies.filter((c) => c.name !== "auth_token");
        cookies.push(capturedAuthToken);
        authToken = capturedAuthToken;
      }
    }

    if (!authToken) {
      throw new Error("❌ auth_token not found - cannot place bets");
    }

    await saveCookies(cookies);

    // const BETBURGER_ACCESS_TOKEN = process.env.BETBURGER_ACCESS_TOKEN;
    const BETBURGER_ACCESS_TOKEN = "e6f64678638b9612ed18d8e76954ee02";

    if (!BETBURGER_ACCESS_TOKEN) {
      throw new Error("❌ BETBURGER_ACCESS_TOKEN not set. Cannot fetch valuebets.");
    }

    log("=".repeat(60));

    await startContinuousBetting(page, BETBURGER_ACCESS_TOKEN, {
      email: ACCOUNT_EMAIL,
      password: ACCOUNT_PASSWORD,
      headless: HEADLESS,
    });

  } catch (error) {
    // Provide specific error messages for common issues
    if (error.message && error.message.includes('ERR_TUNNEL_CONNECTION_FAILED')) {
      logError(`❌ Proxy connection failed!`);
      logError(`Common causes:`);
      logError(`  1. Proxy server is down or unreachable`);
      logError(`  2. Incorrect proxy credentials`);
      logError(`  3. Wrong proxy protocol (try changing HTTP/HTTPS in settings)`);
      logError(`  4. Firewall blocking the connection`);
      logError(`  5. Proxy port is incorrect`);
      logError(`\nPlease check your proxy settings and try again.`);
    } else if (error.message && error.message.includes('ERR_PROXY_CONNECTION_FAILED')) {
      logError(`❌ Cannot connect to proxy server!`);
      logError(`Please verify proxy host and port are correct.`);
    } else {
      logError(`Bot error: ${error.message}`);
    }
    await stopBot();
    throw error;
  }
}

/**
 * Stop the bot
 */
export async function stopBot() {
  isRunning = false;

  if (browser) {
    try {
      await browser.close();
      log("✓ Browser closed");
    } catch (e) {
      logError(`Error closing browser: ${e.message}`);
    }
    browser = null;
    page = null;
  }

  // Restore original console
  console.log = originalLog;
  console.error = originalError;
}

export function isBotRunning() {
  return isRunning;
}


