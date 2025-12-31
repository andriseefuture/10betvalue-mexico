import fs from 'fs/promises';

const ACCOUNTS_PATH = "data/accounts.json";

export async function getAccountList() {
    try {
        const accData = await fs.readFile(ACCOUNTS_PATH, "utf-8");
        return JSON.parse(accData);
    } catch (error) {
        return [];
    }
}

export async function getCurrentAccInfo() {
    const accounts = await getAccountList();
    return accounts.length > 0 ? accounts[0] : null;
}

export async function removeCurrentAccount() {
    const accounts = await getAccountList();
    if (accounts.length > 0) {
        accounts.shift(); // Remove first element
        await fs.writeFile(ACCOUNTS_PATH, JSON.stringify(accounts, null, 4));
    }
}

export async function rotateAccounts() {
    const accounts = await getAccountList();
    if (accounts.length > 0) {
        const first = accounts.shift();
        accounts.push(first);
        await fs.writeFile(ACCOUNTS_PATH, JSON.stringify(accounts, null, 4));
    }
}
