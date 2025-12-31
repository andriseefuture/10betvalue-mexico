import { config } from "dotenv";
import fs from "fs/promises";
import { getProxyConfig } from "./config/proxy.js";
import {
  launchBrowser,
  attemptLogin,
  saveCookies,
  getAccountBalance,
  detectLoginState,
  captureAuthTokenWhenLoggedIn,
} from "./utils/browser.js";
import { fetchValuebets, saveValuebets } from "./utils/betburger.js";
import {
  addBetToBetslip,
  placeBet,
  fetchBetHistory,
  isBetAlreadyPlaced,
} from "./utils/betting.js";
import {
  getCurrentAccInfo,
  removeCurrentAccount,
  rotateAccounts,
} from "./utils/configHandler.js";
import { restartApp } from "./utils/appHandler.js";

// Load environment variables
config();

const APP_EXPIRY_DATE = new Date("2025-12-10T00:00:00Z");

async function checkAppExpiry() {
  const now = new Date();
  console.log(`Current date : ${now.toISOString()}`);
  if (now > APP_EXPIRY_DATE) {
    console.log("Bookmaker api format changed. Please update the app.");
    await waitForExit();
    process.exit(0);
  }
}

/**
 * Wait for user input before closing (for executable builds)
 */
async function waitForExit() {
  return new Promise((resolve) => {
    console.log("\n" + "=".repeat(60));
    console.log("Press any key to exit...");
    console.log("=".repeat(60) + "\n");

    try {
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.once("data", () => {
        process.stdin.setRawMode(false);
        resolve();
      });
    } catch (error) {
      // If stdin is not available (e.g., running as a service), just wait 5 seconds
      setTimeout(resolve, 5000);
    }
  });
}

/**
 * Ensure data directory exists
 */
async function ensureDataDirectory() {
  try {
    await fs.access("data");
  } catch {
    await fs.mkdir("data", { recursive: true });
    console.log("✓ Created data directory\n");
  }
}

/**
 * Check for .env file and required configuration
 */
async function checkConfiguration() {
  try {
    await fs.access(".env");
    console.log("✓ .env file found\n");
  } catch (error) {
    console.error("\n" + "=".repeat(60));
    console.error("✗ ERROR: .env file not found!");
    console.error("=".repeat(60));
    console.error("\nThe application requires a .env configuration file.");
    console.error("\nSteps to fix:");
    console.error("  1. Copy env.template to .env");
    console.error("  2. Edit .env with your settings");
    console.error("  3. Run the application again");
    console.error("\n" + "=".repeat(60) + "\n");

    await waitForExit();
    process.exit(1);
  }
}

/**
 * Run a single session with the current account
 */
async function runAccountSession() {
  const accInfo = await getCurrentAccInfo();

  if (!accInfo) {
    console.error("No accounts found in data/accounts.json");
    // We should probably stop the whole app if no accounts left
    process.exit(1);
  }

  let accountRemoved = false;

  const TARGET_URL = process.env.TARGET_URL;
  const ACCOUNT_EMAIL = accInfo.email;
  const ACCOUNT_PASSWORD = accInfo.password;
  const HEADLESS = accInfo.headless;

  // Validate environment variables - already checked in main() but check again just in case
  if (!TARGET_URL) {
    throw new Error("Missing TARGET_URL");
  }

  // Get proxy configuration
  const proxyConfig = await getProxyConfig();

  let browser;
  let page;

  try {
    // Always launch browser to check login state
    console.log("=== Launching Browser ===\n");
    browser = await launchBrowser(proxyConfig, HEADLESS);
    page = await browser.newPage();

    // Authenticate proxy if credentials are provided
    if (proxyConfig && proxyConfig.config.auth) {
      const { username, password } = proxyConfig.config.auth;
      await page.authenticate({ username, password });
      console.log("✓ Proxy authentication configured\n");
    }

    // Set user agent to avoid detection
    await page.setUserAgent(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    );

    // Navigate to target URL
    console.log(`Navigating to ${TARGET_URL}...`);
    await page.goto(TARGET_URL, {
      waitUntil: "networkidle2",
      timeout: 60000,
    });
    console.log("✓ Page loaded\n");

    // Get page title and URL
    const title = await page.title();
    const currentUrl = page.url();
    console.log(`Page Title: ${title}`);
    console.log(`Current URL: ${currentUrl}\n`);

    // Wait a bit for page to settle
    await new Promise((resolve) => setTimeout(resolve, 2000));

    // Step 1: Determine login state with additional safeguards
    console.log("=== Checking Login State ===\n");
    const loginState = await detectLoginState(page);

    let capturedAuthToken = null;

    if (!loginState.loggedIn) {
      console.log("⚠ Login required");
      console.log(`Reason: ${loginState.reason}\n`);

      // Step 2: Perform login
      if (!ACCOUNT_EMAIL || !ACCOUNT_PASSWORD) {
        throw new Error(
          "Login required but credentials not provided in .env file"
        );
      }

      try {
        // Get max retries from environment (default 3)
        const maxRetries = parseInt(process.env.LOGIN_MAX_RETRIES || "3", 10);

        // Perform login and wait for account info to load
        // Will automatically retry if auth_token is not captured
        capturedAuthToken = await attemptLogin(
          page,
          ACCOUNT_EMAIL,
          ACCOUNT_PASSWORD,
          0,
          maxRetries
        );
        console.log("✓ Authentication successful - auth_token received\n");
      } catch (error) {
        console.error(
          "\n✗ Login failed after all retry attempts:",
          error.message
        );
        console.error("✗ Cannot continue without valid authentication");

        console.log("Removing failed account due to login failure...");
        await removeCurrentAccount();
        accountRemoved = true;

        throw error;
      }
    } else {
      console.log(`✓ Logged-in indicators detected (${loginState.reason})`);
      console.log("⚠ Need to capture auth_token from API...\n");
      
      // User is already logged in, but we need to capture auth_token
      // Trigger auth API by reloading the page and listening for the response
      capturedAuthToken = await captureAuthTokenWhenLoggedIn(page);
      
      if (capturedAuthToken) {
        console.log("✓ auth_token successfully captured\n");
      } else {
        console.log("⚠ Could not capture auth_token, will try to proceed anyway\n");
      }
    }

    // Step 3: Extract cookies from browser
    let cookies = await page.cookies();

    // Step 4: Check for auth_token
    let authToken = cookies.find((c) => c.name === "auth_token");

    if (capturedAuthToken) {
      // We have captured auth_token from login API - merge it
      if (!authToken) {
        console.log("✓ Merging captured auth_token into cookies");
        cookies.push(capturedAuthToken);
        authToken = capturedAuthToken;
      } else if (authToken.value !== capturedAuthToken.value) {
        console.log("✓ Updating auth_token with captured value");
        cookies = cookies.filter((c) => c.name !== "auth_token");
        cookies.push(capturedAuthToken);
        authToken = capturedAuthToken;
      } else {
        console.log("✓ auth_token already in cookies (no merge needed)");
      }
    } else if (!authToken) {
      // No captured token and no auth_token in browser cookies
      // This can happen when user is already logged in but cookies don't have auth_token yet
      console.log("⚠ auth_token NOT found in browser cookies");
      console.log("⚠ User appears logged in, will proceed and let API requests trigger auth_token\n");
      
      // Note: The auth_token might be set via API calls during betting
      // If betting fails due to missing auth_token, it will be caught later
    } else {
      console.log("✓ auth_token found in browser cookies");
    }

    console.log(`✓ Found ${cookies.length} cookies\n`);

    // Display cookie details
    if (cookies.length > 0) {
      console.log("Cookie details:");
      cookies.forEach((cookie) => {
        console.log(
          `  - ${cookie.name}: ${cookie.value.substring(0, 50)}${
            cookie.value.length > 50 ? "..." : ""
          }`
        );
      });

      if (authToken) {
        console.log(
          `\n✓ auth_token confirmed: ${authToken.value.substring(0, 30)}...`
        );
      } else {
        console.log(
          `\n⚠ auth_token not present yet (will be obtained during API requests)`
        );
      }
      console.log();

      // Save cookies to file
      await saveCookies(cookies);
      if (authToken) {
        console.log(
          "✓ All cookies (including auth_token) saved to data/cookie.json"
        );
      } else {
        console.log("✓ Cookies saved to data/cookie.json");
      }
    }

    console.log("\n=== 10bet Authentication Ready ===\n");
    console.log("Generated file: data/cookie.json (saved cookies)\n");

    // Now start continuous betting loop
    const BETBURGER_ACCESS_TOKEN = process.env.BETBURGER_ACCESS_TOKEN;

    if (BETBURGER_ACCESS_TOKEN) {
      await startContinuousBetting(page, BETBURGER_ACCESS_TOKEN, {
        email: ACCOUNT_EMAIL,
        password: ACCOUNT_PASSWORD,
      });
    } else {
      console.log("⚠ BETBURGER_ACCESS_TOKEN not set. Skipping betting.\n");
    }

    // Keep browser open for observation
    console.log("Keeping browser open for observation...");
    console.log("Press Ctrl+C to close the browser and exit.\n");

    // Keep the browser open indefinitely until user stops the process
    // OR until startContinuousBetting throws/returns
    await new Promise(() => {});
  } catch (error) {
    console.error("\n✗ Error occurred:", error.message);
    console.error("Stack trace:", error.stack);
    throw error; // Re-throw to allow main loop to handle restart
  } finally {
    if (browser) {
      try {
        await browser.close();
        console.log("\n✓ Browser closed");
      } catch (e) {
        console.error("Error closing browser:", e.message);
      }
    }

    // If account was NOT removed (e.g. success or non-auth error), rotate to next
    if (!accountRemoved) {
      console.log("Rotating to next account...");
      await rotateAccounts();
    }

    // Return to main loop
  }
}

/**
 * Main application entry point
 */
async function main() {
  console.log("\n" + "=".repeat(60));
  console.log("10BET - Automated Betting System");
  console.log("Version 1.0.0");
  console.log("=".repeat(60) + "\n");

  // Enforce time-limited usage
  await checkAppExpiry();

  // Check for .env file first
  await checkConfiguration();

  // Create data directory if it doesn't exist
  await ensureDataDirectory();

  while (true) {
    try {
      await runAccountSession();
    } catch (error) {
      console.error("Session ended with error:", error.message);
    }

    console.log("\nStarting next session in 5 seconds...");
    console.log("Press Ctrl+C to stop the bot completely.\n");
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
}

async function ensureSessionAfterRefresh(page, accountCredentials) {
  console.log("\n=== Refreshing Session and Capturing auth_token ===");

  // Step 1: Detect current login state BEFORE refresh
  const loginState = await detectLoginState(page);
  
  if (!loginState.loggedIn) {
    if (!accountCredentials?.email || !accountCredentials?.password) {
      throw new Error(
        "Session expired but credentials are not available to re-login"
      );
    }

    console.log("⚠ Session expired - re-authenticating...");
    const maxRetries = parseInt(process.env.LOGIN_MAX_RETRIES || "3", 10);
    const capturedAuthToken = await attemptLogin(
      page,
      accountCredentials.email,
      accountCredentials.password,
      0,
      maxRetries
    );
    console.log("✓ Re-authentication successful\n");
    
    // Merge auth_token and save cookies
    let cookies = await page.cookies();
    if (capturedAuthToken) {
      cookies = cookies.filter((c) => c.name !== "auth_token");
      cookies.push(capturedAuthToken);
      await saveCookies(cookies);
      console.log("✓ Cookies saved after re-authentication\n");
    }
    
    return;
  }

  // Step 2: User is logged in - reload page to refresh sessionStorage and capture auth_token
  console.log(`✓ Session still active (${loginState.reason})`);
  console.log("⚠ Reloading page to refresh session data...\n");
  
  await page.reload({ waitUntil: "networkidle2", timeout: 60000 });
  
  // Wait for page to settle and sessionStorage to populate
  await new Promise((resolve) => setTimeout(resolve, 3000));
  
  console.log("✓ Page reloaded");
  
  // Step 3: Capture auth_token from API response
  console.log("⚠ Capturing auth_token from API...\n");
  const capturedAuthToken = await captureAuthTokenWhenLoggedIn(page);
  
  if (capturedAuthToken) {
    console.log("✓ auth_token successfully captured\n");
  } else {
    console.log("⚠ Could not capture auth_token, existing token will be used\n");
  }

  // Step 4: Merge captured auth_token with cookies and save
  let cookies = await page.cookies();
  let authToken = cookies.find((c) => c.name === "auth_token");

  if (capturedAuthToken) {
    if (!authToken) {
      console.log("✓ Adding captured auth_token to cookies");
      cookies.push(capturedAuthToken);
    } else if (authToken.value !== capturedAuthToken.value) {
      console.log("✓ Updating auth_token with newly captured value");
      cookies = cookies.filter((c) => c.name !== "auth_token");
      cookies.push(capturedAuthToken);
    } else {
      console.log("✓ auth_token already up to date");
    }
  } else if (!authToken) {
    console.log("⚠ auth_token not found after session refresh");
    console.log("⚠ Betting may fail, but will try to continue...");
  }

  await saveCookies(cookies);
  console.log("✓ Cookies saved after session refresh\n");
}

/**
 * Continuous betting loop - fetches valuebets and places bets repeatedly
 */
async function startContinuousBetting(
  page,
  BETBURGER_ACCESS_TOKEN,
  accountCredentials = {}
) {
  const LOOP_DELAY = parseInt(process.env.LOOP_DELAY || "30000", 10); // 30 seconds between loops
  const SESSION_REFRESH_MINS = 10;
  const SESSION_REFRESH_MS = SESSION_REFRESH_MINS * 60 * 1000;

  let roundNumber = 0;
  let lastSessionRefresh = Date.now();

  while (true) {
    roundNumber++;

    console.log("\n" + "=".repeat(60));
    console.log(`BETTING ROUND ${roundNumber}`);
    console.log("=".repeat(60) + "\n");

    try {
      // Refresh browser session every SESSION_REFRESH_MINS minutes
      const timeSinceRefresh = Date.now() - lastSessionRefresh;
      if (timeSinceRefresh >= SESSION_REFRESH_MS) {
        console.log(
          `=== Refreshing Browser Session (every ${SESSION_REFRESH_MINS} mins) ===\n`
        );
        // Note: ensureSessionAfterRefresh will handle the page reload and auth_token capture
        lastSessionRefresh = Date.now();
        await ensureSessionAfterRefresh(page, accountCredentials);
      }

      const valuebetsData = await fetchValuebets(BETBURGER_ACCESS_TOKEN);

      // Filter valuebets by min/max odd values
      if (valuebetsData?.bets && valuebetsData.bets.length > 0) {
        const MIN_ODD = parseFloat(process.env.MIN_ODD || "1.2");
        const MAX_ODD = parseFloat(process.env.MAX_ODD || "3.0");

        console.log(`\n=== Filtering Valuebets by Odds ===`);
        console.log(
          `Total bets before filtering: ${valuebetsData.bets.length}`
        );

        // Filter bets where koef (odds) is within the min/max range
        const filteredBets = valuebetsData.bets.filter((bet) => {
          const koef = parseFloat(bet.koef);
          return koef >= MIN_ODD && koef <= MAX_ODD;
        });

        console.log(`Total bets after filtering: ${filteredBets.length}`);
        console.log(
          `Filtered out: ${
            valuebetsData.bets.length - filteredBets.length
          } bets\n`
        );

        // Update the valuebetsData with filtered bets
        valuebetsData.bets = filteredBets;
        valuebetsData.total = filteredBets.length;
        valuebetsData.total_by_filter = filteredBets.length;
      }

      await saveValuebets(valuebetsData, "data/valuebets.json");

      // Process valuebets - call add API and place bet for each
      if (valuebetsData?.bets && valuebetsData.bets.length > 0) {
        // Filter for 10bet bets
        const tenBetBets = valuebetsData.bets.filter(
          (bet) =>
            bet.bookmaker_id === 24 && bet.direct_link && bet.direct_link !== ""
        );
        console.log(
          `\n=== Found ${tenBetBets.length} 10bet valuebets to process ===\n`
        );

        if (tenBetBets.length === 0) {
          console.log("⚠ No 10bet valuebets found");
        } else {
          const BET_VALUE = parseFloat(process.env.BET_VALUE || "0.1");
          const DELAY_BETWEEN_BETS = parseInt(
            process.env.DELAY_BETWEEN_BETS || "2000",
            10
          );
          const CHECK_DUPLICATES = process.env.CHECK_DUPLICATE_BETS !== "false"; // Default true
          const MIN_BALANCE = parseFloat(process.env.MIN_BALANCE || BET_VALUE); // Default: same as bet value

          let successCount = 0;
          let failCount = 0;
          let skippedCount = 0;

          // Check account balance before placing bets
          console.log("\n=== Checking Account Balance ===\n");
          const balance = await getAccountBalance(page);

          if (balance) {
            console.log(`Account: ${balance.username}`);
            console.log(`Balance: ${balance.formattedBalance}`);
            console.log(
              `Withdrawable: £${balance.withdrawableAmount.toFixed(2)}`
            );
            console.log(`In Play: £${balance.inPlayBalance.toFixed(2)}`);
            console.log(`Bonus: £${balance.bonusBalance.toFixed(2)}`);
            console.log(`Currency: ${balance.currencyCode}\n`);

            // Check if balance is sufficient
            const totalBetsValue = tenBetBets.length * BET_VALUE;
            const availableBalance =
              balance.totalAmount - balance.inPlayBalance;

            if (availableBalance < MIN_BALANCE) {
              console.log("\n⚠ Cannot place bets due to insufficient balance");
              console.log(
                "⚠ Please deposit funds or wait for pending bets to settle\n"
              );

              // Keep browser open for inspection
              console.log("Browser will remain open. Press Ctrl+C to exit.\n");
              await new Promise(() => {});
              return;
            }

            console.log(`✓ Sufficient balance available`);
            console.log(`  Available: £${availableBalance.toFixed(2)}`);
            console.log(`  Total Bets Value: £${totalBetsValue.toFixed(2)}`);
            console.log(
              `  Bets you can place: ${Math.floor(
                availableBalance / BET_VALUE
              )}\n`
            );
          } else {
            console.log("⚠ Could not retrieve balance from session storage");
            console.log(
              "⚠ Continuing anyway, but bets may fail if insufficient balance\n"
            );
          }

          // Fetch bet history once per round (keeps session alive + used for duplicate check)
          let betHistory = [];
          if (CHECK_DUPLICATES) {
            betHistory = await fetchBetHistory(1); // Last 1 day
          }

          // Iterate through each valuebet
          for (let i = 0; i < tenBetBets.length; i++) {
            const bet = tenBetBets[i];
            const betNumber = i + 1;

            console.log(`\n${"=".repeat(60)}`);
            console.log(`Processing Bet ${betNumber}/${tenBetBets.length}`);
            console.log(`${"=".repeat(60)}`);
            console.log(`League: ${bet.league_name || "Unknown"}`);
            console.log(`Event: ${bet.event_name || "Unknown"}`);
            console.log(`Odds: ${bet.koef}`);
            console.log(`Stake: £${BET_VALUE}`);
            console.log(`${"=".repeat(60)}\n`);

            // Check if bet already placed
            if (
              CHECK_DUPLICATES &&
              isBetAlreadyPlaced(bet.direct_link, bet.raw_id, betHistory)
            ) {
              console.log(`  ⚠ Bet already placed - skipping`);
              console.log(`  Selection: ${bet.direct_link}`);
              console.log(`  Event: ${bet.event_name}\n`);
              skippedCount++;
              continue;
            }

            try {
              // Step 1: Add bet to betslip (pass single bet in array)
              const addResponse = await addBetToBetslip(page, bet);

              if (addResponse && addResponse.success) {
                // Step 2: Place bet if add was successful
                const placeResponse = await placeBet(page, bet, BET_VALUE);

                if (placeResponse) {
                  successCount++;
                  console.log(`✓ Bet ${betNumber} placed successfully!\n`);
                } else {
                  failCount++;
                  console.log(`✗ Bet ${betNumber} failed to place\n`);
                }
              } else {
                failCount++;
                console.log(`✗ Bet ${betNumber} failed to add to betslip\n`);
              }
            } catch (error) {
              failCount++;
              console.error(
                `✗ Error processing bet ${betNumber}:`,
                error.message
              );
              console.log(`Continuing with next bet...\n`);
            }

            // Add delay between bets (except after last bet)
            if (i < tenBetBets.length - 1) {
              console.log(
                `⏳ Waiting ${DELAY_BETWEEN_BETS}ms before next bet...\n`
              );
              await new Promise((resolve) =>
                setTimeout(resolve, DELAY_BETWEEN_BETS)
              );
            }
          }

          // Summary
          console.log(`\n${"=".repeat(60)}`);
          console.log(`Round ${roundNumber} Summary`);
          console.log(`${"=".repeat(60)}`);
          console.log(`Total Bets Found: ${tenBetBets.length}`);
          console.log(`⏭ Skipped (Already Placed): ${skippedCount}`);
          console.log(`✓ Successfully Placed: ${successCount}`);
          console.log(`✗ Failed: ${failCount}`);
          const attempted = tenBetBets.length - skippedCount;
          if (attempted > 0) {
            console.log(
              `Success Rate: ${((successCount / attempted) * 100).toFixed(1)}%`
            );
          }
          console.log(`${"=".repeat(60)}\n`);
        }
      } else {
        console.log("⚠ No valuebets found in this round");
        console.log();
      }
    } catch (error) {
      console.error("✗ Error in betting round:", error.message);
      console.error("Continuing to next round...\n");
    }

    // Wait before next round
    console.log(`⏳ Waiting ${LOOP_DELAY / 1000} seconds before next round...`);
    console.log("   Press Ctrl+C to stop the bot\n");
    await new Promise((resolve) => setTimeout(resolve, LOOP_DELAY));
  }
}

// Run the application
main().catch(async () => {
  console.error("Please check your configuration:");
  console.error("  1. .env file exists and is configured");
  console.error("  2. Proxy settings are correct");
  console.error("  3. Credentials are valid");
  console.error("  4. Network connection is stable");
  console.error("=".repeat(60) + "\n");

  // Wait for user to read error before closing

  // Attempt to restart
  console.log("Restarting app...");
  await restartApp();
});
