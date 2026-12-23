import { AxeBuilder } from "@axe-core/playwright";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, test as base, type Page } from "@playwright/test";

const run = promisify(execFile);
const PY = process.env.V2_PYTHON ?? "../api/.venv/Scripts/python.exe";
const API = "http://127.0.0.1:8020/api", PASS = "correct horse";
const fresh = () => `e2e${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;

/** A signed-in person with four months of history. Any browser error fails the test. */
const test = base.extend<{ watch: void; email: string }>({
  watch: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource|download failed.*status=2152398850/.test(m.text())) errors.push(m.text()); });
    await use();
    expect(errors).toEqual([]);
  }, { auto: true }],
  email: async ({ page, request }, use) => {
    const email = fresh();
    // V1 owns accounts, so the account is made there.
    const made = await request.post("http://127.0.0.1:8010/api/v1/auth/register", { data: { email, password: PASS } });
    expect(made.status()).toBe(201);
    await run(PY, ["e2e/seed.py", email]);
    const t = await (await request.post(`${API}/auth/sign-in`, { data: { email, password: PASS } })).json();
    await request.patch(`${API}/me`, { data: { onboarded: true }, headers: { Authorization: `Bearer ${t.access_token}` } });
    await page.goto("/pricing");
    await page.evaluate((v) => localStorage.setItem("headroom.session", v), t.refresh_token);
    await use(email);
  },
});
const amount = async (page: Page) => Number(((await page.getByRole("region", { name: "Headroom" }).innerText()).match(/\$([\d,.]+)/) ?? [])[1]!.replace(/,/g, "")) * 100;
const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });

test("public pages work without JavaScript and carry their own metadata @core", async ({ browser, request }) => {
  const c = await browser.newContext({ javaScriptEnabled: false, baseURL: "http://127.0.0.1:8081" });
  const p = await c.newPage();
  for (const [path, title] of [["/", /safely spend/], ["/pricing", /Pricing/], ["/privacy", /Your data/]] as const) {
    await p.goto(path);
    await expect(p).toHaveTitle(title);
    await expect(p.locator("h1, [role=heading][aria-level='1']")).toHaveCount(1);
    await expect(p.locator("meta[name=description]")).toHaveCount(1);
    await expect(p.locator("link[rel=canonical]")).toHaveCount(1);
  }
  await c.close();
  expect(await (await request.get("/sitemap.xml")).text()).toContain("/pricing");
  const csp = (await request.get("/")).headers()["content-security-policy"];
  expect(csp).toContain("default-src 'none'"); expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
  expect((await request.get("/nope")).status()).toBe(404);
});

test("a new person signs up, imports a file and sees their money @core", async ({ page }) => {
  await run(PY, ["e2e/seed.py", "--reset-limits"]);
  await page.goto("/sign-up");
  await button(page, "Create account").click();
  await expect(page.getByText("Enter an email like name@example.com.")).toBeVisible();
  await page.getByLabel("Email").fill(fresh());
  await page.getByLabel("Password").fill(PASS);
  await button(page, "Create account").click();
  await expect(page).toHaveURL(/welcome/);
  await page.getByLabel("Safety buffer").fill("300");
  await button(page, "Next: add an account").click();
  await expect(page).toHaveURL(/import/);
  const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const rows = ["Date,Description,Amount"];
  for (let i = 0; i < 9; i++) rows.push(`${day(3 + i * 14)},NORTHWIND PAYROLL,2000.00`);
  for (let i = 1; i < 110; i += 2) rows.push(`${day(i)},LOBLAWS,-40.00`);
  const chooser = page.waitForEvent("filechooser");
  await button(page, "Choose a file").click();
  await (await chooser).setFiles({ name: "chequing.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n")) });
  await expect(page.getByText("64 transactions from")).toBeVisible();
  await button(page, "Import 64 transactions").click();
  await expect(page.getByText("Enter the balance shown by your bank today.")).toBeVisible();
  await page.getByLabel("Balance today").fill("5000");
  await button(page, "Import 64 transactions").click();
  await expect(page).toHaveURL(/today/);
  await expect(page.getByText("64 transactions added.")).toBeVisible();
  await expect(page.getByText("Safe to spend")).toBeVisible();
  expect(await amount(page)).toBeGreaterThan(0);
  // Regular money nobody has named yet: ask, rather than claim there is no payday.
  await expect(page.getByText("Is NORTHWIND PAYROLL your pay?")).toBeVisible();
  await button(page, "Yes, it’s my pay").click();
  await expect(page.getByText(/until payday on/)).toBeVisible();
});

test("a wrong password is explained and the email is kept @core", async ({ page }) => {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password").fill("wrong password");
  await button(page, "Sign in").click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("nobody@example.com");
});

test("signed-out visitors are sent to sign in @core", async ({ page }) => { await page.goto("/today"); await expect(page).toHaveURL(/sign-in/); });

test("Today adds up, and a goal lowers it @core", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.goto("/today");
  const before = await amount(page);
  await expect(page.getByRole("img", { name: /Forecast cash balance/ })).toBeVisible();
  await button(page, "Show the numbers").click();
  await expect(page.getByRole("table", { name: /Forecast/ })).toBeVisible();
  await page.goto("/plan?tab=goals");
  await button(page, "Add a goal").click();
  await page.getByLabel("Name").fill("New bike");
  await page.getByLabel("Target").fill("1200");
  await page.getByLabel("Set aside each month").fill("300");
  await button(page, "Save").click();
  await expect(page.getByText("Goal saved.")).toBeVisible();
  await page.goto("/today");
  await expect(page.getByText("Set aside for goals")).toBeVisible();
  expect(await amount(page)).toBeLessThan(before);
});

test("review: categorize several at once, then undo", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.goto("/review");
  await button(page, "Select all").click();
  await button(page, "Choose for 2").click();
  await button(page, "Shopping").click();
  await expect(page.getByText("2 merchants set to Shopping.")).toBeVisible();
  await expect(page.getByText("KENSINGTON GOODS")).toHaveCount(0);
  await button(page, "Undo").click();
  await expect(page.getByText("KENSINGTON GOODS").first()).toBeVisible();
  await button(page, "Count it once").click();
  await expect(page.getByText("Possible double charges")).toHaveCount(0);
});

test("activity: search, split, exclude and export", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.goto("/activity");
  await page.getByLabel("Search").fill("yyz parking");
  await expect(page).toHaveURL(/q=yyz/);
  await expect(page.getByText(/^1 transaction\./)).toBeVisible();
  await button(page, /YYZ PARKING.*Edit/i).click();
  await button(page, "Split between categories").click();
  await page.getByLabel("Part 1", { exact: true }).fill("41");
  await expect(page.getByText("$20.00 left to assign")).toBeVisible();
  await button(page, /Category for part 1/).click(); await button(page, "Transport").click();
  await page.getByLabel("Part 2", { exact: true }).fill("20");
  await button(page, /Category for part 2/).click(); await button(page, "Travel").click();
  await expect(page.getByText("The parts add up.")).toBeVisible();
  await button(page, "Save").click();
  await expect(page.getByText(/^2 transactions\. \$61\.00 spent/)).toBeVisible();
  await button(page, /YYZ PARKING.*Transport.*Edit/i).click();
  await page.getByRole("switch", { name: "Leave out of totals" }).click();
  await button(page, "Save").click();
  await expect(page.getByText(/\$0\.00 spent/)).toBeVisible();
  const file = page.waitForEvent("download");
  await button(page, "Export CSV").click();
  expect((await file).suggestedFilename()).toBe("headroom-transactions.csv");
});

test("plan: budgets from real spending, bills hidden and restored", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.goto("/plan");
  await button(page, "Start from my spending").click();
  await button(page, /^Save \d+ budgets$/).click();
  await expect(page.getByText(/used\. The line marks today/)).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Groceries used" })).toBeVisible();
  await page.goto("/plan?tab=bills");
  await button(page, /Not a bill: ROGERS/i).click();
  await expect(button(page, /Bring back 1 hidden bill/)).toBeVisible();
  await button(page, "Undo").click();
  await expect(button(page, /Bring back/)).toHaveCount(0);
  await button(page, "Add a bill").click();
  await button(page, "Add bill").click();
  await expect(page.getByText("Give it a name.")).toBeVisible();
  await page.getByLabel("Name").fill("Daycare"); await page.getByLabel("Amount").fill("900"); await page.getByLabel("Next due").fill(new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10));
  await button(page, "Add bill").click();
  await expect(page.getByText("Daycare").first()).toBeVisible();
});

test("ask answers from figures when the AI is off", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.goto("/ask");
  await button(page, "How much can I spend before payday?").click();
  await expect(page.getByText("Figures used")).toBeVisible();
  await expect(page.getByText(/Headroom until/)).toBeVisible();
});

test("investing: draft, connect the mock broker, and approve one order", async ({ page, email, context }) => {
  expect(email).toBeTruthy();
  await page.goto("/wealth?tab=orders");
  await context.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.fulfill({ body: "broker page" }));
  await button(page, "Connect a brokerage").click();
  await button(page, "I’ve finished connecting").click();
  await expect(page.getByText("Can place approved orders").first()).toBeVisible();
  await page.goto("/wealth?tab=invest");
  await page.getByLabel("Amount").fill("2000");
  await button(page, "Draft a plan").click();
  await button(page, /^Save \d+ draft orders?$/).click({ timeout: 30_000 });
  await expect(page).toHaveURL(/tab=orders/);
  await expect(button(page, /^Review and approve: Buy/).first()).toBeVisible();
  // Two known orders: the mock broker sells VFV.TO and does not sell ZAG.TO.
  const t = await (await page.request.post(`${API}/auth/sign-in`, { data: { email, password: PASS } })).json();
  const made = await page.request.post(`${API}/v1/invest/deploy/accept`, { headers: { Authorization: `Bearer ${t.access_token}` }, data: { sizing: "shares", orders: [{ symbol: "VFV.TO", qty: 1, price: 142.5, reason: "Test" }, { symbol: "ZAG.TO", qty: 3, price: 1000, reason: "Test" }] } });
  expect(made.ok()).toBe(true);
  await page.reload();
  await button(page, "Review and approve: Buy 3 ZAG.TO").click();
  await expect(page.getByText(/In Wealthsimple TFSA/)).toBeVisible();
  await expect(page.getByText(/^About \$[\d,]+ short$/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Buy 3 ZAG.TO" }).click();
  await expect(page.getByText("This order wasn’t placed")).toBeVisible();
  await expect(page.getByText(/Order sent/)).toHaveCount(0);
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).last().click();
  const approve = button(page, "Review and approve: Buy 1 VFV.TO");
  await approve.click();
  await expect(page.getByText("This places a real order")).toBeVisible();
  await button(page, "Go back").click();
  await expect(page.getByText("Sent to broker")).toHaveCount(0);
  await approve.click();
  await page.getByRole("dialog").getByRole("button", { name: "Buy 1 VFV.TO" }).click();
  await expect(page.getByText(/Order (sent to your broker|filled)/)).toBeVisible();
  await expect(page.getByText(/^(Sent to broker|Done)$/).first()).toBeVisible();
});

test("wealth: holdings, analysis and room", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.goto("/wealth");
  await button(page, "Add a holding").first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Symbol").fill("AAPL"); await sheet.getByLabel("Shares").fill("5"); await sheet.getByLabel("Average price paid").fill("100");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(button(page, "Edit AAPL")).toBeVisible({ timeout: 20_000 });
  await button(page, "TFSA room. Add").click();
  await page.getByLabel("Room shown by CRA").fill("7000"); await page.getByLabel("As of").fill("2026-01-05"); await page.getByLabel("Put in since then").fill("8000");
  await button(page, "Save").click();
  await expect(page.getByText("$1,000.00 over")).toBeVisible();
  await page.goto("/wealth?tab=analysis");
  await expect(page.getByText("Typical yearly swing")).toBeVisible();
  await page.getByRole("radio", { name: "Projection" }).click(); await button(page, "Run projection").click();
  await expect(page.getByRole("img", { name: /Projected portfolio value/ })).toBeVisible();
  await page.getByRole("radio", { name: "Stress test" }).click(); await expect(page.getByText(/2008/).first()).toBeVisible();
  await page.getByRole("radio", { name: "Backtest" }).click(); await button(page, "Run backtest").click();
  await expect(page.getByRole("img", { name: /Value over time/ })).toBeVisible({ timeout: 20_000 });
});

test("settings: theme sticks, and deleting data signs out @core", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.goto("/settings");
  await page.getByRole("radio", { name: "Dark" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await button(page, "Delete my Headroom data").click();
  await page.getByLabel("Your password").fill("wrong"); await button(page, "Delete my data").click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await page.getByLabel("Your password").fill(PASS); await button(page, "Delete my data").click();
  await expect(page).toHaveURL(/sign-in/);
});

test("the server being unreachable is explained, with a way to retry", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.route(`${API}/today`, (r) => r.abort());
  await page.goto("/today");
  await expect(page.getByText(/Can't reach the server/).first()).toBeVisible({ timeout: 15_000 });
  await page.unroute(`${API}/today`);
  await button(page, "Try again").first().click();
  await expect(page.getByText("Safe to spend")).toBeVisible();
});

const SCREENS = ["/today", "/review", "/activity", "/plan", "/plan?tab=goals", "/plan?tab=bills", "/wealth", "/wealth?tab=invest", "/wealth?tab=orders", "/wealth?tab=analysis", "/wealth?tab=practice", "/ask", "/settings", "/import"];
test("every screen passes accessibility checks and fits its width", async ({ page, email }) => {
  test.setTimeout(60_000);
  expect(email).toBeTruthy();
  const bad: string[] = [];
  for (const path of ["/", "/pricing", "/privacy", ...SCREENS]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    bad.push(...r.violations.map((v) => `${path} ${v.id} ${v.nodes.length}x ${v.nodes[0]?.html.slice(0, 160)}`));
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 0) bad.push(`${path} overflows by ${over}px`);
  }
  expect(bad).toEqual([]);
});

test("an order with an unknown result is not sent twice", async ({ page, email }) => {
  const t = await (await page.request.post(`${API}/auth/sign-in`, { data: { email, password: PASS } })).json();
  const headers = { Authorization: `Bearer ${t.access_token}` };
  await page.request.post(`${API}/v1/brokerage/link`, { headers, data: { redirect_uri: "http://127.0.0.1:8081/wealth" } });
  await page.request.post(`${API}/v1/brokerage/link/complete`, { headers });
  await page.request.post(`${API}/v1/invest/deploy/accept`, { headers, data: { sizing: "shares", orders: [{ symbol: "VFV.TO", qty: 1, price: 142.5, reason: "Test" }] } });
  const sent: unknown[] = [];
  await page.route("**/api/orders/*/approve", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    sent.push(route.request().postDataJSON());
    return route.fulfill({ status: 409, headers: { "access-control-allow-origin": "*" }, json: { code: "order_unknown", message: "Check your broker account before trying again." } });
  });
  await page.goto("/wealth?tab=orders");
  await button(page, "Review and approve: Buy 1 VFV.TO").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Buy 1 VFV.TO" }).click();
  await expect(sheet.getByText("Check your broker first")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Buy 1 VFV.TO" })).toHaveCount(0);
  await sheet.getByRole("button", { name: /I checked/ }).click();
  await expect.poll(() => sent).toEqual([{ confirm: true, checked_broker: false }, { confirm: true, checked_broker: true }]);
});

test("keyboard: tabs, switches and sheets @core", async ({ page, email }) => {
  expect(email).toBeTruthy();
  await page.goto("/plan");
  const tab = (name: string) => page.getByRole("radio", { name });
  await tab("Budgets").focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab("Goals")).toBeFocused(); await expect(tab("Goals")).toBeChecked();
  await page.goto("/activity?q=yyz");
  const row = button(page, /YYZ PARKING.*Edit/i);
  await row.focus(); await page.keyboard.press("Enter");
  const out = page.getByRole("switch", { name: "Leave out of totals" });
  await out.focus(); await page.keyboard.press("Space");
  await expect(out).toBeChecked();
  // A stray tap outside must not throw the change away.
  await page.mouse.click(5, 5);
  await expect(out).toBeChecked();
  const category = button(page, /^Category: .*Change$/);
  await category.focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Choose a category" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel("Find")).toHaveCount(0);
  await expect(category).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row).toBeFocused();
});

test("a bank that refuses updates can be signed in to again", async ({ page, email, context }) => {
  expect(email).toBeTruthy();
  let asked: { redirect?: string } = {};
  await page.route("**/api/today", async (route) => {
    const r = await route.fetch(), d = await r.json();
    const links = await (await page.request.get(`${API}/connections`, { headers: { Authorization: (await route.request().allHeaders())["authorization"]! } })).json();
    await route.fulfill({ response: r, json: { ...d, headroom: { ...d.headroom, status: "stale" }, refused_bank: "TD", refused_bank_id: links.connections[0].id } });
  });
  page.on("request", (r) => { if (r.url().endsWith("/reconnect") && r.method() === "POST") asked = r.postDataJSON(); });
  // V1's own mock gives this address, so the button, V2 and V1 are all exercised.
  await context.route(/plaid\.example/, (r) => r.fulfill({ contentType: "text/html", body: "bank sign-in page" }));
  await page.goto("/today");
  await button(page, "Sign in to TD again").click();
  await expect(page.getByText("bank sign-in page")).toBeVisible();
  await page.goto(asked.redirect!);
  await expect(page.getByText("Your bank is connected")).toBeVisible();
});

test("a person without Plaid keys adds their own, then goes to the bank @core", async ({ page, email }) => {
  expect(email).toBeTruthy();
  let tries = 0;
  const cors = { "access-control-allow-origin": "http://127.0.0.1:8081" };
  await page.route("**/api/plaid-keys", (r) => {
    if (r.request().method() !== "PUT") return r.fallback();
    expect(r.request().postDataJSON()).toEqual({ client_id: "abc123", secret: "s3cret" });
    return tries++ ? r.fulfill({ headers: cors, json: { client_id_end: "c123", env: "production" } })
      : r.fulfill({ status: 422, headers: cors, json: { code: "invalid", message: "Plaid didn’t accept these keys." } });
  });
  await page.route("**/api/connections/link", (r) => r.request().method() === "POST" ? r.fulfill({ headers: cors, json: { attempt_id: "a", url: "https://plaid.example/x" } }) : r.fallback());
  await page.route(/plaid\.example/, (r) => r.fulfill({ contentType: "text/html", body: "bank sign-in page" }));
  await page.goto("/import");
  await expect(button(page, "Choose a file")).toBeVisible();
  await button(page, "Connect a bank").click();
  await page.getByLabel("Client ID").fill(" abc123 ");
  await page.getByLabel("Production secret").fill("s3cret");
  await button(page, "Save and choose a bank").click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await button(page, "Save and choose a bank").click();
  await expect(page.getByText("bank sign-in page")).toBeVisible();
});
