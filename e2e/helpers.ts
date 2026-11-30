import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createPrivateKey } from 'node:crypto';
import { MongoClient, ObjectId } from 'mongodb';
import { expect, type APIRequestContext } from '@playwright/test';

export const OWNER = { name: 'Olivia Owner', email: 'owner@e2e.test', password: 'E2e-Strong-Pass-2026!', org: 'E2E Realty' };
export const AGENT_EMAIL = 'agent@e2e.test';

const API = '/api/v1';

/** Minimal authenticated API client (Bearer token; the single organization is used automatically). */
export class Api {
  constructor(private request: APIRequestContext, private token: string) {}

  static async login(request: APIRequestContext, email: string, password: string) {
    const res = await request.post(`${API}/auth/login`, { data: { email, password } });
    expect(res.status(), 'login').toBe(200);
    const body = await res.json();
    return new Api(request, body.data.accessToken as string);
  }

  private headers() {
    return { Authorization: `Bearer ${this.token}` };
  }
  get(path: string) { return this.request.get(`${API}${path}`, { headers: this.headers() }); }
  post(path: string, data?: object) { return this.request.post(`${API}${path}`, { headers: this.headers(), data }); }
  patch(path: string, data?: object) { return this.request.patch(`${API}${path}`, { headers: this.headers(), data }); }

  async me() {
    const res = await this.get('/auth/me');
    expect(res.status()).toBe(200);
    return (await res.json()).data as { user: { _id: string } };
  }
}

/** Signs a license exactly like the vendor tool would (format EF1.<payload>.<signature>, Ed25519). */
export function signLicense(privateKeyPem: string, over: Record<string, unknown> = {}, expiresInDays: number | null = 30) {
  const now = Date.now();
  const payload = {
    v: 1,
    jti: randomUUID(),
    licensee: 'E2E Realty',
    edition: 'PROFESSIONAL',
    features: { analytics: true, csvExport: true, automations: true, advancedNotifications: true },
    limits: { members: 15, leads: 5000, properties: 2500, deals: 2000 },
    issuedAt: new Date(now).toISOString(),
    expiresAt: expiresInDays === null ? null : new Date(now + expiresInDays * 86_400_000).toISOString(),
    ...over,
  };
  const body = `EF1.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  const signature = sign(null, Buffer.from(body), createPrivateKey(privateKeyPem)).toString('base64url');
  return `${body}.${signature}`;
}

export const testPrivateKey = () => readFileSync(process.env.E2E_LICENSE_PRIVATE_KEY_FILE!, 'utf8');

/** A key signed by a key the server does not trust. */
export const foreignKey = () =>
  signLicense(generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());

/**
 * Creates an AGENT member. The product has no working invitation flow yet (the Team tab is demo data), so the
 * test seeds one directly: it reuses the owner's password hash, so the agent signs in with the owner's password.
 */
export async function seedAgent() {
  const client = new MongoClient(process.env.E2E_MONGO_URI!);
  try {
    await client.connect();
    const db = client.db(process.env.E2E_MONGO_DB ?? 'estateflow');
    const owner = await db.collection('users').findOne({ email: OWNER.email });
    const org = await db.collection('organizations').findOne({});
    if (!owner || !org) throw new Error('owner or organization not found');
    const now = new Date();
    const userId = new ObjectId();
    await db.collection('users').insertOne({
      _id: userId, name: 'Alex Agent', email: AGENT_EMAIL, passwordHash: owner.passwordHash, status: 'ACTIVE',
      emailVerified: false, platformRole: 'NONE', tokenVersion: 0, createdAt: now, updatedAt: now,
    });
    await db.collection('organizationmembers').insertOne({
      organizationId: org._id, userId, role: 'AGENT', permissions: [], deniedPermissions: [],
      invitationStatus: 'ACCEPTED', status: 'ACTIVE', joinedAt: now, createdAt: now, updatedAt: now,
    });
  } finally {
    await client.close();
  }
}

/** Polls until the callback returns a truthy value (used for the 5-second reminder and automation cycles). */
export async function eventually<T>(fn: () => Promise<T | undefined | false>, what: string, timeoutMs = 60_000): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 2_000));
  }
}