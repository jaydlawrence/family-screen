import { google } from 'googleapis';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config();

const CREDENTIALS_PATH = process.env.GOOGLE_APPLICATION_CREDENTIALS;
const SHEET_ID = process.env.GOOGLE_MEAL_PLAN_SHEET_ID;

export async function fetchMealPlan() {
  if (!CREDENTIALS_PATH || !SHEET_ID) {
    console.error('[Google Sheets Sync] Missing credentials or Sheet ID');
    return null;
  }

  const resolvedPath = path.isAbsolute(CREDENTIALS_PATH) 
    ? CREDENTIALS_PATH 
    : path.resolve(__dirname, '../../', CREDENTIALS_PATH);

  try {
    const auth = new google.auth.GoogleAuth({
      keyFile: resolvedPath,
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    });

    const sheets = google.sheets({ version: 'v4', auth });
    
    // We fetch columns A to E (Date, Breakfast, Lunch, Dinner, Snack)
    // Adjust range if the sheet name is different
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range: 'Sheet1!A:E', 
    });

    const rows = response.data.values;
    if (!rows || rows.length === 0) {
      console.log('[Google Sheets Sync] No data found.');
      return [];
    }

    // Skip header row if it exists
    const dataRows = rows[0][0].toLowerCase().includes('date') ? rows.slice(1) : rows;

    return dataRows.map(row => ({
      date: row[0],
      breakfast: row[1] || '',
      lunch: row[2] || '',
      dinner: row[3] || '',
      snack: row[4] || '',
    }));
  } catch (error) {
    console.error('[Google Sheets Sync] Fetch failed');
    return null;
  }
}

export async function fetchPocketMoney() {
  const CREDENTIALS_PATH = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  const SHEET_ID = process.env.GOOGLE_POCKET_MONEY_SHEET_ID;

  if (!CREDENTIALS_PATH || !SHEET_ID) {
    console.error('[Google Sheets Sync] Missing credentials or Pocket Money Sheet ID');
    return null;
  }

  const resolvedPath = path.isAbsolute(CREDENTIALS_PATH) 
    ? CREDENTIALS_PATH 
    : path.resolve(__dirname, '../../', CREDENTIALS_PATH);

  try {
    const auth = new google.auth.GoogleAuth({
      keyFile: resolvedPath,
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    });

    const sheets = google.sheets({ version: 'v4', auth });
    
    // Names: Summary!B1:G1
    // Amounts: Summary!B2:G2
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SHEET_ID,
      range: 'Summary!B1:G2', 
    });

    const rows = response.data.values;
    if (!rows || rows.length < 2) {
      console.log('[Google Sheets Sync] No pocket money data found.');
      return [];
    }

    const names = rows[0];
    const amounts = rows[1];

    return names.map((name, index) => ({
      name,
      amount: parseFloat((amounts[index] || '0').replace('$', '').replace(',', '')) || 0,
    })).filter(item => item.name); // Filter out empty columns
  } catch (error) {
    console.error('[Google Sheets Sync] Pocket money fetch failed');
    return null;
  }
}
