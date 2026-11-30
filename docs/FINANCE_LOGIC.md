# Finance logic: every rule the app uses

**Written:** 30 November 2026, against commit `d02b85f` on `dev`.

**How to use this file:** each rule has a number. Tick **Approve**, or write what should change. Nothing here changes until you say so. Amounts are in rupees; the app stores everything internally as whole paise (₹1 = 100 paise), so there is never a rounding error.

**Status of prod:** rules F-41 to F-44 (net worth over time) are built on dev but not yet released to prod.

---

## A. Money basics

**F-01. Whole paise only.** Every amount is stored and calculated in whole paise, never decimals. ₹0.10 + ₹0.20 is exactly ₹0.30.
- [ ] Approve  - [ ] Change: ____

**F-02. Reading amounts you type.** "300" = ₹300; "1,250.75" = ₹1,250.75; "1.5k" = ₹1,500; "1.25 lakh" or "1.25L" = ₹1,25,000; "2 cr" = ₹2,00,00,000. Anything unclear (e.g. "12.345") is refused and you're asked, never guessed.
- [ ] Approve  - [ ] Change: ____

**F-03. Showing amounts.** Full figures use Indian grouping: ₹1,24,057. Charts and tight spaces use short forms: ₹53.3K, ₹1.25L, ₹1.5Cr. Short forms are for looking only, never for checking totals.
- [ ] Approve  - [ ] Change: ____

**F-04. Dates are your local day (India).** A transaction belongs to the calendar day you pick, not to a UTC time. Spending at 1 a.m. on the 1st counts in the new month.
- [ ] Approve  - [ ] Change: ____

**F-05. A month runs from the 1st to the last day.** A week runs Monday to Sunday.
- [ ] Approve  - [ ] Change: ____

---

## B. Accounts

**F-06. Kinds of account.**
- **Accounts:** money you hold (bank, cash, EF, stocks, MF, EPF).
- **Cards & loans:** money you owe.
- **Spending categories:** where money goes.
- **Income sources:** where money comes from.
- **Opening balance:** a hidden balancing account (see F-09).
- [ ] Approve  - [ ] Change: ____

**F-07. Account balances are never typed in; they are always added up from transactions.**
- A bank account's balance = everything in − everything out.
- A card's balance = what you owe: purchases − payments.
- [ ] Approve  - [ ] Change: ____

**F-08. A card below ₹0 means you've paid more than the app knows you spent on it.** It shows as negative "Owed". The fix is to record the purchases, or what you owed before you started tracking (F-09).
- [ ] Approve  - [ ] Change: ____

**F-09. Opening balance = what an account held before you started tracking.**
- It is not income and not spending.
- Setting it again **replaces** the old value; it never adds to it.
- Activity recorded after it is kept.
- Setting ₹0 clears it.
- [ ] Approve  - [ ] Change: ____

**F-10. Default account.** The one you mark **Make default** (Canara) is used whenever you don't say how you paid. Only one account can be the default.
- [ ] Approve  - [ ] Change: ____

**F-11. "✓ Savings" accounts.** You choose which accounts hold savings (EF, stocks, savings account, etc.). This one switch decides two things: what counts as **Saved** (F-33) and what counts in **Net worth** (F-41). Only accounts you hold can be marked, not cards or categories.
- [ ] Approve  - [ ] Change: ____

**F-12. Emergency fund.** One account is marked as your emergency fund, with a target.
- Its amount = that account's balance. It is not extra money on top.
- Only one EF at a time; choosing another moves the mark.
- [ ] Approve  - [ ] Change: ____

**F-13. Accounts are archived, not deleted.** An account with history can't be deleted, because that would silently change past totals. Archiving hides it from pickers and keeps its history.
- [ ] Approve  - [ ] Change: ____

**F-14. Accounts holding ₹0 are counted, not listed,** on Finance ("+3 with no balance").
- [ ] Approve  - [ ] Change: ____

---

## C. Transactions: what each kind does

Every transaction moves money from one place to another, and the two sides always add to zero. That is what makes the rules below hold automatically.

**F-15. Expense (from a bank or cash).** Money leaves your account into a spending category.
- Counts as **Spent**. Lowers the account.
- *Example:* ₹500 gym from Canara: Canara −500, "Gym & boxing" +500.
- [ ] Approve  - [ ] Change: ____

**F-16. Card purchase.** A spending category goes up, and what you owe on the card goes up by the same amount.
- Counts as **Spent** on the day you buy, not when you pay the bill.
- *Example:* ₹2,000 Swiggy on SBI card: Eating out +2,000, SBI card owed +2,000.
- [ ] Approve  - [ ] Change: ____

**F-17. Card payment (paying the bill).** Money leaves your bank and what you owe on the card falls by the same amount.
- **Not spending,** because the spending was already counted at purchase (F-16). Counting it again would double it.
- *Example:* pay ₹2,000 SBI bill from ICICI Salary: ICICI −2,000, SBI owed −2,000.
- [ ] Approve  - [ ] Change: ____

**F-18. Card bills from before you started tracking.** If you don't have the itemised purchases, log the bill **once** as a card purchase in a category like "CC payments" / "Card bills (unitemised)", then log the payment.
- Spent +bill once, card back to ₹0, salary account down once.
- *This is how your ₹24,059 + ₹7,168 are now recorded in prod.*
- [ ] Approve  - [ ] Change: ____

**F-19. Income.** Money arrives in your account from an income source (Salary, etc.).
- Counts as **Income**.
- Only money you **earned** is income. Moving your own money between accounts never is (F-20).
- [ ] Approve  - [ ] Change: ____

**F-20. Transfer.** Money moves between two of your own accounts.
- Not income, not spending.
- The two accounts must be different.
- *Example:* ₹15,000 ICICI Salary to SBI EF: ICICI −15,000, EF +15,000.
- [ ] Approve  - [ ] Change: ____

**F-21. Refund.** Money comes back into a spending category, reducing that category's spending. It is not income. *(Built in the engine; there is no button or message for it yet.)*
- [ ] Approve  - [ ] Change: ____

**F-22. Investment buy / sell.**
- **Buying** moves cash into the investment; it isn't spending.
- **Selling:** cash comes in, the holding goes down by what it cost, and any profit or loss is recorded as "realised gain". That is kept separate from Income so it doesn't inflate your savings rate.
- *(Built in the engine; there is no button for it yet.)*
- [ ] Approve  - [ ] Change: ____

**F-23. Editing and deleting.**
- Editing a transaction replaces it whole.
- Deleting hides it from every total immediately. It is kept in an audit log, so it can be restored.
- [ ] Approve  - [ ] Change: ____

---

## D. Monthly figures (Home and Finance tiles)

**F-24. Income this month** = all Income transactions dated this month.
- Excludes transfers, opening balances and realised investment gains.
- [ ] Approve  - [ ] Change: ____

**F-25. Spent this month** = everything that went into spending categories this month: expenses plus card purchases, minus refunds.
- Excludes card payments, transfers and savings moves.
- [ ] Approve  - [ ] Change: ____

**F-26. Spending by category (donut).**
- Shows this month's spending per category, largest first, the top 5 (6 on Finance) plus "Other".
- Percentages always add up to exactly 100%; the rounding is shared out fairly.
- Categories with ₹0 (or net negative after a refund) are left out.
- [ ] Approve  - [ ] Change: ____

**F-27. Monthly spend chart** = Spent (F-25) for each of the last 6 months, with empty months shown as ₹0.
- [ ] Approve  - [ ] Change: ____

**F-28. Recent** = the newest transactions, 4 on Home and 5 on Finance.
- [ ] Approve  - [ ] Change: ____

---

## E. Budget

**F-29. A budget is one plan per month,** with a limit per category you choose. Leaving a category blank means it isn't budgeted.
- [ ] Approve  - [ ] Change: ____

**F-30. A category's spending against its budget** = spending in that category this month, under the same rules as F-25.
- [ ] Approve  - [ ] Change: ____

**F-31. Per-category status:**
- **Unspent:** nothing spent yet.
- **On track:** under 85% of the limit.
- **Nearly spent:** 85% or more.
- **Over:** above 100%.
- Spending in a category with a ₹0 limit counts as "Over".
- Bars stop at full; the real percentage (e.g. 150%) is still shown.
- [ ] Approve  - [ ] Change: ____

**F-32. Budget totals.**
- **Planned:** all category limits added up.
- **Spent:** spending in budgeted categories only.
- **Ring %:** Spent ÷ Planned.
- **Home sentence:** "₹X left of your ₹Y plan" or "₹X over this month's plan", based on the **overall** total, the same figure as the ring.
- The Budget screen additionally lists categories that are over, separately ("Over in Groceries, Eating out").
- [ ] Approve  - [ ] Change: ____

**F-33. Rollover** *(built, not switched on in the app)*. A category marked "rollover" carries its **unspent** amount into next month. Overspending does not reduce next month.
- [ ] Approve  - [ ] Change: ____

---

## F. Savings

**F-34. Saved this month** = money moved **into** "✓ Savings" accounts this month, minus money moved back out.
- Moving between two savings accounts (e.g. EF to FD) changes nothing.
- Spending straight from a savings account reduces it.
- Opening balances don't count; that money was already there.
- *Example:* ₹15,000 salary → EF = Saved ₹15,000.
- [ ] Approve  - [ ] Change: ____

**F-35. Savings rate** = Saved ÷ Income, shown as a whole percentage. Not shown when there is no income yet.
- [ ] Approve  - [ ] Change: ____

**F-36. Left over** = Income − Spent − Saved. This is what's still free to use.
- *Example:* ₹1,24,057 − ₹31,227 − ₹15,000 = ₹77,830.
- [ ] Approve  - [ ] Change: ____

**F-37. Savings goal for the month.** You set "how much do you want to save this month" on the Budget screen.
- Progress = Saved (F-34) against that goal.
- It says "₹X to go" until it's reached, then "✓ Goal reached".
- [ ] Approve  - [ ] Change: ____

**F-38. Emergency fund progress** = the EF account's balance against its target, with "₹X to go" or "✓ Target reached".
- [ ] Approve  - [ ] Change: ____

**F-39. "Covers N months of spending"** = EF balance ÷ your average monthly spending, rounded **down** to one decimal, so it never overstates your safety net.
- The average uses the last 6 months that had any spending; months with nothing recorded are ignored.
- [ ] Approve  - [ ] Change: ____

**F-40. Messages like "50k to savings", "saved 20000", "add 15k to emergency fund", "EF mein 10k"** become a **transfer** from your default account into your savings account, never an expense.
- With several savings accounts and none named, you pick.
- Spelling slips such as "emergenxy fund" still work.
- [ ] Approve  - [ ] Change: ____

---

## G. Net worth (your definition, 30 Nov)

**F-41. Net worth = accounts marked "✓ Savings" − everything you owe on cards and loans.** Your salary and spending accounts are never included.
- *Example:* EF ₹1,05,000 + Stocks ₹43,000 (once marked) − card debt ₹0 = ₹1,48,000.
- [ ] Approve  - [ ] Change: ____

**F-42. What moves net worth.**
- **Up:** money moved into savings; paying off a card from salary (the debt falls).
- **Down:** spending on a card; spending from a savings account.
- **No change:** salary arriving; spending from the salary account.
- [ ] Approve  - [ ] Change: ____

**F-43. Net worth over time** = net worth at the end of each month, from your first transaction onwards. Quiet months carry the last value forward.
- [ ] Approve  - [ ] Change: ____

**F-44. "▲/▼ ₹X since last month"** = this month-end figure minus last month's. It appears once there are two months of history.
- [ ] Approve  - [ ] Change: ____

---

## H. Weekly recap (Home, Monday to Wednesday)

**F-45. Last week's spending** = Spent (F-25 rules) from Monday to Sunday of last week, compared with the week before (▲/▼ ₹X).
- Hidden once you tap Dismiss, for that week only.
- [ ] Approve  - [ ] Change: ____

---

## I. The assistant (reading messages)

**F-46. Routing.** Money messages go to finance; workout messages ("bench 60kg") are refused politely, never read as money. "500 for gym" is money.
- [ ] Approve  - [ ] Change: ____

**F-47. Which kind of transaction.** The first match wins:
1. **Card payment:** a card named with "bill / payment / clear / paid off".
2. **Savings move:** see F-40.
3. **Transfer:** a word like "moved / transfer / sent / daale" with one of your accounts, or two of your accounts named.
4. **Income:** "salary / credited / received / bonus / mila".
5. **Otherwise expense.**
- Refunds aren't read from messages yet.
- [ ] Approve  - [ ] Change: ____

**F-48. Category for an expense.** The first that applies:
1. What you chose before for the same shop or description, most often, and the most recent on a tie.
2. A cue word ("swiggy" → Eating out, "petrol" → Bike & petrol, "whey" → Whey & creatine…).
3. Your catch-all category ("Buffer", "Misc", "Other").
- You can always change it before saving.
- [ ] Approve  - [ ] Change: ____

**F-49. Which account pays.**
- **Card mentioned:** the card you used most recently, or your only card.
- **Cash:** you pick.
- **UPI / debit / bank transfer / not said:** your default account (F-10).
- [ ] Approve  - [ ] Change: ____

**F-50. Income: source and account.**
- **Source:** the one used before for that payer, or your only source.
- **Account:** where that money landed before, otherwise your default account.
- [ ] Approve  - [ ] Change: ____

**F-51. Dates in messages.**
- "today / aaj" and "yesterday" are understood.
- Nothing said means today, and the draft tells you so.
- "kal" is ambiguous (yesterday or tomorrow), so it isn't guessed.
- Future dates are flagged.
- [ ] Approve  - [ ] Change: ____

**F-52. Nothing is saved until you confirm.**
- Every draft shows what was guessed and why.
- Every reading is logged, whether proposed, confirmed or dismissed.
- Confirming twice can't create two transactions.
- [ ] Approve  - [ ] Change: ____

---

## J. Known gaps and open questions (your call)

**Q-1.** There's no button yet for **refunds** or **investment buy/sell**. The rules exist (F-21, F-22). Add them?

**Q-2.** When you log a **card payment** larger than the card's recorded spending, should the app offer "Count ₹X of this bill as spending (unitemised)?" (F-18 in one tap)?

**Q-3.** **Stocks, MF and EPF** aren't marked "✓ Savings" in prod yet, so they're **not** in your net worth (F-41) and moving money into them isn't counted as Saved. Mark them?

**Q-4.** Should **rollover** budgets (F-33) be switched on in the Budget screen?

**Q-5.** **Card limits and statement dates** aren't modelled. Do you want "₹X due on the 15th"?
