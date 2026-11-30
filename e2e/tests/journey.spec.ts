import { expect, request as pwRequest, test, type APIRequestContext, type BrowserContext, type Page } from '@playwright/test';
import { AGENT_EMAIL, Api, OWNER, eventually, foreignKey, seedAgent, signLicense, testPrivateKey } from '../helpers';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:8090';
type Kpi = { key: string; value: number; amounts?: Array<{ currency: string; amount: number }> };
const KPI = (body: { data: { kpis: Kpi[] } }, key: string): Kpi => {
  const found = body.data.kpis.find((k) => k.key === key);
  if (!found) throw new Error(`KPI ${key} missing from the analytics response`);
  return found;
};

/**
 * One ordered journey against a fresh self-hosted stack. Steps marked (UI) are driven through the browser;
 * steps marked (API) use the HTTP API directly where the screen would only add fragile clicking.
 */
test.describe.serial('EstateFlow self-hosted journey', () => {
  let context: BrowserContext;
  let page: Page;
  let http: APIRequestContext;
  let owner: Api;
  let ownerId: string;
  let contactId: string;
  let propertyId: string;
  let dealId: string;
  let licenseStateBefore: string;
  const DEAL_VALUE = 240_000_000;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext({ baseURL: BASE_URL });
    page = await context.newPage();
    http = await pwRequest.newContext({ baseURL: BASE_URL });
  });
  test.afterAll(async () => {
    await context.close();
    await http.dispose();
  });

  test('(UI) first run: the setup screen creates the owner account', async () => {
    await page.goto('/login');
    await expect(page).toHaveURL(/\/register/); // a brand-new install sends everyone to setup
    await expect(page.getByText('Set up your workspace')).toBeVisible();

    await page.getByLabel('Full name').fill(OWNER.name);
    await page.getByLabel('Work email').fill(OWNER.email);
    await page.getByLabel('Organization / business name').fill(OWNER.org);
    await page.getByLabel('Password', { exact: true }).fill(OWNER.password);
    await page.getByLabel('Confirm password').fill(OWNER.password);
    await page.locator('#terms').click();
    await page.getByRole('button', { name: 'Set up workspace' }).click();
    await expect(page).toHaveURL(/\/app\//);

    owner = await Api.login(http, OWNER.email, OWNER.password);
    ownerId = (await owner.me()).user._id;
  });

  test('(UI) setup is closed afterwards, protected pages need a sign-in, and signing in works', async ({ browser }) => {
    const anon = await browser.newContext({ baseURL: BASE_URL });
    const p = await anon.newPage();

    await p.goto('/register');
    await expect(p.getByText('Setup is already complete')).toBeVisible();

    await p.goto('/app/leads');
    await expect(p).toHaveURL(/\/login/);

    await p.getByLabel('Email').fill(OWNER.email);
    await p.getByLabel('Password', { exact: true }).fill(OWNER.password);
    await p.getByRole('button', { name: /sign in|log in/i }).click();
    await expect(p).toHaveURL(/\/app\//);
    await anon.close();
  });

  test('(API) license: a new install is restricted but can still export; bad keys are refused', async () => {
    const status = await owner.get('/licenses/status');
    expect(status.status()).toBe(200);
    licenseStateBefore = (await status.json()).data.state;

    const create = await owner.post('/leads', { firstName: 'Blocked', phone: '+1 555 010 0001', leadSource: 'WEBSITE', leadType: 'BUYER' });
    expect(create.status()).toBe(403);
    expect(JSON.stringify(await create.json())).toMatch(/licen/i);

    const csv = await owner.get('/reports/lead-performance/export?period=30d&timezone=UTC');
    expect(csv.status()).toBe(200); // data export never depends on the license
    expect(csv.headers()['content-type']).toMatch(/text\/csv/);

    const foreign = await owner.post('/licenses/activate', { licenseKey: foreignKey() });
    expect(foreign.status()).toBeGreaterThanOrEqual(400);
    expect(foreign.status()).toBeLessThan(500);

    const expired = await owner.post('/licenses/activate', { licenseKey: signLicense(testPrivateKey(), {}, -60) });
    expect(expired.status()).toBeGreaterThanOrEqual(400);
    expect(expired.status()).toBeLessThan(500);
  });

  test('(UI) license: the owner activates a valid key on the License screen', async () => {
    await page.goto('/app/settings?tab=license');
    await page.getByLabel('License key').fill(signLicense(testPrivateKey()));
    await page.getByRole('button', { name: 'Activate', exact: true }).click();

    await eventually(async () => {
      const state = (await (await owner.get('/licenses/status')).json()).data.state as string;
      return state !== licenseStateBefore;
    }, 'the license state to change after activation', 30_000);
  });

  test('(UI) creates a lead', async () => {
    await page.goto('/app/leads');
    await page.getByRole('button', { name: 'Add lead' }).first().click();
    await page.getByLabel('First name *').fill('Ada');
    await page.getByLabel('Last name').fill('Lovelace');
    await page.getByLabel('Phone *').fill('+1 555 010 0100');
    await page.getByRole('button', { name: 'Create lead' }).click();
    await expect(page.getByRole('link', { name: 'Ada Lovelace' })).toBeVisible();
  });

  test('(UI) qualifies the lead and converts it into a contact', async () => {
    const list = await (await owner.get('/leads?search=Ada')).json();
    const leadId = list.data[0]._id as string;
    expect((await owner.patch(`/leads/${leadId}/status`, { status: 'QUALIFIED' })).status()).toBe(200); // (API) status change

    await page.goto('/app/leads');
    await page.getByRole('link', { name: 'Ada Lovelace' }).click();
    await page.getByRole('button', { name: 'Convert to contact' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Convert to contact' }).click();
    await expect(page.getByRole('dialog').getByText('Lead converted')).toBeVisible();

    const contacts = await (await owner.get('/contacts?search=Ada')).json();
    expect(contacts.data).toHaveLength(1);
    contactId = contacts.data[0]._id as string;
  });

  test('(API + UI) creates a property that shows in the inventory', async () => {
    const res = await owner.post('/properties', {
      title: 'E2E 3 Bed House', propertyType: 'HOUSE', listingType: 'SALE', priceAmount: DEAL_VALUE,
      area: 10, areaUnit: 'MARLA', city: 'Lahore', country: 'PK',
    });
    expect(res.status()).toBe(201);
    propertyId = (await res.json()).data._id as string;

    await page.goto('/app/properties');
    await expect(page.getByText('E2E 3 Bed House')).toBeVisible();
  });

  test('(API + UI) a deal moves through the whole pipeline and closes won', async () => {
    const created = await owner.post('/deals', { title: 'E2E Deal', contactId, propertyId, dealType: 'SALE', valueAmount: DEAL_VALUE });
    expect(created.status()).toBe(201);
    dealId = (await created.json()).data._id as string;

    for (const stage of ['QUALIFICATION', 'PROPERTY_MATCHED', 'VIEWING_SCHEDULED', 'NEGOTIATION', 'CONTRACT']) {
      expect((await owner.patch(`/deals/${dealId}/stage`, { stage })).status(), `move to ${stage}`).toBe(200);
    }

    await page.goto('/app/pipeline');
    await expect(page.getByLabel('Deal: E2E Deal')).toBeVisible();

    expect((await owner.post(`/deals/${dealId}/close-won`, {})).status()).toBe(200);
    const property = await (await owner.get(`/properties/${propertyId}`)).json();

    expect(property.data.propertyStatus).toBe('SOLD');
  });

  test('(UI) creates a task and completes it', async () => {
    await page.goto('/app/tasks');
    await page.getByRole('button', { name: 'Add task' }).first().click();
    await page.getByLabel('Title *').fill('Send contract to Ada');
    await page.getByRole('button', { name: 'Create task' }).click();

    const done = page.getByRole('checkbox', { name: 'Complete Send contract to Ada' });
    await expect(done).toBeVisible();
    await done.click();
    await expect(page.getByRole('checkbox', { name: 'Reopen Send contract to Ada' })).toBeVisible();
  });

  test('(API + UI) a task reminder produces a notification in the bell', async () => {
    const soon = new Date(Date.now() + 8_000).toISOString();
    const due = new Date(Date.now() + 2 * 3_600_000).toISOString();
    expect((await owner.post('/tasks', { title: 'Call Ada back', dueDate: due, reminderAt: soon })).status()).toBe(201);

    await eventually(async () => {
      const count = (await (await owner.get('/notifications/unread-count')).json()).data.count as number;
      return count > 0 ? count : false;
    }, 'the reminder notification (the scheduler runs every 5 s in this stack)');

    await page.goto('/app/dashboard');
    await expect(page.getByRole('button', { name: /Notifications, [1-9]\d* unread/ })).toBeVisible();
  });

  test('(API) an automation creates a follow-up task for a new high-priority lead', async () => {
    const wf = await owner.post('/automations', {
      name: 'High priority follow-up', triggerType: 'LEAD_CREATED',
      conditions: [{ field: 'priority', operator: 'EQUALS', value: 'HIGH' }],
      actions: [{ type: 'CREATE_TASK', title: 'Call {{name}}', assignTo: { mode: 'USER', userId: ownerId } }],
    });
    expect(wf.status()).toBe(201);
    const workflowId = (await wf.json()).data._id as string;
    expect((await owner.post(`/automations/${workflowId}/activate`)).status()).toBe(200);

    const lead = await owner.post('/leads', {
      firstName: 'Grace', lastName: 'Hopper', phone: '+1 555 010 0200', leadSource: 'WEBSITE', leadType: 'BUYER', priority: 'HIGH',
    });
    expect(lead.status()).toBe(201);

    const task = await eventually(async () => {
      const tasks = (await (await owner.get('/tasks?search=Grace')).json()).data as Array<{ title: string }>;
      return tasks.find((t) => t.title.startsWith('Call Grace'));
    }, 'the automation to create the follow-up task');
    expect(task.title).toContain('Grace');
  });

  test('(API + UI) analytics reflect the records created in this journey', async () => {
    const res = await owner.get('/analytics/overview?period=30d&timezone=UTC');
    expect(res.status()).toBe(200);
    const body = await res.json();

    expect(KPI(body, 'totalLeads').value).toBe(2); // Ada (UI) and Grace (automation)
    // The property was sold when the deal was closed as WON.
    expect(KPI(body, 'activeProperties').value).toBe(0);
    expect(KPI(body, 'wonDeals').value).toBe(1);
    expect(KPI(body, 'wonDealValue').amounts?.some((a) => a.amount === DEAL_VALUE)).toBe(true);

    await page.goto('/app/analytics');
    await expect(page.getByRole('heading', { name: 'Analytics' })).toBeVisible();
  });

  test('roles: an agent sees only their own leads and cannot manage automations or the license', async ({ browser }) => {
    await seedAgent();
    const agent = await Api.login(http, AGENT_EMAIL, OWNER.password);

    const leads = await (await agent.get('/leads')).json();
    expect(leads.data).toHaveLength(0); // the owner's leads are not visible to an agent

    const wf = {
      name: 'Agent attempt', triggerType: 'LEAD_CREATED', conditions: [],
      actions: [{ type: 'CREATE_TASK', title: 'x', assignTo: { mode: 'USER', userId: ownerId } }],
    };
    expect((await agent.post('/automations', wf)).status()).toBe(403);
    expect((await agent.post('/licenses/activate', { licenseKey: signLicense(testPrivateKey()) })).status()).toBe(403);

    const ctx = await browser.newContext({ baseURL: BASE_URL });
    const p = await ctx.newPage();

    await p.goto('/login');
    await p.getByLabel('Email').fill(AGENT_EMAIL);
    await p.getByLabel('Password', { exact: true }).fill(OWNER.password);

    await p.getByRole('button', { name: /sign in|log in/i }).click();

    // Wait until the agent has successfully signed in.
    await expect(p).toHaveURL(/\/app\//);

    // Now navigate to the leads page.
    await p.goto('/app/leads');

    // Verify that the agent cannot see the owner's leads.
    await expect(p.getByText('No leads yet')).toBeVisible();

    await ctx.close();
  });
});