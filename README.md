# Expense Tracker

Open it on a phone or PC: https://shinobiryy.github.io/expense-tracker/

Tap **Add expense** and answer one question at a time: what it was, how much, category, how you paid, who paid, whether it is split with others, and an optional picture. The date and time are added for you. Expenses are saved on the device first, then sent to your own Google Sheet, so it also works offline.

Tap **Add receipt** to take or choose a picture of a receipt instead. The app fills in the name (the item when there is only one, otherwise the store), the total and the date, and suggests the category and mode of payment. You check the answers one by one, choose whether it counts on the day of the receipt or today, and then save it. This needs internet and a one-time setup, see below.

On a phone it opens on what you spent today, this week and this month, with **Add expense** at the bottom. Swipe the colored part to the left to see one category at a time: what you spent on it, what is left of its budget, and only its expenses below. Choose which section comes first in **Settings > Main section**. From the first section, swipe from left to right for transactions by day, week, month or year, and for the settings. On a PC it has an **Overview** of your spending by day, week, month or year: the total compared with the period before, a chart, and the split by category and mode of payment. Click a column to open that day or month. Weeks start on Sunday.

When an expense is split, tap everyone who shares it, or **Someone else** for a new person. Split it equally, or choose **Exact amounts** and type the ones you know: the rest is shared equally. If you paid, mark who already paid you, and choose whether only your share or the full amount counts in your spending and budget. If someone else paid, the app asks whether you already paid that person back. Choose nobody when it is not split. You can change this later with **Edit**.

Each expense with others shows where it stands: **Ana owes you ₱350.00**, **You owe Nicole ₱350.00**, or **Fully settled**. When someone pays you later, open the expense and tap the circle next to their name.

Tap the speech bubble on the home screen, or **Ask AI** in the menu, to ask about your spending or to add an expense by typing, like "lunch 150 GCash". It can calculate too, like "how many days should I not spend to have 400 a day?" You check what it prepared and tap **Save**. It uses the same free Gemini key as the receipts, see below.

The eye next to **Spent today** hides all amounts on that device. Tap it again to show them.

Choose **Automatic**, **Light** or **Dark** in **Settings > Appearance**, and one of twelve colors for the gradient, the buttons and the charts. Automatic follows your device. Each device keeps its own choice.

## Connect your Google Sheet

Do this once, on a PC. It takes a few minutes.

1. Open your Google Sheet. Choose **Extensions > Apps Script**.
2. Delete the code shown there. Paste in everything from [`google/Code.gs`](google/Code.gs).
3. Near the top, replace `CHANGE-ME` with your own passcode, at least 8 characters. Keep the quote marks. Press **Ctrl+S**.
4. Click **Deploy > New deployment**. Click the gear and choose **Web app**.
5. Set **Execute as** to **Me** and **Who has access** to **Anyone**. Click **Deploy**.
6. Click **Authorize access** and choose your account. Google warns that it has not verified the app, because it is your own script. Click **Advanced**, then **Go to (project name)**, then **Allow**.
7. Copy the **Web app URL**. It ends with `/exec`.
8. In the Expense Tracker, open **Settings**, paste the link, type your passcode, and tap **Connect**.

"Anyone" means the app can reach the script without a Google login. The script still refuses every request without your passcode, and your sheet stays private.

### Update the script

Do this when the app says the script in your sheet needs an update. Your link and your passcode stay the same.

1. Open your sheet, choose **Extensions > Apps Script**, and copy your passcode from near the top.
2. Replace all the code with the current [`google/Code.gs`](google/Code.gs), and put your passcode back in place of `CHANGE-ME`. Press **Ctrl+S**.
3. Choose **Deploy > Manage deployments**, click the pencil, set **Version** to **New version**, and click **Deploy**. Do not make a new deployment, because that changes the link.

### Log in a Salary Strat tab too (optional)

The script can also write every expense in another spreadsheet of yours, in a tab named **Salary Strat**: the amount (negative) in column P for Food, J for Bills or N for Gas, and the description in the column to the right. What someone else paid is logged once it is settled. Other categories you add go to column P too. The app takes the automatic budgets for Food, Bills and Gas from there. On the 14th the script copies the month below itself, empties the entries, hides the old month, and points `G7` of the **Main Sheet** tab at the new balance.

1. Paste the ID of that spreadsheet in `SALARY_SHEET` near the top of the script, and press **Ctrl+S**.
2. Choose **tryNextMonthOnACopy** next to **Run** to see the next month in a test copy of the spreadsheet. Delete the copy afterwards.
3. Choose **setUpSalaryStrat** and click **Run**. It turns on the nightly check.
4. Deploy a **New version** as described above.

### Read receipts and Ask AI (optional)

Google Gemini reads the receipts and answers in **Ask AI**, with one free key of your own. **Ask AI** sends your question, totals, budgets and latest 300 expenses, without locations or pictures. On the free tier, Google may use what you send, so the pictures of your receipts too, to improve its products. When the free limit is used up, both stop until later. Without billing on the key's project, nothing is charged.

1. Open https://aistudio.google.com/apikey, sign in, and create an API key. Do not turn on billing for its project, so it stays free.
2. Paste the key in `GEMINI_KEY` near the top of the script, and press **Ctrl+S**.
3. Choose **tryReceiptReader** next to **Run** and click **Run**. Allow the new permission: the script needs it to contact Gemini. The log should say **Ready**.
4. Deploy a **New version** as described above.

Never put the key anywhere public. It stays in your own script.

### Your other devices

On the connected device, open **Settings > Copy code for another device** and send the code to yourself. It contains your passcode, so do not share it. On an iPhone, add the app to the Home Screen first, open it from there. Paste the code in **Settings**.

## Good to know

- The **Location** column says where you were when you added an expense: the address, linked to the spot on Google Maps. Your phone asks for permission the first time. If the location is off, blocked or not found, the expense is saved without it. Turn it off in **Settings > Location**. It needs version 7 of the script.
- The **Split** column holds the full amount, the number of people, the names, exact amounts, and who paid you back on which day. **Amount** is what counts: your share, or everything. Splitting and **Ask AI** need version 8 of the script.
- Expenses go to a tab named **Expenses**. Pictures go to a private Drive folder named **Expense Tracker Photos**.
- Swipe an expense to the left to edit or delete it, or open it and use the buttons there. You can also change its row in the sheet. Keep the columns in their order.
- An expense that someone else paid is red until you open it and tap **Yes, mark as paid**. You can set the date and time and add a picture as proof. It counts in your spending from the day of the expense.
- Deleting an expense also moves its pictures to the Drive trash.
- **Settings > Categories and budgets** adds and renames categories and sets a budget for each. A new name changes only what the app shows: the sheet keeps the original. Budgets are for the month from the 14th to the 13th. Food, Bills and Gas can follow the Salary Strat tab (**Automatic**) or use an amount of your own. What is left for Food is shared equally over the remaining days, so its bar is about today. The other bars show what is left of the whole month.
- **Modes of payment** in the menu adds or deletes the buttons you choose from. Ones that you type while adding an expense are offered next time too.
- Until an expense is synced, it exists only on that device. Do not clear the browser data before then.
- After changing the script, use **Deploy > Manage deployments > Edit > New version**, so the link stays the same.

## Change the app

There is no build step. Push to `main` and GitHub Pages updates in a minute or two. Run the tests with `node --test`. Never commit a passcode or the web app link: this repository is public.
