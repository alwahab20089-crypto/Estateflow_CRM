import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { licenseEntitlementSource, getOrganizationEntitlements, registerEntitlementSource } from '../src/modules/licensing/entitlements.service';
import { P30, seedAnalytics } from './analytics-fixtures';
import { memberOf, setupOrg } from './helpers';
import { UNLIMITED_ENTITLEMENTS } from './unlimited-entitlements';

// These tests need the real license source (the rest of the suite runs with unlimited entitlements).
beforeAll(() => registerEntitlementSource(licenseEntitlementSource));
afterAll(() => registerEntitlementSource(async () => UNLIMITED_ENTITLEMENTS));

describe('data portability without a license', () => {
  it('still exports CSV when no license was ever activated', async () => {
    const w = await setupOrg();
    const a = await memberOf(w.org, 'AGENT');
    const b = await memberOf(w.org, 'AGENT');
    await seedAnalytics(w.org, w.owner.user._id, a.user._id, b.user._id);

    const entitlements = await getOrganizationEntitlements(w.org);
    expect(entitlements.features.csvExport).toBe(false); // the install really is restricted

    const res = await w.api.get(`/reports/lead-performance/export?${P30}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text.split('\r\n').filter(Boolean).length).toBeGreaterThan(1); // header plus data rows
  });
});