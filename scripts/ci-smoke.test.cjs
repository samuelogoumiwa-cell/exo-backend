const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { after, before, test } = require('node:test');
const cookieParser = require('cookie-parser');
const { NestFactory } = require('@nestjs/core');
const { ValidationPipe } = require('@nestjs/common');

process.env.NODE_ENV = 'test';
process.env.PORT = '3000';
process.env.DATABASE_URL ??= 'postgres://taskd:taskd@127.0.0.1:5432/taskd';
process.env.FRONTEND_ORIGIN = 'http://localhost:3001';
process.env.COOKIE_SECURE = 'false';
process.env.COOKIE_DOMAIN = '';
process.env.SMTP_URL = '';
process.env.EMAIL_FROM = '';

const { AuthController } = require('../dist/auth/auth.controller');
const { AppModule } = require('../dist/app.module');
let app;
let baseUrl;

before(async () => {
  app = await NestFactory.create(AppModule, { logger: false });
  app.use(cookieParser());
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  }));
  await app.listen(0, '127.0.0.1');
  baseUrl = await app.getUrl();
});

after(async () => {
  if (app) await app.close();
});

async function request(path, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  return fetch(`${baseUrl}/api/v1${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function sessionCookie(response) {
  const value = response.headers.get('set-cookie');
  assert.ok(value, 'La réponse doit définir le cookie de session.');
  return value.split(';', 1)[0];
}


test('le contrôleur couvre les branches sans session et les valeurs de configuration facultatives', async () => {
  let revokedToken = 'not-called';
  const controller = new AuthController({
    cookieName: 'taskd_session',
    cookieSecure: false,
    register: async () => ({
      user: { id: 'test-user' },
      sessionToken: 'test-session-token',
      expiresAt: new Date('2030-01-01T00:00:00.000Z'),
      emailVerificationSent: undefined,
    }),
    logout: async (token) => { revokedToken = token; },
  }, {
    get: (key, fallback) => ({ COOKIE_SECURE: 'false', COOKIE_DOMAIN: 'taskd.example.test' })[key] ?? fallback,
  });
  const cookies = [];
  const result = await controller.register({}, {
    cookie: (...args) => { cookies.push(args); },
  });
  assert.equal(result.emailVerificationSent, false);
  assert.equal(cookies[0][2].domain, 'taskd.example.test');

  let clearedCookie;
  await controller.logout({ cookies: {} }, {
    clearCookie: (...args) => { clearedCookie = args; },
  });
  assert.equal(revokedToken, undefined);
  assert.equal(clearedCookie[0], 'taskd_session');
});

test('santé, inscription, connexion, session, confirmation invalide et déconnexion', async () => {
  const health = await request('/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', database: 'ok' });

  const unauthenticated = await request('/auth/me');
  assert.equal(unauthenticated.status, 401);

  const suffix = randomUUID();
  const phone = `+22997${Array.from(randomBytes(8), (byte) => byte % 10).join('')}`;
  const password = 'TaskD-ci-Password123!';
  const registration = await request('/auth/register', {
    method: 'POST',
    body: {
      firstName: 'Test',
      lastName: 'Pipeline',
      phone,
      email: `pipeline-${suffix}@example.test`,
      profession: 'Développeur backend',
      password,
      role: 'collaborator',
      acceptTerms: true,
    },
  });
  assert.equal(registration.status, 201, await registration.clone().text());
  const registered = await registration.json();
  assert.equal(registered.user.email, `pipeline-${suffix}@example.test`);
  assert.equal(registered.emailVerificationSent, false);
  assert.equal('passwordHash' in registered.user, false);
  sessionCookie(registration);

  const invalidLogin = await request('/auth/login', {
    method: 'POST',
    body: { identifier: `unknown-${suffix}@example.test`, password },
  });
  assert.equal(invalidLogin.status, 401);

  const login = await request('/auth/login', {
    method: 'POST',
    body: { identifier: registered.user.email, password },
  });
  assert.equal(login.status, 200, await login.clone().text());
  const cookie = sessionCookie(login);
  assert.equal((await login.json()).user.id, registered.user.id);

  const me = await request('/auth/me', { cookie });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.id, registered.user.id);

  const badConfirmation = await request('/auth/email-verification/confirm', {
    method: 'POST',
    body: { token: 'invalid-confirmation-token' },
  });
  assert.equal(badConfirmation.status, 400);

  const logout = await request('/auth/logout', { method: 'POST', cookie });
  assert.equal(logout.status, 204);
  assert.equal((await request('/auth/me', { cookie })).status, 401);
});
