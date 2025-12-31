import puppeteer from "puppeteer";
import fs from "fs/promises";
import { existsSync } from "fs";
import path from "path";

// Try to find Chrome executable on Windows
function findChromeExecutable() {
  // Check if user provided a custom path
  if (process.env.CHROME_EXECUTABLE_PATH) {
    return process.env.CHROME_EXECUTABLE_PATH;
  }

  // Common Chrome paths on Windows
  const chromePaths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
    process.env.PROGRAMFILES + '\\Google\\Chrome\\Application\\chrome.exe',
    process.env['PROGRAMFILES(X86)'] + '\\Google\\Chrome\\Application\\chrome.exe',
  ];

  for (const chromePath of chromePaths) {
    if (chromePath && existsSync(chromePath)) {
      return chromePath;
    }
  }

  return null; // Let puppeteer try its default
}

const CHROME_EXECUTABLE_PATH = findChromeExecutable();

/**
 * Determine whether the current session is logged in
 * Checks the application root element's class name
 */
export async function detectLoginState(page) {
  // Give the page a moment before detection
  await new Promise((resolve) => setTimeout(resolve, 1000));

  try {
    // Check the application root element's class
    const appRoot = await page.$("#application");
    
    if (!appRoot) {
      console.log("⚠ Warning: Could not find #application element");
      return {
        loggedIn: false,
        reason: "application-element-not-found",
      };
    }

    // Wait for the application to be visible (not hidden)
    // If "hidden" class is present, the page is still loading
    let className = await appRoot.evaluate((el) => el.className);
    let waitAttempts = 0;
    const maxWaitAttempts = 20; // Max 20 seconds (20 attempts * 1 second)
    
    while (className.includes("hidden") && waitAttempts < maxWaitAttempts) {
      console.log(`  ⏳ Page still loading (hidden class present), waiting... (${waitAttempts + 1}/${maxWaitAttempts})`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      className = await appRoot.evaluate((el) => el.className);
      waitAttempts++;
    }
    // Check if it still contains "hidden" after waiting
    if (className.includes("hidden")) {
      console.log("⚠ Warning: Page still hidden after waiting, assuming logged out");
      return {
        loggedIn: false,
        reason: "page-still-hidden",
      };
    }

    // Check if it contains "logged" (logged in) or "loged-out" (logged out)
    if (className.includes("logged") && !className.includes("loged-out")) {
      return {
        loggedIn: true,
        reason: "application-root-has-logged-class",
      };
    } else if (className.includes("loged-out")) {
      return {
        loggedIn: false,
        reason: "application-root-has-loged-out-class",
      };
    }

    // Fallback: if neither class is found, assume logged out
    console.log("⚠ Warning: Could not determine login state from class name");
    return {
      loggedIn: false,
      reason: "unknown-class-state",
    };
  } catch (error) {
    console.log(`⚠ Error detecting login state: ${error.message}`);
    return {
      loggedIn: false,
      reason: "detection-error",
    };
  }
}

/**
 * Capture auth_token by triggering an API call when user is already logged in
 * This navigates to a page that triggers the authentication API
 */
export async function captureAuthTokenWhenLoggedIn(page) {
  console.log("Attempting to capture auth_token from API response...");
  
  let capturedAuthToken = null;
  
  const authPromise = new Promise((resolve) => {
    const authHandler = async (response) => {
      const url = response.url();
      if (url.includes("sportswidget.10bet.mx/authentication/login")) {
        console.log("✓ Authentication API called");
        console.log(
          `✓ Authentication API response received (status: ${response.status()})`
        );

        // Capture set-cookie header
        try {
          const headers = response.headers();
          const setCookie = headers["set-cookie"];
          if (setCookie) {
            console.log("\n🍪 Set-Cookie header received:");
            // Parse auth_token from set-cookie
            const authTokenMatch = setCookie.match(/auth_token=([^;]+)/);
            if (authTokenMatch) {
              const authTokenValue = authTokenMatch[1];
              console.log(
                `  auth_token: ${authTokenValue.substring(0, 30)}...`
              );

              // Parse cookie attributes
              const pathMatch = setCookie.match(/Path=([^;]+)/);
              const secureMatch = setCookie.match(/Secure/);
              const httpOnlyMatch = setCookie.match(/HTTPOnly/);
              const sameSiteMatch = setCookie.match(/SameSite=([^;\s]+)/);

              // Create cookie object in Puppeteer format
              capturedAuthToken = {
                name: "auth_token",
                value: authTokenValue,
                domain: ".10bet.co.uk",
                path: pathMatch ? pathMatch[1].trim() : "/",
                expires: -1, // Session cookie
                httpOnly: !!httpOnlyMatch,
                secure: !!secureMatch,
                sameSite: sameSiteMatch ? sameSiteMatch[1].trim() : "None",
              };

              console.log("  ✓ auth_token cookie captured and ready to save\n");
            } else {
              console.log("  ⚠ auth_token not found in set-cookie header\n");
            }
          }
        } catch (e) {
          console.log("  ⚠ Could not parse set-cookie header:", e.message);
        }

        // Try to get response body
        try {
          await response.json();
        } catch (e) {
          // Response might not be JSON
        }

        page.off("response", authHandler);
        resolve(capturedAuthToken);
      }
    };
    page.on("response", authHandler);

    // Timeout fallback after 10 seconds
    setTimeout(() => {
      console.log("⚠ Authentication API timeout (60 seconds)");
      page.off("response", authHandler);
      resolve(null);
    }, 60000);
  });

  try {
    // Note: Page was already reloaded before calling this function
    // Just wait for the auth API call (should happen automatically on reload)
    console.log("Waiting for authentication API response...");
    
    // Wait for the auth API call with timeout
    const result = await authPromise;
    
    if (result) {
      console.log("✓ Successfully captured auth_token from API\n");
      return result;
    } else {
      console.log("⚠ Could not capture auth_token from API response\n");
      return null;
    }
  } catch (error) {
    console.log(`⚠ Error capturing auth_token: ${error.message}\n`);
    return null;
  }
}

/**
 * Save cookies to file
 */
export async function saveCookies(cookies) {
  try {
    const dataPath = process.env.DATA_FOLDER_PATH || "data";
    await fs.writeFile(path.join(dataPath, "cookie.json"), JSON.stringify(cookies, null, 2));
  } catch (error) {
    console.error("✗ Failed to save cookies:", error.message);
  }
}

/**
 * Load cookies from file
 */
export async function loadCookies() {
  try {
    const dataPath = process.env.DATA_FOLDER_PATH || "data";
    const cookieData = await fs.readFile(path.join(dataPath, "cookie.json"), "utf-8");
    return JSON.parse(cookieData);
  } catch (error) {
    console.log("No existing cookies found");
    return null;
  }
}

/**
 * Launch browser with proxy configuration
 */
export async function launchBrowser(proxyConfig, headless = false) {
  const dataPath = process.env.DATA_FOLDER_PATH || "data";
  const profilePath = path.join(dataPath, "profile");
  
  const launchOptions = {
    headless,
    userDataDir: profilePath,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-web-security",
      "--disable-features=IsolateOrigins,site-per-process",
      "--disable-blink-features=AutomationControlled",
      "--ignore-certificate-errors",
      "--ignore-certificate-errors-spki-list",
    ],
    defaultViewport: {
      width: 1300,
      height: 1000,
    },
    ignoreHTTPSErrors: true,
  };

  // Always use system Chrome (required for standalone exe)
  if (CHROME_EXECUTABLE_PATH) {
    launchOptions.executablePath = CHROME_EXECUTABLE_PATH;
    console.log(
      `✓ Using Chrome: ${CHROME_EXECUTABLE_PATH}\n`
    );
  } else {
    console.log("⚠ Chrome not found in standard locations");
    console.log("Please ensure Google Chrome is installed on this machine.\n");
  }

  // Add proxy configuration if available
  if (proxyConfig) {
    const { protocol, host, port } = proxyConfig.config;
    const proxyServer = `${protocol}://${host}:${port}`;
    launchOptions.args.push(`--proxy-server=${proxyServer}`);
    
    // Add additional proxy-related flags for better compatibility
    launchOptions.args.push('--proxy-bypass-list=<-loopback>');
    
    console.log(`✓ Proxy server: ${proxyServer}`);
    console.log(`✓ Proxy protocol: ${protocol.toUpperCase()}`);
    if (proxyConfig.config.auth) {
      console.log(`✓ Proxy auth: enabled\n`);
    } else {
      console.log(`ℹ Proxy auth: disabled\n`);
    }
  } else {
    console.log("ℹ No proxy configured, connecting directly\n");
  }

  console.log("Launching browser...");

  try {
    return await puppeteer.launch(launchOptions);
  } catch (error) {
    // Provide a clearer message for missing Chrome or dependencies
    console.error("\n" + "=".repeat(60));
    console.error("✗ BROWSER LAUNCH FAILED");
    console.error("=".repeat(60));
    
    if (error.message && (error.message.includes("Could not find Chrome") || 
                          error.message.includes("ffmpeg"))) {
      console.error("\nRequired: Google Chrome must be installed on this machine.");
      console.error("\nPlease install Google Chrome:");
      console.error("  Download: https://www.google.com/chrome/");
      console.error("\nChrome installation locations:");
      console.error("  • C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe");
      console.error("  • C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe");
      console.error("  • %LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe");
    } else {
      console.error(`\nError: ${error.message}`);
    }
    
    console.error("\n" + "=".repeat(60) + "\n");
    throw error;
  }
}

/**
 * Attempt to login on the page and wait for account info to load
 * @param {Object} page - Puppeteer page object
 * @param {string} email - Account email
 * @param {string} password - Account password
 * @param {number} retryCount - Current retry attempt (default 0)
 * @param {number} maxRetries - Maximum number of retries (default 3)
 */
export async function attemptLogin(
  page,
  email,
  password,
  retryCount = 0,
  maxRetries = 3
) {
  const attemptNumber = retryCount + 1;
  console.log(
    `=== Attempting Login (Attempt ${attemptNumber}/${maxRetries}) ===\n`
  );

  try {
    // Wait for page to be fully loaded first
    console.log("Waiting for page to load fully...");
    try {
      await page.waitForSelector("#application", { timeout: 10000 });
      // Wait for the "hidden" class to be removed (page fully loaded)
      await page.waitForFunction(
        () => {
          const app = document.querySelector("#application");
          return app && !app.className.includes("hidden");
        },
        { timeout: 15000 }
      );
      console.log("✓ Page fully loaded\n");
      
      // Give additional time for dynamic content to render
      await new Promise((resolve) => setTimeout(resolve, 2000));
    } catch (e) {
      console.log("⚠ Page load timeout, continuing anyway...\n");
    }

  // 10bet specific selectors
  const selectors = {
    loginLink: "a.login-link",
    userName: 'input[name="userName"]',
    password: 'input[name="password"]',
    submit: "button.fn-login-btn",
    modalForm: "form.form_name_login",
    postLoginMarker:
      'a[href*="logout"], .account, .header__user, [data-test="user-menu"]',
  };

  // Click login link to open modal
  console.log("Clicking login link...");
  try {
    await page.waitForSelector(selectors.loginLink, { timeout: 10000 });
    await page.click(selectors.loginLink);
    console.log(`✓ Login link clicked`);
  } catch (error) {
    throw new Error(`Failed to click login link: ${error.message}`);
  }
  
  // Wait for modal animation
  await new Promise((resolve) => setTimeout(resolve, 2000));

  // Wait for modal form to appear
  console.log("Waiting for login form...");
  try {
    await page.waitForSelector(selectors.modalForm, { timeout: 10000 });
    console.log("✓ Login form appeared\n");
  } catch (error) {
    throw new Error(`Login form did not appear: ${error.message}`);
  }

  // Fill in username
  console.log("Filling in username...");
  try {
    await page.waitForSelector(selectors.userName, { visible: true, timeout: 10000 });
    await page.click(selectors.userName, { clickCount: 3 });
    await page.type(selectors.userName, email, { delay: 50 });
    console.log(`✓ Username filled`);
  } catch (error) {
    throw new Error(`Failed to fill username: ${error.message}`);
  }

  // Fill in password
  console.log("Filling in password...");
  try {
    await page.waitForSelector(selectors.password, { visible: true, timeout: 10000 });
    await page.click(selectors.password, { clickCount: 3 });
    await page.type(selectors.password, password, { delay: 50 });
    console.log(`✓ Password filled`);
  } catch (error) {
    throw new Error(`Failed to fill password: ${error.message}`);
  }

  // Look for remember me checkbox (optional)
  console.log('Looking for "Remember Me" checkbox...');
  const rememberSelectors = [
    'input[type="checkbox"][name*="remember" i]',
    'input[type="checkbox"][id*="remember" i]',
    'input[name="rememberMe"]',
    'input[name="remember"]',
    "#remember-me",
    "#rememberMe",
  ];

  let rememberChecked = false;
  for (const selector of rememberSelectors) {
    try {
      const checkbox = await page.$(selector);
      if (checkbox) {
        const isChecked = await page.evaluate((el) => el.checked, checkbox);
        if (!isChecked) {
          await checkbox.click();
          console.log(`✓ "Remember Me" checked`);
        } else {
          console.log(`✓ "Remember Me" already checked`);
        }
        rememberChecked = true;
        break;
      }
    } catch (e) {
      continue;
    }
  }

  if (!rememberChecked) {
    console.log('⚠ "Remember Me" checkbox not found (optional)\n');
  }

  // Set up listener for authentication API call BEFORE clicking submit
  console.log("Setting up authentication API listener...");
  let capturedAuthToken = null;
  const authPromise = new Promise((resolve) => {
    const authHandler = async (response) => {
      const url = response.url();
      if (url.includes("sportswidget.10bet.mx/authentication/login")) {
        console.log("✓ Authentication API called");
        console.log(
          `✓ Authentication API response received (status: ${response.status()})`
        );

        // Capture set-cookie header
        try {
          const headers = response.headers();
          const setCookie = headers["set-cookie"];
          if (setCookie) {
            console.log("\n🍪 Set-Cookie header received:");
            // Parse auth_token from set-cookie
            const authTokenMatch = setCookie.match(/auth_token=([^;]+)/);
            if (authTokenMatch) {
              const authTokenValue = authTokenMatch[1];
              console.log(
                `  auth_token: ${authTokenValue.substring(0, 30)}...`
              );

              // Parse cookie attributes
              const pathMatch = setCookie.match(/Path=([^;]+)/);
              const secureMatch = setCookie.match(/Secure/);
              const httpOnlyMatch = setCookie.match(/HTTPOnly/);
              const sameSiteMatch = setCookie.match(/SameSite=([^;\s]+)/); // Stop at semicolon or whitespace

              // Create cookie object in Puppeteer format
              capturedAuthToken = {
                name: "auth_token",
                value: authTokenValue,
                domain: ".10bet.mx",
                path: pathMatch ? pathMatch[1].trim() : "/",
                expires: -1, // Session cookie
                httpOnly: !!httpOnlyMatch,
                secure: !!secureMatch,
                sameSite: sameSiteMatch ? sameSiteMatch[1].trim() : "None",
              };

              console.log("  ✓ auth_token cookie captured and ready to save\n");
            } else {
              console.log("  ⚠ auth_token not found in set-cookie header\n");
            }
          }
        } catch (e) {
          console.log("  ⚠ Could not parse set-cookie header:", e.message);
        }

        // Try to get response body
        try {
          await response.json();
        } catch (e) {
          // Response might not be JSON
        }

        page.off("response", authHandler);
        resolve(capturedAuthToken);
      }
    };
    page.on("response", authHandler);

    // Timeout fallback after 30 seconds (increased for reliability)
    setTimeout(() => {
      console.log("⚠ Authentication API timeout (60 seconds)");
      page.off("response", authHandler);
      resolve(null);
    }, 60000);
  });

  // Click submit button
  console.log("Clicking submit button...");
  try {
    await page.waitForSelector(selectors.submit, { visible: true, timeout: 5000 });
    await page.click(selectors.submit);
    console.log(`✓ Submit button clicked`);
  } catch (e) {
    console.log("✗ Submit button error:", e.message);
    console.log("Trying Enter key...");
    try {
      await page.keyboard.press("Enter");
    } catch (enterError) {
      console.log("✗ Enter key failed, trying to find and click submit again...");
      // If detached frame error, page might have changed - retry
      try {
        const submitBtn = await page.$(selectors.submit);
        if (submitBtn) {
          await submitBtn.click();
        }
      } catch (retryError) {
        // Last resort - just wait and see if form submitted anyway
        console.log("⚠ Could not submit form, waiting to see if it auto-submitted...");
      }
    }
  }

  // Wait for authentication API to complete and get captured auth token
  console.log("Waiting for authentication API to complete...\n");
  const capturedAuthTokenCookie = await authPromise;
  if (!capturedAuthTokenCookie) {
    console.error("✗ Authentication API timeout or auth_token not captured");

    if (retryCount < maxRetries - 1) {
      console.log(`\n⚠ Retrying login... (${retryCount + 2}/${maxRetries})\n`);
      console.log("Refreshing page...");
      await page.reload({ waitUntil: "networkidle2" });
      await new Promise((resolve) => setTimeout(resolve, 2000));
      console.log("✓ Page refreshed\n");

      // Retry login
      return await attemptLogin(
        page,
        email,
        password,
        retryCount + 1,
        maxRetries
      );
    } else {
      console.error(`✗ Login failed after ${maxRetries} attempts`);
      console.error("✗ Cannot proceed without auth_token\n");
      throw new Error(
        `Authentication failed after ${maxRetries} attempts: auth_token not received from login API`
      );
    }
  }

    // Small additional wait to ensure cookies are fully written
    console.log("Waiting for cookies to be written...");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    console.log("✓ Cookie processing completed\n");

    console.log("✓ Login process completed\n");

    // Return the captured auth token (may be null if not captured)
    return capturedAuthTokenCookie;
    
  } catch (error) {
    // Handle detached frame errors and other issues
    const errorMsg = error.message || String(error);
    
    if (errorMsg.includes("detached Frame") || errorMsg.includes("Execution context was destroyed")) {
      console.error("✗ Detached frame error detected - page structure changed during login");
      
      if (retryCount < maxRetries - 1) {
        console.log(`\n⚠ Retrying login after page reload... (${retryCount + 2}/${maxRetries})\n`);
        console.log("Refreshing page...");
        await page.reload({ waitUntil: "networkidle2", timeout: 60000 });
        await new Promise((resolve) => setTimeout(resolve, 3000));
        console.log("✓ Page refreshed\n");

        // Retry login
        return await attemptLogin(
          page,
          email,
          password,
          retryCount + 1,
          maxRetries
        );
      }
    }
    
    // Re-throw the error if we can't handle it
    throw error;
  }
}

/**
 * Get account balance from browser session storage
 * @param {Object} page - Puppeteer page object
 * @returns {Promise<Object>} Balance information
 */
export async function getAccountBalance(page, allowRefresh = false) {
  try {
    if (!page) {
      console.error("✗ No page object provided");
      return null;
    }

    // Extract balance from session storage
    const balance = await page.evaluate(() => {
      try {
        // Try to get userModel from session storage
        const userModelStr = sessionStorage.getItem("userModel");
        if (userModelStr) {
          const userModel = JSON.parse(userModelStr);
          return {
            totalAmount: parseFloat(userModel.balance?.totalAmount || 0),
            withdrawableAmount: parseFloat(
              userModel.balance?.balances?.withdrawable_balance?.amount || 0
            ),
            currencyCode:
              userModel.balance?.balances?.total_balance?.currencyCode || "GBP",
            formattedBalance: userModel.balance?.formattedBalance || "£ 0.00",
            inPlayBalance: parseFloat(
              userModel.balance?.balances?.sportsbook_in_play_balance?.amount ||
                0
            ),
            bonusBalance: parseFloat(
              userModel.balance?.balances?.bonus_balance?.amount || 0
            ),
            username: userModel.userName || "Unknown",
          };
        }
        return null;
      } catch (error) {
        return null;
      }
    });

    // If balance is null and refresh is allowed, try refreshing the page
    // Note: allowRefresh should only be true if this is NOT called during a scheduled session refresh
    if (!balance && allowRefresh) {
      console.log("⚠ Balance not found in sessionStorage");
      console.log("⚠ This should not happen if session refresh is working properly");
      console.log("⚠ Skipping balance check, will retry next round\n");
      return null;
    }

    return balance;
  } catch (error) {
    console.error("✗ Failed to get account balance:", error.message);
    return null;
  }
}

export default {
  launchBrowser,
  attemptLogin,
  saveCookies,
  loadCookies,
  getAccountBalance,
};
