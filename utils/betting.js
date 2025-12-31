import httpClient from "./httpClient.js";
import { loadCookies } from "./browser.js";
import fs from "fs/promises";
import path from "path";
import XLSX from "xlsx";

function decimalToFractional(decimal) {
  // subtract the stake
  let value = decimal - 1;

  // convert to fraction with precision
  const precision = 1000000;
  let numerator = Math.round(value * precision);
  let denominator = precision;

  // reduce the fraction
  const gcd = (a, b) => (b === 0 ? a : gcd(b, a % b));
  const g = gcd(numerator, denominator);

  numerator /= g;
  denominator /= g;

  return `${numerator}/${denominator}`;
}

/**
 * Convert cookies array to Cookie header string
 * Filters out any corrupted or invalid cookies
 */
function cookiesToString(cookies) {
  if (!cookies || cookies.length === 0) {
    return "";
  }

  // Filter and clean cookies
  const validCookies = cookies
    .filter((cookie) => {
      // Must have name and value
      if (!cookie.name || cookie.value === undefined) {
        return false;
      }

      // Filter out cookies with newlines or other control characters in value
      if (typeof cookie.value === "string" && /[\n\r\t]/.test(cookie.value)) {
        console.log(`  ⚠ Skipping corrupted cookie: ${cookie.name}`);
        return false;
      }

      // Filter out cookies with newlines in sameSite or other attributes
      if (
        cookie.sameSite &&
        typeof cookie.sameSite === "string" &&
        /[\n\r\t]/.test(cookie.sameSite)
      ) {
        console.log(
          `  ⚠ Skipping cookie with corrupted sameSite: ${cookie.name}`
        );
        return false;
      }

      return true;
    })
    .map((cookie) => `${cookie.name}=${cookie.value}`);

  return validCookies.join("; ");
}

function encode10betRef(eventId, decimalOdds, status = 0) {
  const fractionalOdds = decimalToFractional(decimalOdds);
  const str = `${eventId}:${fractionalOdds}::${status}`;
  const encoded = btoa(str);
  const betRef = encoded.replace(/=+$/, "");
  return betRef;
}

/**
 * Save API response to JSON file for debugging
 * @param {Object} responseData - API response data
 * @param {string} apiType - Type of API call (add, stake, place)
 */
async function saveApiResponse(responseData, apiType) {
  try {
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const dataPath = process.env.DATA_FOLDER_PATH || "data";
    const apiResponsesDir = path.join(dataPath, "api-responses");
    const filename = path.join(apiResponsesDir, `${apiType}-${timestamp}.json`);

    // Ensure directory exists
    await fs.mkdir(apiResponsesDir, { recursive: true });

    await fs.writeFile(filename, JSON.stringify(responseData, null, 2));
    
    // Cleanup old API response files (older than 24 hours) to prevent disk buildup
    await cleanupOldApiResponses(apiResponsesDir);
  } catch (error) {
    console.error(`  ⚠ Failed to save ${apiType} API response:`, error.message);
  }
}

/**
 * Delete API response files older than 24 hours
 */
async function cleanupOldApiResponses(directory) {
  try {
    const files = await fs.readdir(directory);
    const now = Date.now();
    const maxAge = 24 * 60 * 60 * 1000; // 24 hours
    
    let deletedCount = 0;
    for (const file of files) {
      const filePath = path.join(directory, file);
      const stats = await fs.stat(filePath);
      
      if (stats.isFile() && now - stats.mtimeMs > maxAge) {
        await fs.unlink(filePath);
        deletedCount++;
      }
    }
    
    if (deletedCount > 0) {
      console.log(`  🧹 Cleaned up ${deletedCount} old API response file(s)`);
    }
  } catch (error) {
    // Silently fail - not critical
  }
}

export async function addBetToBetslip(page, valueBet) {
  try {
    console.log(`  🔍 Searching for event: ${valueBet.event_name}`);

    // const clearSearchButton = '.ta-Button.ta-clear-button';
    // await page.waitForSelector(clearSearchButton, { timeout: 10000 });
    // await page.click(clearSearchButton);
    // await new Promise(resolve => setTimeout(resolve, 2000));
    
    // Find the search input element with class "ta-TextInput SearchInput"
    const searchInputSelector = 'input.ta-TextInput.SearchInput';
    
    // Wait for the search input to be available
    await page.waitForSelector(searchInputSelector, { timeout: 10000 });
    
    // Click on the search input to focus it
    await page.click(searchInputSelector);
    
    // Clear any existing text
    await page.evaluate((selector) => {
      const input = document.querySelector(selector);
      if (input) {
        input.value = '';
      }
    }, searchInputSelector);
    
    // Type the event name
    await page.type(searchInputSelector, valueBet.event_name.replace("-", "v"), { delay: 50 });
    
    console.log(`  ✓ Entered event name: ${valueBet.event_name}`);
    
    // Wait for search results dropdown to appear
    await new Promise(resolve => setTimeout(resolve, 1000));
    
    // Find and click the first search result item
    const searchResultSelector = 'a.ta-Button.ta-searchResultItem';
    
    try {
      // Wait for search results to appear
      await page.waitForSelector(searchResultSelector, { timeout: 5000 });
      
      // Click the first search result
      await page.click(searchResultSelector);
      
      console.log(`  ✓ Selected first search result`);
      
      // Wait a bit for the selection to be processed
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      return { success: true };
    } catch (searchError) {
      console.error(`  ✗ No search results found for: ${valueBet.event_name}`);
      return { success: false, reason: 'no_search_results', message: 'No search results found' };
    }
  } catch (error) {
    console.error(`  ✗ Failed to search for event:`, error.message);
    return { success: false, reason: 'search_failed', message: error.message };
  }
}

/**
 * Place bet using stake API response
 * @param {Object} stakeApiResponse - Response from stake API
 * @param {number} stakeAmount - Stake amount from BET_VALUE env
 * @returns {Promise<Object>} Place bet response
 */
export async function placeBet(page, valueBet, stakeAmount = 0.1) {
  try {
    console.log(`  🎯 Placing bet with stake: £${stakeAmount}`);
    await new Promise(resolve => setTimeout(resolve, 2000));
    // Find the "Resultado final" (Final Result) market container
    const marketSelector = 'div.ta-FlexPane.ta-ExpandableView.ta-AggregatedMarket.ta-MarketName-Resultadofinal.ta-AggregationType-GENERIC';
    
    // // Wait for the market to be available
    // await page.waitForSelector(marketSelector, { timeout: 10000 });
    // await new Promise(resolve => setTimeout(resolve, 2000));
    // console.log(`  ✓ Found "Resultado final" market`);
    
    // Find the selection button within the market
    // The button is a child of the market container
    const selectionButtonSelector = `${marketSelector} div.ta-HideablePane div.ta-SelectionButtonView.ta-Normal`;
    
    try {
      // Wait for the selection button to appear
      await page.waitForSelector(selectionButtonSelector, { timeout: 5000 });
      
      // Click the selection button to add to betslip
      await page.click(selectionButtonSelector);
      await new Promise(resolve => setTimeout(resolve, 2000));
      console.log(`  ✓ Clicked selection button`);
      
      // Wait for the betslip to update
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Step 2: Input stake amount
      const stakeInputSelector = 'input.ta-TextInput.text-input.ta-StakeInput';
      
      try {
        // Wait for the stake input to appear
        await page.waitForSelector(stakeInputSelector, { timeout: 5000 });
        
        // Clear any existing value and input the stake amount
        await page.click(stakeInputSelector, { clickCount: 3 }); // Triple click to select all
        await page.type(stakeInputSelector, stakeAmount.toString());
        
        console.log(`  ✓ Entered stake amount: £${stakeAmount}`);
        
        // Wait 5 seconds before clicking place bet button
        await new Promise(resolve => setTimeout(resolve, 5000));
        
        // Step 3: Click the place bet button
        const placeBetButtonSelector = 'div.ta-Button.ta-AnimatedButton-button.ta-PlaceBetButton.ACTIVE';
        
        try {
          // Wait for the place bet button to be active
          await page.waitForSelector(placeBetButtonSelector, { timeout: 5000 });
          
          // Click the place bet button
          await page.click(placeBetButtonSelector);
          
          console.log(`  ✓ Clicked place bet button`);
          
          // Wait for bet to be processed
          await new Promise(resolve => setTimeout(resolve, 1000));
          
          return { success: true };
        } catch (placeBetError) {
          console.error(`  ✗ Place bet button not found or not active`);
          return { success: false, reason: 'place_bet_button_not_found', message: 'Place bet button not found or not active' };
        }
      } catch (stakeInputError) {
        console.error(`  ✗ Stake input not found`);
        return { success: false, reason: 'stake_input_not_found', message: 'Stake input not found' };
      }
    } catch (buttonError) {
      console.error(`  ✗ Selection button not found in "Resultado final" market`);
      return { success: false, reason: 'selection_button_not_found', message: 'Selection button not found' };
    }
    
  } catch (error) {
    console.error(`  ✗ Failed to place bet:`, error.message);
    return { success: false, reason: 'place_bet_failed', message: error.message };
  }
}

/**
 * Fetch bet history from 10bet API
 * @param {number} daysBack - Number of days to look back (default 7)
 * @returns {Promise<Array>} Array of placed bets
 */
export async function fetchBetHistory(daysBack = 7) {
  try {
    const cookies = await loadCookies();
    if (!cookies || cookies.length === 0) {
      console.error("✗ No cookies found. Please login first.");
      return [];
    }
    const cookieString = cookiesToString(cookies);

    // Calculate date range
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - daysBack);

    const requestBody = {
      filterCriteria: {
        to: to.toISOString(),
        from: from.toISOString(),
      },
      oddsFormat: "fractional",
      pagination: {
        itemsPerPage: 100, // Get more bets to check thoroughly
        page: 1,
      },
    };

    const url = "https://sportswidget.10bet.mx/bets";

    const response = await httpClient.post(url, requestBody, {
      headers: {
        accept: "*/*",
        "accept-language": "en-GB,en-US;q=0.9,en;q=0.8",
        connection: "keep-alive",
        cookie: cookieString,
        "content-type": "application/json",
        origin: "https://www.10bet.mx",
        referer: "https://www.10bet.mx/historial-apuestas",
        "sec-fetch-dest": "empty",
        "sec-fetch-mode": "cors",
        "sec-fetch-site": "same-site",
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
      },
    });

    const bets = response.data?.data?.bets || [];
    console.log(`  ℹ Fetched ${bets.length} bets from last ${daysBack} days`);

    // Save only essential bet history data to JSON file
    try {
      // Export the same data set to Excel for easier viewing
      const excelHeaders = [
        "Bet ID",
        "Status",
        "Placement Time",
        "Settled Time",
        "Sport",
        "Event Name",
        "Event Start Time",
        "Market Name",
        "Selection",
        "Odds",
        "Stake",
        "Potential Payout",
      ];

      const excelRows = bets.flatMap((bet) => {
        if (!bet.legs || bet.legs.length === 0) {
          return [
            {
              "Bet ID": bet.id || "",
              "Status": bet.status || "",
              "Placement Time": bet.placementTime || "",
              "Settled Time": bet.settled || "",
              "Sport": "",
              "Event Name": "",
              "Event Start Time": "",
              "Market Name": "",
              "Selection": "",
              "Odds": bet.odds || "",
              "Stake": bet.funds?.stake ?? "",
              "Potential Payout": bet.funds?.payout ?? "",
            },
          ];
        }

        return bet.legs.flatMap((leg) => {
          const parts = leg.parts && leg.parts.length > 0 ? leg.parts : [null];

          return parts.map((part) => ({
            "Bet ID": bet.id || "",
            "Status": bet.status || "",
            "Placement Time": bet.placementTime || "",
            "Settled Time": bet.settled || "",
            "Sport": leg.legInfo?.sportId || "",
            "Event Name": leg.legInfo?.eventName || "",
            "Event Start Time": leg.legInfo?.eventStartTime || "",
            "Market Name": part?.marketName || "",
            "Selection": part?.selectionName || "",
            "Odds": leg.odds || "",
            "Stake": bet.funds?.stake ?? "",
            "Potential Payout": bet.funds?.payout ?? "",
          }));
        });
      });

      const workbook = XLSX.utils.book_new();
      const worksheet =
        excelRows.length > 0
          ? XLSX.utils.json_to_sheet(excelRows, { header: excelHeaders })
          : XLSX.utils.aoa_to_sheet([excelHeaders]);

      XLSX.utils.book_append_sheet(workbook, worksheet, "Bet History");

      // Include date in filename so each day's export is preserved
      const exportDate = to.toISOString().split("T")[0]; // YYYY-MM-DD
      const dataPath = process.env.DATA_FOLDER_PATH || "data";
      const excelFilename = path.join(dataPath, `bet-history-${exportDate}.xlsx`);

      XLSX.writeFile(workbook, excelFilename);
      console.log(`  ✓ Bet history exported to ${excelFilename}`);
      return excelRows;
    } catch (error) {
      console.error(`  ✗ Failed to save bet history:`, error.message);
      return [];
    }
  } catch (error) {
    console.error("✗ Failed to fetch bet history:", error.message);
    return [];
  }
}

/**
 * Check if a bet has already been placed
 * @param {string} selectionId - Selection ID from the bet
 * @param {string} eventId - Event ID from the bet
 * @param {Array} betHistory - Array of placed bets from fetchBetHistory
 * @returns {boolean} True if bet already placed
 */
export function isBetAlreadyPlaced(event_name, betHistory) {
  if (!betHistory || betHistory.length === 0) {
    return false;
  }

  // Check if any bet in history matches this selection and event
  const found = betHistory.map((bet) => bet["Event Name"]);
  return found.includes(event_name.replace("-", "v"));
}

export default {
  addBetToBetslip,
  placeBet,
  fetchBetHistory,
  isBetAlreadyPlaced,
};
