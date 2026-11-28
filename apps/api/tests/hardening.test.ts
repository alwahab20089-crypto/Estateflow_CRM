import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { LOCAL_UPLOAD_ROOT } from '../src/storage/storage';
import { API, app, bearer, CSRF, registerUser, setupOrg } from './helpers';

describe('refresh cookie attributes', () => {
  it('is HttpOnly, SameSite=Strict and scoped to the auth path', async () => {
    const { res } = await registerUser();
    const raw = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('ef_rt='))!;

    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Strict/i);
    expect(raw).toMatch(/Path=\/api\/v1\/auth/);
    expect(raw).not.toMatch(/Secure/i); // test config uses an http FRONTEND_URL
  });
});

describe('operator injection', () => {
  it('rejects a MongoDB operator object in the login body', async () => {
    const { body } = await registerUser();
    const res = await request(app).post(`${API}/auth/login`).send({ email: { $ne: null }, password: body.password });

    expect(res.status).toBe(422);
  });

  it('rejects operators in list query strings instead of passing them to MongoDB', async () => {
    const { owner, org } = await setupOrg();
    const res = await request(app)
      .get(`${API}/leads?status[$ne]=NEW`)
      .set(bearer(owner.accessToken))
      .set('X-Organization-Id', org);

    expect(res.status).toBe(422);
  });
});

describe('request limits', () => {
  it('rejects a JSON body over 100 kb with 413', async () => {
    const res = await request(app)
      .post(`${API}/auth/login`)
      .send({ email: 'a@example.com', password: 'x'.repeat(150_000) });

    expect(res.status).toBe(413);
    expect(res.body.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('static uploads', () => {
  const dir = path.join(LOCAL_UPLOAD_ROOT, 'hardening-test');
  afterAll(() => rm(dir, { recursive: true, force: true }));

  it('does not serve files outside the upload directory or dotfiles', async () => {
    for (const url of ['/uploads/..%2f..%2fpackage.json', '/uploads/%2e%2e/%2e%2e/package.json', '/uploads/.env']) {
      const res = await request(app).get(url);
      expect([403, 404]).toContain(res.status);
      expect(res.text).not.toContain('"name"');
    }
  });

  it('serves only image files, never scripts, documents or directory listings', async () => {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'shell.php'), '<?php echo 1;');
    await writeFile(path.join(dir, 'page.html'), '<script>alert(1)</script>');
    await writeFile(path.join(dir, 'ok.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));

    for (const url of ['/uploads/hardening-test/shell.php', '/uploads/hardening-test/page.html', '/uploads/hardening-test/', '/uploads/hardening-test', '/uploads/']) {
      expect((await request(app).get(url)).status).toBe(404);
    }

    const ok = await request(app).get('/uploads/hardening-test/ok.png');
    expect(ok.status).toBe(200);
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
  });
});

describe('health', () => {
  it('does not expose the environment name', async () => {
    const res = await request(app).get(`${API}/health`);

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/environment|production|development/i);
  });
});

describe('CSRF on cookie endpoints', () => {
  it('rejects logout without the custom header and from a foreign origin', async () => {
    expect((await request(app).post(`${API}/auth/logout`)).status).toBe(403);

    const foreign = await request(app).post(`${API}/auth/logout`).set(CSRF).set('Origin', 'https://evil.example');
    expect(foreign.status).toBe(403);
    expect(foreign.body.code).toBe('CSRF_ORIGIN_DENIED');
  });
});