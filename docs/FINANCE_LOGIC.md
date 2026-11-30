# Life OS: finance rules v2

**1 December 2026.** This replaces the 30 November rules (commit `d02b85f`). It is Jyoti's v2 text, built into the app on 1 December.
Where the build needed a decision Jyoti hadn't made yet, the rule says **"Decided while you slept"**, with the reason. Change any of those by rule number.

## Read this first

Net worth counts only your savings. Your salary account and your cards are day-to-day money and stay out of it, so spending and paying card bills never move it.

### The three ideas everything rests on

1. **Spending happens once, when you buy.** Paying a card bill is never spending. It settles a debt you already counted.
2. **Moving your own money is never income or spending.** Salary to EF, ICICI to Canara, paying a card: none of it is earned or spent.
3. **Your money sits in two buckets.**
   - **Day-to-day money:** the salary account, Canara, cash and cards.
   - **Savings:** every ✓ Savings account, including EF, MF, stocks and EPF.

   Net worth is the savings bucket. It moves only when money crosses between the buckets, or grows inside savings.

### What changed from v1

| Rule | v1 | v2 |
|---|---|---|
| F-41 Net worth | ✓ Savings accounts − card debt | ✓ Savings accounts only. The salary account and cards are left out; card dues are shown beside it |
| F-42 What moves net worth | Card purchases moved it down; bill payments moved it up | Card purchases and bill payments never move it |
| F-44 Monthly change | Swung with card billing dates | Equals Saved this month + gains kept in savings + any opening balance set that month |
| F-16 / F-17 examples | Mixed signs (they looked as if they didn't add to zero) | Each side is shown with its effect in words |
| F-18 Unitemised bills | Could be used for debt from before tracking | Only for spending inside a tracked month, dated in that month |
| F-34 Saved | Silent on income landing in a savings account, and on gains | Income landing in savings counts as saved. Gains kept in savings don't |
| F-36 Left | Called "free to use" | Called **Left** (income − spent − saved), shown as its own tile |
| F-39 Months covered | Could include the half-done current month | Completed months only |
| F-40 Savings moves | Paid from the default account (Canara) | Paid from the account your salary lands in |
| F-47 Reading messages | "Sent 500 from ICICI" became a transfer; "received refund" became income | A transfer needs two of your accounts; refunds get a reply, never income |
| F-12 Emergency fund | Could be outside ✓ Savings | Always marked ✓ Savings |
| F-11 Day-to-day accounts | Advice only | Enforced: the default account and the salary account can't be ✓ Savings |
| F-31 ₹0 limit | Showed a % that can't exist | Shows "Over by ₹X" |

## A. Money basics

**F-01.** Amounts are stored in whole paise. ₹1 = 100 paise, so adding amounts is always exact. Percentages and ratios (F-26, F-35, F-39) are rounded, and each rule says how.

**F-02. Reading amounts you type.**
- "300" = ₹300.
- "1,250.75" = ₹1,250.75.
- "1.5k" = ₹1,500.
- "1.25 lakh" or "1.25L" = ₹1,25,000.
- "2 cr" = ₹2,00,00,000.

Anything unclear, like "12.345", is refused and you're asked.

**F-03. Showing amounts.** Full figures use Indian grouping: ₹1,24,057. Charts use short forms: ₹53.3K, ₹1.25L, ₹1.5Cr. Short forms are for looking at, never for checking totals.

**F-04.** A transaction belongs to the date you pick, in India time. Spending at 1 a.m. on the 1st counts in the new month.

**F-05.** A month runs from the 1st to the last day. A week runs Monday to Sunday.

## B. Accounts

**F-06. Five kinds of account.**
- Accounts you hold: bank, cash, EF, stocks, MF, EPF.
- Cards and loans: money you owe.
- Spending categories: where money goes.
- Income sources: where money comes from.
- Opening balance: a hidden account that records what you had before tracking (F-09).

**F-07.** Balances are added up from transactions, never typed in. The one exception is the opening balance (F-09).
- Bank or cash balance = money in − money out.
- Card balance = what you owe = purchases − payments − refunds to the card.

**F-08.** A card shown below ₹0 means you've paid more than the app knows you spent. Either record the missing purchases or set the card's opening balance (F-09). A real refund or an overpayment can also cause it.

**F-09. Opening balance** = what an account held, or what a card owed, the day before you started tracking it.
- It is dated that day, so net worth history (F-43) starts from the right place.
- It is not income and not spending.
- Setting it again replaces the old value. Setting ₹0 clears it.
- Transactions after it are kept.
- Use it for any debt or money from before tracking. Don't log old spending as new spending.

**F-10. Default account** (Canara). Used for expenses when you don't say how you paid. Only one account can be the default.

**F-11. "✓ Savings" accounts.** You mark the accounts where you keep savings: EF, savings account, FDs, stocks, MF, EPF. This one switch decides two things: what counts as Saved (F-34) and what counts in Net worth (F-41). Only accounts you hold can be marked.
- **Enforced** (decided while you slept: you'd asked whether it should block). The database refuses ✓ Savings on:
  - your **default account**;
  - the account **your income usually lands in** (the one with the most income entries).
- A ✓ Savings account can't be made the default either.
- The default account shows no Savings switch. If you try either of these, the app shows the reason.

**F-12. Emergency fund.** One account is your EF, with a target.
- Its amount is that account's balance, not extra money.
- The EF account is always ✓ Savings. Choosing an EF marks it, and its switch is locked ("✓ Savings (emergency fund)").
- Choosing another EF moves the designation. The old account keeps its ✓ Savings mark until you untick it.

**F-13. Accounts are archived, not deleted.** Deleting would change past totals. An archived account is hidden from pickers but still counts in totals and net worth while it has a balance.

**F-14.** Accounts holding ₹0 are counted, not listed, on Finance ("+3 with no balance").

## C. Transactions

Every transaction takes money from one place and puts the same amount somewhere else.

| Kind | Example | Spent? | Income? | Net worth (savings) |
|---|---|---|---|---|
| F-15 Expense from bank/cash | ₹500 gym from Canara | Yes | No | No change |
| F-16 Card purchase | ₹2,000 Swiggy on SBI card | Yes, on the day you buy | No | No change (card dues +₹2,000) |
| F-17 Card bill payment | Pay ₹2,000 SBI bill from ICICI | No | No | No change |
| F-19 Income | Salary into ICICI | No | Yes | No change (up if it lands in a savings account) |
| F-20 Transfer | ₹15,000 ICICI → EF | No | No | Up ₹15,000 |
| F-21 Refund | ₹300 back from Amazon to Canara | Lowers Spent | No | No change |
| F-22 Investment buy | ₹10,000 ICICI → MF | No | No | Up ₹10,000 |
| F-22 Investment sell | Sell MF bought at ₹10,000 for ₹12,000 | No | No (realised gain) | Cash to ICICI: down ₹10,000. Kept in savings: up ₹2,000 |

**F-15. Expense.** Money leaves your bank or cash for a spending category. Canara goes down ₹500, and "Gym & boxing" goes up ₹500.

**F-16. Card purchase.** The spending category goes up, and what you owe on the card goes up by the same amount. It counts as Spent on the day you buy, not when you pay the bill.

**F-17. Card bill payment.** ICICI goes down ₹2,000 and what you owe on SBI goes down ₹2,000. It is not spending, because that was counted at F-16. Neither ICICI nor the card is part of net worth, so net worth doesn't move.

The full card cycle, with your November numbers:
1. You spend ₹31,227 on cards. Spent +₹31,227. Card dues +₹31,227. Net worth unchanged.
2. You pay ₹31,227 from ICICI. ICICI −₹31,227. Card dues −₹31,227. Net worth unchanged.
3. Result: the cost shows once, in Spent. Net worth never moves, because no money entered or left savings.

**F-18. Card spending you can't itemise.** Log the total once as a card purchase in "Card bills (unitemised)", dated in the month the spending happened. Then log the payment.
- Use it only for spending inside a month you're tracking.
- Debt from before you started tracking goes in as the card's opening balance (F-09), not as spending.

**F-19. Income.** Money you earned arrives in an account. Moving your own money is never income.

**F-20. Transfer.** Money moves between two of your own accounts. The two must be different.

**F-21. Refund.** Money comes back and lowers that category's spending. If it comes back to a card, it lowers what you owe. It is not income. (Built in the engine; there's no button or message for it yet.)

**F-22. Investments.** Investments count at what you paid for them. The app doesn't track market prices.
- Buying moves cash into the investment. It is not spending.
- Selling: cash comes in, the holding falls by what it cost, and the difference is a realised gain or loss.
- Realised gains are kept out of Income **and out of Saved** (F-34), so they never inflate your savings rate. Net worth follows where the cash lands (F-42).
- (Built in the engine; no button yet.)

**F-23. Editing and deleting.** Editing replaces the transaction whole. Deleting removes it from every total right away. It stays in an audit log and can be restored.

## D. Monthly figures (Home and Finance)

**F-24. Income this month** = all Income transactions dated this month. Transfers, opening balances, refunds and realised gains are left out.

**F-25. Spent this month** = expenses + card purchases − refunds, dated this month. Card bill payments, transfers and savings moves are left out.

**F-26. Spending by category (donut).**
- This month's spending per category, largest first: the top 5 (6 on Finance), then "Other".
- Categories at ₹0 or below (after refunds) are left out.
- Percentages are of the categories shown, so the donut's total can be slightly above Spent when a refund made a category negative.
- Percentages always add up to exactly 100%.

**F-27. Monthly spend chart** = Spent (F-25) for the last 6 months, this month included. Months with nothing recorded show ₹0.

**F-28. Recent** = the newest transactions: 4 on Home, 5 on Finance.

**F-28a. Past months (new, 1 Dec).** Finance has ‹ › arrows above the tiles.
- Every figure, the donut, the budget and the net worth follow the chosen month, and the labels say so ("Spent in Nov", "Net worth, end of Nov").
- › stops at the current month, and "Back to this month" returns to it.
- Accounts ("Accounts today") and Recent always show now.

## E. Budget

**F-29.** A budget is one plan per month, with a limit for each category you choose. A blank category isn't budgeted. A ₹0 limit means "spend nothing here".

**F-30.** A category's spending = its spending this month, under the F-25 rules.

**F-31. Category status.**

| Status | When |
|---|---|
| Unspent | Nothing spent yet |
| On track | Under 85% of the limit |
| Nearly spent | 85% to 100% |
| Over | Above 100%, or any spending against a ₹0 limit |

Bars stop at full. Rows show "₹spent / ₹limit", and an over category carries an **"Over by ₹X"** badge. With a ₹0 limit there's no percentage, only "Over by ₹X". A ₹0 overall plan shows "Over by ₹X" instead of a percentage.

**F-32. Budget totals.**
- Planned = all category limits added up.
- Spent = spending in budgeted categories only.
- Ring = Spent ÷ Planned.
- Home sentence: "₹X left of your ₹Y plan" or "₹X over this month's plan", from the same overall figure as the ring.
- The Budget screen also names any categories that are over ("Over in Groceries, Eating out").
- If there's spending in unbudgeted categories, it shows **"+ ₹X outside your plan"** on the Budget screen and **"+ ₹X outside it"** in the Home sentence, so the plan never looks better than reality.

**F-33. Rollover** (built, not switched on). A rollover category carries its unspent amount into next month. Overspending doesn't reduce next month.

## F. Savings

**F-34. Saved this month** = money that went into ✓ Savings accounts this month − money that came out of them.
- It counts transfers in (salary → EF), income landing directly in a savings account, and investment buys from a non-savings account.
- Spending from a savings account, or moving money back to salary, reduces it.
- Moving between two savings accounts (EF → FD) changes nothing.
- Opening balances don't count, because that money was already there.
- **Realised gains kept in savings don't count** (decided while you slept: you'd asked to choose between (a) and (b); this is (b)). Selling an MF that cost ₹10,000 for ₹12,000 into EF adds ₹0 to Saved; the ₹2,000 shows as a realised gain. Selling it into ICICI takes ₹10,000 off Saved, which is what it cost.
- Example: ₹15,000 ICICI → EF = Saved ₹15,000.

**F-35. Savings rate** = Saved ÷ Income, rounded to the nearest whole %. Hidden when there's no income yet.

**F-36. Left = Income − Spent − Saved.** It has its own tile on Home and Finance, footnoted "Income − spent − saved".
- Example: ₹1,24,057 − ₹64,427 − ₹15,000 = ₹44,630.
- It is this month's money not yet spent or saved. It is not your bank balance: paying last month's card bill uses cash but doesn't change this figure.

**F-37. Savings goal for the month.** You set a target on the Budget screen. Progress = Saved (F-34) against it: "₹X to go", then "✓ Goal reached".

**F-38. Emergency fund progress** = EF balance against its target: "₹X to go" or "✓ Target reached".

**F-39. "Covers N months of spending"** = EF balance ÷ average monthly Spent.
- The average uses the last 6 completed months that had spending. The current month is left out until it ends.
- With no completed month yet, it's hidden.
- Rounded down to one decimal, so it never overstates your safety net.

**F-40. Savings messages** ("50k to savings", "saved 20000", "add 15k to emergency fund", "EF mein 10k") become a transfer into your savings account, never an expense.
- Money comes from the account you name. Otherwise it comes from the account your income usually lands in (ICICI Salary), and failing that, your default account. The draft says which: "Where your income usually lands."
- With several savings accounts and none named, you pick.
- Small spelling slips ("emergenxy fund") still work.
- "From EF" or "out of EF" means money leaving savings, and is read that way.

## G. Net worth

**F-41. Net worth = the balances of all your ✓ Savings accounts.**
- Included: every account marked ✓ Savings (F-11): EF, savings account, FDs, stocks, MF, EPF.
- Left out: ICICI Salary, Canara, cash and card dues. They are day-to-day money.
- Card dues show right beside it as "Cards to pay: ₹X", so debt is never hidden.
- Investments count at what you paid (F-22) until the app tracks market prices.
- Example: EF ₹1,05,000 + Stocks ₹43,000 (once marked) = ₹1,48,000.

**F-42. What moves net worth.**

| Up | Down | No change |
|---|---|---|
| Moving money into savings (salary → EF, buying MF from salary) | Moving money out of savings to salary or cash | Salary arriving in ICICI |
| Income landing directly in a savings account | Spending, or paying a card bill, straight from a savings account | Spending from ICICI or Canara, by UPI or card |
| A gain on an investment sold, with the cash kept in savings | Selling an investment into ICICI (by what it cost) | Paying card bills from ICICI |
| An opening balance on a savings account | | Moving between two savings accounts |

One sentence to remember: net worth moves only when money crosses between day-to-day money and savings, or grows inside savings.

**F-43. Net worth over time** = net worth at the end of each month, from the first month a savings account had any entry. Months with no activity carry the last value forward. The current month shows its value so far.

**F-44. "▲/▼ ₹X since last month"** = this month's figure − last month-end's. It is shown once there are two months of history. It equals **Saved this month (F-34) + gains kept in savings + any opening balance set this month on a savings account**, so the numbers always reconcile.

## H. Weekly recap (Home, Monday to Wednesday)

**F-45. Last week's spending** = Spent (F-25 rules) from last Monday to Sunday, compared with the week before (▲/▼ ₹X). Dismiss hides it for that week only.

## I. The assistant (reading messages)

**F-46. Routing.** Money messages go to Finance. Workout messages ("bench 60kg") are politely refused, never read as money. "500 for gym" is money.

**F-47. Which kind of transaction.** The first match wins:
1. **Card bill payment:** a card is named with "bill", "clear", "paid off" or "card payment". "Paid 500 on SBI card for Swiggy" is a purchase, not a bill payment.
2. **Refund:** "refund", "cashback", "money back". It is never treated as income. The assistant replies that it's money back, not income, and suggests lowering the original expense. Refunds can't be recorded by message yet (see Q-1).
3. **Savings move:** see F-40, including the direction (into or out of savings).
4. **Transfer:** two of your own accounts are named, e.g. "moved 5k ICICI to Canara". If the second is named too vaguely to pick ("to sbi"), it's still a transfer and you pick. "Sent 500 to Rahul" is an expense, because Rahul isn't your account. "Sent 500 to Rahul from ICICI" is an expense paid from ICICI.
5. **Income:** "salary", "credited", "bonus", "mila", or "received" from a person or employer. Words that are part of an account's name ("ICICI **Salary** account") are not income cues.
6. **Otherwise:** an expense.

**F-48. Category for an expense.** The first that applies:
1. What you chose most often before for the same shop or description. The most recent wins a tie.
2. A cue word: "swiggy" → Eating out, "petrol" → Bike & petrol, "whey" → Whey & creatine.
3. Your catch-all category ("Buffer", "Misc", "Other").

You can always change it before saving.

**F-49. Which account pays.**
- A named card or account: that one.
- "Card" with no name: the card you used most recently, or your only card.
- Cash: you pick.
- UPI, debit, bank transfer, or nothing said: your default account (F-10).

**F-50. Income: source and account.** Source = the one used before for that payer, or your only source. Account = where that payer's money landed before, otherwise your default account.

**F-51. Dates in messages.** "Today", "aaj" and "yesterday" are understood. If no date is given, it means today, and the draft says so. "Kal" can mean yesterday or tomorrow, so you're asked. Future dates are flagged.

**F-52. Nothing is saved until you confirm.** Every draft shows what was guessed and why. Every reading is logged as proposed, confirmed or dismissed. Confirming twice can't create two transactions.

## J. Open questions (your call)

- [ ] **Q-1.** Add buttons for refunds and investment buy/sell? The rules exist (F-21, F-22).
- [ ] **Q-2.** When a card payment is larger than the card's recorded spending, offer "Count ₹X as unitemised spending this month, or set it as the opening balance?"
- [ ] **Q-3.** Mark Stocks, MF and EPF as ✓ Savings in prod? Marking them adds them to net worth (F-41) and counts money moved into them as Saved.
- [ ] **Q-4.** Switch on rollover budgets (F-33)?
- [ ] **Q-5.** Model card limits and statement dates ("₹X due on the 15th")?
- [ ] **Q-6.** Track market value for stocks and MF, so net worth reflects today's prices instead of cost?
- [x] **Q-7.** *Answered 1 Dec.* The two card bills were dated 30 Nov. At your request, all prod finance entries dated 30 Nov (income, expense, the EF transfer, both card purchases and both payments) were moved to **1 Dec**, along with the budget and its ₹45,000 savings goal. The two opening balances stay on 30 Nov, because F-09 dates them the day before tracking started. A backup was taken first.
