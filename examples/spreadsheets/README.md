# Set up Meals and Money

Use either workbook on its own. Both contain fictional examples. Keep your filled-in copies in your private Drive and outside the Git checkout.

| Download | What to expect |
| --- | --- |
| [Meal-Planner.xlsx](Meal-Planner.xlsx) | Two weeks of meals, starting on Sunday of the current week |
| [Pocket-Money.xlsx](Pocket-Money.xlsx) | Four example balances, space for two more people and a transaction log |

## Connect a copy to the screen

1. On GitHub, open a workbook above and choose **Download raw file**. If you cloned the project, the files are already in `examples/spreadsheets/`.
2. In Google Drive choose **New → File upload**. Open the uploaded file in Google Sheets and select **File → Save as Google Sheets**. If Drive already converted it, open the native Sheets copy. [Google’s conversion guide](https://support.google.com/docs/answer/9331167?hl=en) explains the difference.
3. In the converted sheet, open **File → Settings**. Match the time zone to the Pi. Use a locale with a decimal point for Money, such as United States. Check the dates and amounts below before connecting.
4. Follow the [Google setup guide](../../docs/configuration.md#google-calendar-and-sheets) to enable the Sheets API and configure the service account key. Share the **converted copy** with the key’s `client_email` as **Viewer**. Leave general access restricted.
5. Copy the part of the converted sheet URL between `/d/` and `/edit`. Set the matching ID in the [private configuration file](../../docs/configuration.md). Leave unused IDs blank.

   ```dotenv
   GOOGLE_MEAL_PLAN_SHEET_ID="your-meal-spreadsheet-id"
   GOOGLE_POCKET_MONEY_SHEET_ID="your-money-spreadsheet-id"
   ```

6. On the Pi run `systemctl --user restart family-screen.service` and reload Chromium. For development, restart the server. Check **Meals** or **Money** with the sample data. To restore a hidden tab, open **System Settings → Sidebar tabs**.

## Plan meals

Keep the tab name `Sheet1` and the headings in row 1. The screen reads columns A through E in order. Look for today’s dinner on Home and check both weeks in Meals.

**Before entering real plans**, replace the formula in A2 with a fixed Sunday date. You can copy A2 and paste **Values only** back into A2. Otherwise the examples move forward every Sunday. The other dates follow A2. Fill the last date formula down to add more days. Keep dates displayed as `YYYY-MM-DD` and use one row per day. Use `|` between items to show separate lines in Meals.

## Track pocket money

Open **Money** and check that Alex has 6.00 and Sam has 5.50. To start fresh, clear the example contents in `Transactions!A2:I5` and replace the sample names **and weekly amounts** in Summary. Keep both header rows and the balance formulas.

| Cells | What to enter |
| --- | --- |
| `Summary!B1:G1` | Up to six unique names. Leave unused columns blank. Keep each person in the same column so their history stays with them. |
| `Summary!B2:G2` | Calculated balances. The screen reads these values and the names above. |
| `Summary!B3:G3` | Optional weekly amounts. Use zero or a blank to skip someone. |
| `Transactions!A:H` | Add one row per entry. Enter the date in A, amounts under the names in B–G and a note in H. Use positive numbers for opening balances or earnings and negative numbers for purchases. |
| `Transactions!I:I` | Leave this column for the weekly script. Keep its existing markers to prevent repeat payments. |

For example, enter `10` under a name and `-2.50` on the next row under the same name. With no other entries the balance should be 7.50. Use plain numbers with a decimal point and no thousands separator.

## Add weekly pocket money automatically

This optional [bound Apps Script](https://developers.google.com/apps-script/guides/bound) runs in Google Sheets, even when the Pi is off. It records credits in the sheet only. The screen still has Viewer access. Use it with this template on a **new copy**. Keep any existing household automation separate.

1. Try a disposable copy first. In **Extensions → Apps Script**, replace the empty starter function in `Code.gs` with the contents of [WeeklyPocketMoney.gs](WeeklyPocketMoney.gs) and save. Match the project time zone in **Project Settings** to the spreadsheet.
2. Select `addWeeklyPocketMoney` and click **Run**. Review Google’s permission prompt for the current spreadsheet. With the original examples, one new row should bring Alex to 10.00 and Sam to 10.50. Run again in the same week and check that the row count stays the same.
3. On your own converted copy, set the names, opening balances and weekly amounts first. Repeat step 1. **Running the function manually counts as this week’s allowance.** Skip the manual run if you want to wait for the first scheduled payment.
4. In Apps Script go to **Triggers → Add Trigger**. Choose `addWeeklyPocketMoney`, **Time-driven**, then **Week timer**. Pick a day and time window, save and authorize if prompted. Use one trigger from one trusted account. [Installable triggers](https://developers.google.com/apps-script/guides/triggers/installable) run as their creator. Only give edit access to people you trust with the script.

Each run checks the week starting Monday in the spreadsheet’s time zone. A document lock prevents overlapping runs. One row records all positive amounts and a **Week of** marker in column I. Changes to amounts after that row apply next week. For corrections or missed weeks, add a manual adjustment row and leave the marker intact. There is no automatic catch-up.

To pause the schedule, delete the trigger under **Triggers** using the account that created it. For a failed run, check **Executions** and the transaction log before retrying. Check that names match, each active amount is a positive number with at most two decimal places, and the tab names and headings are unchanged.
