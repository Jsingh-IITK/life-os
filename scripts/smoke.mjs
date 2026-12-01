/**
 * Browser smoke test for the running dev server.
 *
 * Exists because curl only sees the server-rendered HTML, and the two bugs
 * that reached the user — a collapsed layout and a redirect loop — were both
 * client-side and invisible to it.
 */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

/**
 * Direct API access as the QA user, for the chart checks: they need a little
 * history to draw, seeded through the same RPCs the app uses and removed
 * again in the same run.
 */
const appEnv = Object.fromEntries(
  readFileSync('apps/mobile/.env', 'utf8')
    .split('\n')
    .filter((l) => l.includes('='))
    .map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]),
);
const API_URL = appEnv.EXPO_PUBLIC_SUPABASE_URL;
const API_KEY = appEnv.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? appEnv.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
let apiToken = null;
async function api(method, path, body) {
  if (!apiToken) {
    const r = await fetch(`${API_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: process.env.SMOKE_EMAIL ?? 'qa-smoke@life-os.dev', password: process.env.SMOKE_PASSWORD ?? 'QaSmoke!2026Passw0rd' }),
    });
    apiToken = (await r.json()).access_token;
  }
  const r = await fetch(`${API_URL}${path}`, {
    method,
    headers: { apikey: API_KEY, Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}
const isoDaysAgo = (n) => {
  const d = new Date(Date.now() - n * 864e5);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const BASE = process.env.SMOKE_BASE_URL ?? 'http://localhost:8081';
const EMAIL = process.env.SMOKE_EMAIL ?? 'qa-smoke@life-os.dev';
const PASSWORD = process.env.SMOKE_PASSWORD ?? 'QaSmoke!2026Passw0rd';

const results = [];
const record = (name, pass, detail = '') => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();

const consoleErrors = [];
const pageErrors = [];
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});
page.on('pageerror', (e) => pageErrors.push(e.message));

try {
  // --- signed out ----------------------------------------------------------
  await page.goto(BASE, { waitUntil: 'networkidle' });
  // React needs to attach handlers before a click registers; 'load' alone
  // fires too early and the click silently does nothing.
  await page.waitForTimeout(4000); // let the session read settle

  record(
    'signed-out visitor lands on sign-in',
    page.url().includes('/sign-in'),
    page.url(),
  );

  const welcome = page.getByText('Welcome back');
  record('sign-in screen is visible', await welcome.isVisible().catch(() => false));

  // The collapsed-layout bug: the app filled a small box, leaving body showing.
  const fill = await page.evaluate(() => {
    const root = document.getElementById('root') ?? document.body.firstElementChild;
    if (!root) return null;
    const r = root.getBoundingClientRect();
    return { w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
  });
  record(
    'app fills the viewport',
    fill !== null && fill.h >= fill.vh * 0.9 && fill.w >= fill.vw * 0.9,
    fill ? `root ${Math.round(fill.w)}x${Math.round(fill.h)} vs viewport ${fill.vw}x${fill.vh}` : 'no root',
  );

  // The stuck-splash bug.
  record(
    'loading splash has gone away',
    !(await page.getByText('Life OS', { exact: true }).isVisible().catch(() => false)),
  );

  // Protected content must not be reachable while signed out.
  await page.goto(`${BASE}/fitness`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  record(
    'protected route redirects when signed out',
    page.url().includes('/sign-in'),
    page.url(),
  );

  // --- sign in -------------------------------------------------------------
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForTimeout(4000);
  await page.getByLabel('Email', { exact: true }).fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  // Role selector rather than text: the text also matches the heading, and
  // the button is the thing under test.
  await page.getByRole('button', { name: 'Sign in' }).click();
  // Wait for the condition, not a fixed delay — auth round-trip time varies.
  await page.waitForURL((u) => !u.pathname.includes('sign-in'), { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);

  record('sign-in leaves the auth screens', !page.url().includes('/sign-in'), page.url());
  // Either is correct depending on whether the account has been set up: an
  // account with no chart of accounts must show the first-run prompt, not a
  // wall of zeroes pretending to be a dashboard.
  const dashboard = await page.getByText('Spent so far').isVisible().catch(() => false);
  const firstRun = await page
    .getByText('Set up your accounts to begin')
    .isVisible()
    .catch(() => false);
  record(
    'home shows the dashboard, or the first-run prompt when empty',
    dashboard || firstRun,
    dashboard ? 'dashboard' : firstRun ? 'first run' : 'neither',
  );
  // The placeholder module is gone. A fresh account has no data, so Home must
  // say so rather than showing figures from anywhere — if any of the old
  // sample numbers reappear, something is fabricating them again.
  record(
    'home shows no fabricated figures for an empty account',
    !(await page.getByText('₹48,250').isVisible().catch(() => false)) &&
      !(await page.getByText('₹4,82,600').isVisible().catch(() => false)),
  );
  record(
    'future modules are marked coming soon, not live',
    await page.getByText('Coming soon', { exact: true }).isVisible().catch(() => false),
  );

  // --- tabs ----------------------------------------------------------------
  // Assert each screen's own heading, not the nav label: the label stays
  // visible whether or not navigation actually happened, so the previous
  // version of this check would pass against a broken router.
  const TABS = [
    { tab: 'Finance', path: '/finance', heading: 'Make your money make sense.' },
    { tab: 'Fitness', path: '/fitness', heading: 'Train with intention.' },
    { tab: 'Assistant', path: '/assistant', heading: 'Assistant' },
    { tab: 'Settings', path: '/settings', heading: 'Settings' },
  ];
  for (const { tab, path, heading } of TABS) {
    await page.getByRole('link', { name: tab }).first().click();
    await page.waitForURL(`**${path}`, { timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(700);
    record(
      `${tab} opens its own screen`,
      page.url().includes(path) && (await page.getByText(heading).first().isVisible().catch(() => false)),
      page.url(),
    );
  }

  record(
    'settings shows the signed-in email',
    await page.getByText(EMAIL, { exact: false }).isVisible().catch(() => false),
  );

  // --- session persistence -------------------------------------------------
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  record(
    'session survives a reload',
    !page.url().includes('/sign-in'),
    page.url(),
  );

  // --- deep links -----------------------------------------------------------
  // Reloading on a protected route must keep you there. While the stored
  // session is being read the app briefly looks signed-out, and excluding the
  // protected branch at that moment removes the route entirely — the router
  // then falls back to the anchor and the destination is silently lost.
  await page.goto(`${BASE}/finance`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(4000);
  record('reloading on a protected route stays there', page.url().includes('/finance'), page.url());

  // --- assistant: message → filled-in draft → saved → in history ----------
  // Exercises the flow end to end against the real backend: Edge Function
  // routing, the rule-based engine, validation, auto-filled category and
  // default account, confirm_ai_draft, and the history list. The run deletes
  // what it saves, so the QA account does not accumulate entries.
  const textOf = (locator) => locator.innerText().catch(() => '');
  /** Labels of the selected option(s) in a Select, found by its group label. */
  const selectedIn = (groupLabel) =>
    page.evaluate((label) => {
      const group = document.querySelector(`[role="radiogroup"][aria-label="${label}"]`);
      if (!group) return null;
      return [...group.querySelectorAll('[role="radio"]')]
        .filter((el) => el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-checked') === 'true')
        .map((el) => el.textContent.trim());
    }, groupLabel);

  // A fresh QA account first needs a chart of accounts (one tap, no amounts).
  await page.goto(`${BASE}/finance`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const setup = page.getByRole('button', { name: 'Create my accounts' });
  if (await setup.isVisible().catch(() => false)) {
    await setup.click();
    await setup.waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  record(
    'QA account has a chart of accounts',
    !(await setup.isVisible().catch(() => false)),
  );

  // A default account is the user's choice; make one if there is none.
  await page.goto(`${BASE}/accounts`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  const hasDefault = () => page.getByText('✓ Default').first().isVisible().catch(() => false);
  if (!(await hasDefault())) {
    await page.getByRole('button', { name: /^Make .* the default account$/ }).first().click();
    await page.waitForTimeout(2000);
  }
  record('an account can be made the default', await hasDefault());
  await page.goto(`${BASE}/assistant`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  const message = page.getByLabel('Message', { exact: true });
  const ask = async (text, expected) => {
    await message.fill(text);
    await page.getByRole('button', { name: 'Read it' }).click();
    await page.getByText(expected).first().waitFor({ timeout: 20000 }).catch(() => {});
  };

  await ask('bench 60kg x 8', /not built yet/);
  record(
    'assistant refuses a workout instead of reading it as money',
    await page.getByText(/not built yet/).isVisible().catch(() => false),
  );

  await ask('500 for gym', 'Check this expense');
  const draftVisible = await page.getByText('Check this expense').isVisible().catch(() => false);
  record('assistant turns "500 for gym" into a draft', draftVisible);
  record(
    'the draft amount is exactly ₹500',
    await page.getByText('₹500', { exact: true }).isVisible().catch(() => false),
  );
  const category = await selectedIn('Category');
  record(
    'the category is picked automatically',
    JSON.stringify(category) === JSON.stringify(['Gym & boxing']),
    JSON.stringify(category),
  );
  const account = (await selectedIn('Paid from')) ?? (await selectedIn('Charged to'));
  // Only the default account carries the "(default)" suffix.
  record(
    'the default account is pre-selected',
    account?.length === 1 && account[0].endsWith('(default)'),
    JSON.stringify(account),
  );

  await page.getByRole('button', { name: 'Save expense' }).click();
  await page.getByText(/^Saved ₹500/).waitFor({ timeout: 15000 }).catch(() => {});
  record('saving needs no further input', await page.getByText(/^Saved ₹500/).isVisible().catch(() => false));

  await page.goto(`${BASE}/transactions`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  const savedRow = page.getByRole('button', { name: /^Gym & boxing/ }).first();
  const rowText = await textOf(savedRow);
  record(
    'the saved expense appears in history as money out',
    rowText.includes('−₹500'),
    rowText.replace(/\s+/g, ' ').slice(0, 80),
  );

  // Clean up through the UI: delete is soft and reversible by design.
  if (rowText.includes('−₹500')) {
    await savedRow.click();
    await page.waitForTimeout(2000);
    await page.getByRole('button', { name: 'Delete transaction' }).click();
    await page.getByRole('button', { name: 'Yes, delete' }).click();
    await page.waitForTimeout(2500);
  }
  record(
    'the test expense is cleaned up',
    !(await page.getByRole('button', { name: /^Gym & boxing/ }).first().isVisible().catch(() => false)),
  );
  // Income and card payments: the right kind of draft, filled in from the
  // QA account's own names. Discarded rather than saved; saving goes through
  // the same confirm path the expense check above already covers.
  await page.goto(`${BASE}/assistant`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);

  await ask('salary 50000 credited', 'Check this income');
  const source = await selectedIn('Income source');
  const landed = await selectedIn('Received in');
  record(
    'income is read as income, with source and account filled in',
    JSON.stringify(source) === JSON.stringify(['Salary']) && landed?.[0]?.endsWith('(default)') === true,
    `${JSON.stringify(source)} → ${JSON.stringify(landed)}`,
  );
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.waitForTimeout(1500);

  await ask('credit card bill 2000', 'Check this card payment');
  const card = await selectedIn('Card');
  const payer = await selectedIn('Paid from');
  record(
    'a card bill is a card payment, not spending, with both accounts filled in',
    card?.length === 1 && payer?.[0]?.endsWith('(default)') === true &&
      (await page.getByText(/not spending again/).isVisible().catch(() => false)),
    `${JSON.stringify(payer)} → ${JSON.stringify(card)}`,
  );
  await page.getByRole('button', { name: 'Discard' }).click();
  await page.waitForTimeout(1500);

  // History is a stack screen without the sidebar; later checks need a tab.
  await page.goto(`${BASE}/finance`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  // --- fitness: the week as planned and as it happened ---------------------
  // Works on any weekday: rest days, gym days and striking days each check
  // what is checkable that day. Nothing is left behind: a logged set is
  // removed again and a skip is undone, so the QA account's history stays
  // empty and "missed" stays honest.
  await page.goto(`${BASE}/fitness`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  const setUpWeek = page.getByRole('button', { name: 'Set up your week' });
  if (await setUpWeek.isVisible().catch(() => false)) {
    await setUpWeek.click();
    await page.getByText('Your week', { exact: true }).waitFor({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
  }
  record(
    'fitness shows the week once the plan is set up',
    await page.getByText('Your week', { exact: true }).isVisible().catch(() => false),
  );

  // Even on a rest day the page must say what comes next and offer a way to train.
  const upNextRows = await page.getByText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} [A-Z][a-z]{2}$/).count();
  record('fitness shows the next training days', upNextRows >= 1, `${upNextRows} rows`);

  // The page's one call to action opens a chooser: every workout, plus conditioning.
  await page.getByRole('button', { name: '＋ Log workout' }).click();
  await page.getByText('What are you logging?').waitFor({ timeout: 5000 }).catch(() => {});
  record(
    'Log workout offers every workout and a conditioning session, any day',
    (await page.getByRole('button', { name: /^Log (Push|Pull|Upper)/ }).count()) >= 3 &&
      (await page.getByRole('button', { name: 'Log boxing, BJJ or a run' }).isVisible().catch(() => false)),
  );
  await page.getByRole('button', { name: 'Log boxing, BJJ or a run' }).click();
  record(
    'choosing conditioning shows its form',
    await page.getByRole('button', { name: 'Log session' }).isVisible().catch(() => false),
  );
  await page.getByRole('button', { name: 'Close' }).click();
  await page.waitForTimeout(500);
  record(
    'the plan shows what each workout contains',
    await page.getByText(/^Incline Dumbbell Press · \d+ × /).first().isVisible().catch(() => false),
  );

  const statuses = await page.evaluate(() =>
    [...document.querySelectorAll('div')]
      .map((el) => el.textContent?.trim() ?? '')
      .filter((t) => /^(✓ Done|◐ Partial|● In progress|– Skipped|✕ Missed|○ Upcoming|● Today|Rest day|○ Optional|Before your plan)$/.test(t)),
  );
  record('every day of the week shows a status in words', statuses.length >= 7, `${statuses.length} badges`);

  await page.getByRole('button', { name: 'Open diary →' }).click();
  await page.waitForURL('**/workouts', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(2500);
  record(
    'the workout diary opens from Fitness',
    // Stack screens keep earlier pages mounted, so match any visible copy of the title.
    page.url().includes('/workouts') &&
      (await page.getByText('Workout diary', { exact: true }).filter({ visible: true }).count()) > 0,
    page.url(),
  );
  await page.goto(`${BASE}/fitness`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);

  const markSkipped = page.getByRole('button', { name: /^Skip training on \d{4}-\d{2}-\d{2}$/ });
  const pastMissed = await markSkipped.count();
  if (pastMissed > 0) {
    // Only past missed days carry this button in the week list; today's is separate.
    const target = page.getByRole('button', { name: /^Skip training on / }).last();
    const label = (await target.getAttribute('aria-label')) ?? '';
    const date = label.replace('Skip training on ', '');
    await target.click();
    const undo = page.getByRole('button', { name: `Undo skip on ${date}` });
    await undo.waitFor({ timeout: 10000 }).catch(() => {});
    record('a missed day can be marked skipped', await undo.isVisible().catch(() => false), date);
    await undo.click().catch(() => {});
    await page.getByRole('button', { name: `Skip training on ${date}` }).waitFor({ timeout: 10000 }).catch(() => {});
    record(
      'undoing the skip shows the day as missed again',
      await page.getByRole('button', { name: `Skip training on ${date}` }).isVisible().catch(() => false),
    );
  } else {
    console.log('INFO  no past missed day this week (early in the week, plan just started, or all logged); skip checks not run');
  }

  const startWorkout = page.getByRole('button', { name: /^(Start .+|Continue workout) →$/ });
  if (await startWorkout.isVisible().catch(() => false)) {
    await startWorkout.click();
    await page.waitForURL('**/workout/**', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(3000);
    record('starting today\'s workout opens it', page.url().includes('/workout/'), page.url());

    const firstKg = page.getByLabel('kg', { exact: true }).filter({ visible: true }).first();
    await firstKg.fill('20');
    await page.getByLabel('Reps', { exact: true }).filter({ visible: true }).first().fill('8');
    // Wait for the save itself, not a fixed delay: a cold dev database can take a while.
    const saved = page
      .waitForResponse((r) => r.url().includes('/rest/v1/workout_sets') && r.request().method() === 'POST', { timeout: 30000 })
      .catch(() => null);
    await page.getByRole('button', { name: /^Log set for / }).filter({ visible: true }).first().click();
    await saved;
    const removeSet = page.getByRole('button', { name: /^Remove set / }).first();
    await removeSet.waitFor({ timeout: 10000 }).catch(() => {});
    await page.getByText('20kg × 8').filter({ visible: true }).first().waitFor({ timeout: 10000 }).catch(() => {});
    record('a set can be logged', await page.getByText('20kg × 8').filter({ visible: true }).first().isVisible().catch(() => false));
    record(
      'the first time an exercise is logged it is a baseline, not a PR',
      (await page.getByText(/baseline/).first().isVisible().catch(() => false)) &&
        !(await page.getByText(/^★/).first().isVisible().catch(() => false)),
    );
    await removeSet.click().catch(() => {});
    await page.waitForTimeout(2000);
    record('a logged set can be removed', !(await page.getByText('20kg × 8').first().isVisible().catch(() => false)));

    await page.getByRole('button', { name: '＋ Add exercise' }).click();
    await page.waitForTimeout(1500);
    const pick = page.getByRole('button', { name: /^Choose / }).first();
    const extra = ((await pick.getAttribute('aria-label').catch(() => null)) ?? '').replace('Choose ', '');
    if (extra) {
      await pick.click();
      await page.getByRole('button', { name: 'Add to workout' }).click();
      const removeExtra = page.getByRole('button', { name: `Remove ${extra} from this workout` });
      await removeExtra.waitFor({ timeout: 10000 }).catch(() => {});
      record('an exercise outside the plan can be added to a workout', await removeExtra.isVisible().catch(() => false), extra);
      await removeExtra.click().catch(() => {});
      await page.waitForTimeout(2000);
    }
  } else {
    console.log('INFO  today is not a gym day; workout logging checks not run');
  }

  await page.goto(`${BASE}/fitness`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'Edit plan →' }).click();
  await page.waitForURL('**/plan', { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(3000);
  record(
    'the plan editor shows all seven days',
    (await page.getByRole('button', { name: /^Save (Mon|Tue|Wed|Thu|Fri|Sat|Sun)$/ }).count()) === 7,
  );
  const setsField = page.getByLabel('Incline Dumbbell Press sets', { exact: true });
  const original = await setsField.inputValue().catch(() => null);
  if (original) {
    const changed = original === '4' ? '5' : '4';
    await setsField.fill(changed);
    await page.getByRole('button', { name: 'Save Incline Dumbbell Press' }).click();
    await page.waitForTimeout(2500);
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(3500);
    const after = await page.getByLabel('Incline Dumbbell Press sets', { exact: true }).inputValue().catch(() => null);
    record('a workout in the plan can be edited, and the edit persists', after === changed, `${original} → ${after}`);
    // Put it back so the QA plan is unchanged.
    await page.getByLabel('Incline Dumbbell Press sets', { exact: true }).fill(original);
    await page.getByRole('button', { name: 'Save Incline Dumbbell Press' }).click();
    await page.waitForTimeout(2500);
  }

  await page.goto(`${BASE}/finance`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  // --- charts: progression and trends draw from real history --------------
  const seeded = { sessions: [], transactions: [] };
  try {
    const me = await api('GET', '/auth/v1/user');
    const [push] = await api('GET', '/rest/v1/workout_templates?select=id&name=eq.Push');
    for (const [days, kg] of [[14, 20], [7, 22.5]]) {
      const session = await api('POST', '/rest/v1/rpc/start_workout_session', { p_template_id: push.id, p_performed_on: isoDaysAgo(days) });
      seeded.sessions.push(session);
      const [ex] = await api('GET', `/rest/v1/workout_session_exercises?select=id&session_id=eq.${session}&name_snapshot=eq.Incline%20Dumbbell%20Press`);
      await api('POST', '/rest/v1/workout_sets', { user_id: me.id, session_exercise_id: ex.id, set_index: 1, weight_grams: kg * 1000, reps: 8 });
      await api('POST', '/rest/v1/rpc/complete_workout_session', { p_session_id: session });
    }
    const accounts = await api('GET', '/rest/v1/ledger_accounts?select=id,name');
    const idOf = (n) => accounts.find((a) => a.name === n).id;
    for (const [days, rupees] of [[0, 450], [35, 600]]) {
      const txn = await api('POST', '/rest/v1/rpc/post_transaction', {
        payload: {
          txn_date: isoDaysAgo(days),
          type: 'expense',
          merchant: 'Smoke test',
          postings: [
            { ledger_account_id: idOf('Groceries'), amount: rupees * 100 },
            { ledger_account_id: idOf('Savings account'), amount: -rupees * 100 },
          ],
        },
      });
      seeded.transactions.push(txn);
    }

    const [incline] = await api('GET', '/rest/v1/exercises?select=id&name=eq.Incline%20Dumbbell%20Press');
    await page.goto(`${BASE}/exercise/${incline.id}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(4000);
    record(
      'exercise progress draws the weight over time as a chart',
      (await page.getByLabel(/^Top set weight over 2 sessions, from 20kg to 22\.5kg\.$/).count()) === 1 &&
        (await page.locator('svg path').count()) > 0,
    );
    await page.getByRole('button', { name: 'Show 2' }).click();
    await page.waitForTimeout(800);
    record(
      'the chart data is also available as rows',
      await page.getByText(/^22\.5kg × 8$/).first().isVisible().catch(() => false),
    );

    await page.goto(`${BASE}/fitness`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(4000);
    record('fitness shows the weekly volume chart', (await page.getByLabel(/^Training volume per week/).count()) === 1);

    await page.goto(`${BASE}/finance`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(4000);
    record('finance shows spending by category as a donut', (await page.getByLabel(/^Spending this month by category/).count()) === 1);
    record('finance shows monthly spend as a chart', (await page.getByLabel(/^Spending per month/).count()) === 1);

    record('finance shows what is left: income − spent − saved', (await page.getByText('Left this month', { exact: true }).count()) === 1 &&
      (await page.getByText('Income − spent − saved', { exact: true }).count()) >= 1);
    record('net worth says it counts savings only (F-41)', (await page.getByText(/^Savings (only|accounts only)/).filter({ visible: true }).count()) >= 1);
    // ‹ › step through past months; › stops at the current month.
    const next = page.getByLabel(/^Next month/);
    record('finance cannot step past the current month', (await next.getAttribute('aria-disabled')) === 'true' || (await next.isDisabled()));
    await page.getByLabel(/^Previous month/).click();
    await page.waitForTimeout(1500);
    record(
      'finance steps back to last month and relabels its figures',
      (await page.getByText(/^Spent in [A-Z][a-z]{2}$/).count()) === 1 &&
        (await page.getByRole('button', { name: 'Back to this month' }).count()) === 1,
    );
    await page.getByRole('button', { name: 'Back to this month' }).click();
    await page.waitForTimeout(800);
    record('finance returns to this month', (await page.getByText('Spent this month', { exact: true }).count()) === 1);

    await page.goto(BASE, { waitUntil: 'networkidle' });
    await page.waitForTimeout(4000);
    record('home shows money and training as pictures',
      (await page.getByLabel(/^Spending per month/).count()) === 1);
  } catch (err) {
    record('chart checks completed', false, String(err).slice(0, 200));
  } finally {
    for (const id of seeded.sessions) await api('DELETE', `/rest/v1/workout_sessions?id=eq.${id}`).catch(() => {});
    for (const id of seeded.transactions) await api('DELETE', `/rest/v1/transactions?id=eq.${id}`).catch(() => {});
  }
  await page.goto(`${BASE}/finance`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);

  // --- design system -------------------------------------------------------
  // Backgrounds live on nested surfaces, not the shell root, so assert the
  // expected token colour appears somewhere in the rendered tree.
  const hasBg = (rgb) =>
    page.evaluate(
      (want) =>
        [...document.querySelectorAll('*')].some(
          (el) => getComputedStyle(el).backgroundColor === want,
        ),
      rgb,
    );
  const LIGHT_CANVAS = 'rgb(247, 244, 237)'; // #F7F4ED
  const DARK_CANVAS = 'rgb(25, 27, 25)'; // #191B19

  await page.getByText('Settings', { exact: true }).first().click();
  await page.waitForTimeout(900);

  await page.getByLabel('Light theme', { exact: false }).click();
  await page.waitForTimeout(700);
  const lightOk = await hasBg(LIGHT_CANVAS);
  const darkLeaked = await hasBg(DARK_CANVAS);
  record('light theme paints the warm ivory canvas', lightOk && !darkLeaked);

  await page.getByLabel('Dark theme', { exact: false }).click();
  await page.waitForTimeout(700);
  const darkOk = await hasBg(DARK_CANVAS);
  const lightLeaked = await hasBg(LIGHT_CANVAS);
  record('dark theme paints the charcoal canvas', darkOk && !lightLeaked);

  // Switching must not reload: a navigation would reset this marker.
  await page.evaluate(() => { window.__noReload = true; });
  await page.getByLabel('Light theme', { exact: false }).click();
  await page.waitForTimeout(500);
  record(
    'theme switch does not reload the page',
    await page.evaluate(() => window.__noReload === true),
  );

  await page.getByLabel('Dark theme', { exact: false }).click();
  await page.waitForTimeout(400);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  record('theme preference survives a reload', await hasBg(DARK_CANVAS));

  // Volt style (docs/design/VOLT_THEME.md): Style and Mode switch together,
  // with no reload, and the choice survives one. Checked on Home's canvas.
  const VOLT_DARK = 'rgb(11, 13, 10)'; // #0B0D0A
  const VOLT_LIGHT = 'rgb(242, 244, 236)'; // #F2F4EC
  // Visible elements only: screens visited earlier stay mounted but paused in
  // the background and keep their old colours until they are shown again.
  const visibleBg = (rgb) =>
    page.evaluate(
      (want) =>
        [...document.querySelectorAll('*')].some((el) => {
          if (getComputedStyle(el).backgroundColor !== want) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && el.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false && !el.closest('[inert], [aria-hidden="true"]');
        }),
      rgb,
    );
  const onHome = async () => {
    await page.getByRole('link', { name: 'Home' }).first().click().catch(() => {});
    await page.waitForTimeout(1200);
  };
  const onSettings = async () => {
    await page.getByRole('link', { name: 'Settings' }).first().click().catch(() => {});
    await page.waitForTimeout(900);
  };
  await onSettings();
  await page.evaluate(() => { window.__noReload = true; });
  await page.getByLabel('Volt style', { exact: false }).click();
  await page.waitForTimeout(600);
  await onHome();
  record('Volt dark paints its near-black canvas on Home', (await visibleBg(VOLT_DARK)) && !(await visibleBg(DARK_CANVAS)));

  await onSettings();
  await page.getByLabel('Light theme', { exact: false }).click();
  await page.waitForTimeout(600);
  await onHome();
  record('Volt light paints its canvas on Home', (await visibleBg(VOLT_LIGHT)) && !(await visibleBg(LIGHT_CANVAS)));
  record('switching style does not reload the page', await page.evaluate(() => window.__noReload === true));

  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  record('Volt survives a reload', await hasBg(VOLT_LIGHT));

  // Signal (docs/design/SIGNAL_THEME.md): a third style, light then dark.
  const SIGNAL_LIGHT = 'rgb(239, 239, 234)'; // #EFEFEA
  const SIGNAL_DARK = 'rgb(10, 10, 10)'; // #0A0A0A
  await onSettings();
  await page.getByLabel('Signal style', { exact: false }).click();
  await page.waitForTimeout(600);
  await onHome();
  record('Signal light paints its canvas on Home', (await visibleBg(SIGNAL_LIGHT)) && !(await visibleBg(VOLT_LIGHT)));
  await onSettings();
  await page.getByLabel('Dark theme', { exact: false }).click();
  await page.waitForTimeout(600);
  await onHome();
  record('Signal dark paints its canvas on Home', (await visibleBg(SIGNAL_DARK)) && !(await visibleBg(VOLT_DARK)));
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForTimeout(2500);
  record('Signal survives a reload', await hasBg(SIGNAL_DARK));

  // Back to Warm, dark: the state the checks below were written for.
  await onSettings();
  await page.getByLabel('Warm style', { exact: false }).click();
  await page.getByLabel('Dark theme', { exact: false }).click();
  await page.waitForTimeout(600);
  record('Warm is restored', await hasBg(DARK_CANVAS));

  // --- responsive ----------------------------------------------------------
  const seesSidebar = () =>
    page.getByText('Your life, in one place').isVisible().catch(() => false);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(700);
  record('desktop shows the sidebar', await seesSidebar());

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(700);
  record('mobile hides the sidebar', !(await seesSidebar()));
  record(
    'mobile keeps bottom navigation',
    await page.getByText('Finance', { exact: true }).first().isVisible().catch(() => false),
  );

  // Account rows on a phone: the buttons wrap below the name instead of
  // squeezing it into a one-letter column (seen on Android, 2026-11-30).
  await page.goto(`${BASE}/accounts`);
  await page.getByText('Count as savings').first().waitFor({ timeout: 15000 }).catch(() => {});
  const nameWidth = await page
    .getByText('Savings account', { exact: true })
    .first()
    .boundingBox()
    .then((b) => b?.width ?? 0)
    .catch(() => 0);
  record('account names stay readable on a phone', nameWidth > 80, `${Math.round(nameWidth)}px`);
  await page.goto(`${BASE}/`);
  await page.waitForTimeout(1000);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForTimeout(500);

  // A second device, signed in now. Signing out below ends every session for
  // this user (Supabase's default global sign-out), so this one goes stale.
  const otherDevice = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const other = await otherDevice.newPage();
  await other.goto(`${BASE}/sign-in`);
  await other.getByRole('textbox', { name: 'Email' }).fill(EMAIL);
  await other.getByRole('textbox', { name: 'Password' }).fill(PASSWORD);
  await other.getByRole('button', { name: 'Sign in' }).click();
  await other.waitForURL((u) => !u.pathname.includes('/sign-in'), { timeout: 15000 }).catch(() => {});

  // --- sign out ------------------------------------------------------------
  // Click through rather than page.goto: a full reload restarts session
  // restoration, and the button is not mounted until that finishes.
  await page.getByText('Settings', { exact: true }).first().click();
  await page.waitForTimeout(1200);
  const signOut = page.getByRole('button', { name: 'Sign out' });
  await signOut.waitFor({ state: 'visible' });
  await signOut.click();
  // Wait for the condition rather than a fixed delay: the preceding viewport
  // changes make the re-render time variable.
  await page.waitForURL('**/sign-in', { timeout: 10000 }).catch(() => {});
  record('sign-out returns to sign-in', page.url().includes('/sign-in'), page.url());

  // The other device still holds a session the server has ended. It must not
  // keep looking signed in while every request fails (seen on 2026-11-29).
  await other.reload();
  await other.waitForURL('**/sign-in', { timeout: 15000 }).catch(() => {});
  record('a session ended elsewhere returns to sign-in', other.url().includes('/sign-in'), other.url());
  await otherDevice.close();

  // --- noise ---------------------------------------------------------------
  const realErrors = consoleErrors.filter(
    (e) =>
      !/favicon|Download the React DevTools|was preloaded using link preload/i.test(e) &&
      // React Navigation logs this when the tabs navigator unmounts during
      // sign-out, while an action is still in flight. It self-describes as
      // development-only and does not appear in production builds.
      !/ROUTE_NAMES_CHANGED.*was not handled by any navigator/s.test(e),
  );
  record('no uncaught page errors', pageErrors.length === 0, pageErrors.slice(0, 3).join(' | '));
  record('no console errors', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
} catch (err) {
  record('smoke run completed without throwing', false, String(err).slice(0, 300));
} finally {
  await page.screenshot({ path: 'scripts/.smoke-last.png', fullPage: true }).catch(() => {});
  await browser.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length === 0 ? 0 : 1);
