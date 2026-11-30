# Testing

## Test strategy

EstateFlow uses a combination of unit, integration, and end-to-end tests to verify API behavior, frontend components, security controls, and the main user workflows.

- **API tests:** Vitest tests for services, routes, middleware, validation, permissions, licensing, and database behavior.
- **Web tests:** Vitest and React Testing Library tests for components, pages, hooks, forms, and user interactions.
- **Database tests:** MongoDB-backed integration tests for persistence, constraints, and multi-tenant isolation.
- **End-to-end tests:** Playwright tests against a disposable Docker stack to validate the main user journey.

## Running tests

### API

```bash
npm run test:api
```

### Web

```bash
npm run test:web
```

### Type checking

```bash
npm run typecheck:api
npm run typecheck:web
```

### Linting

```bash
npm run lint
```

### Coverage

```bash
npm run test:coverage
```

## End-to-end tests (browser)

`e2e/` holds Playwright tests that run one ordered journey against a throw-away Docker stack: first-run setup, sign-in, license activation with a generated test key, lead creation and conversion, property, a deal through every pipeline stage, tasks, a reminder notification, an automation, analytics and role checks.

Prerequisites: Docker, Node.js 20+, and free ports 8090 and 27018.

```bash
cd e2e
npm install                 # first time only; creates e2e/package-lock.json
npx playwright install --with-deps chromium
cd ..
sh e2e/run.sh
```

`run.sh` generates its own secrets and license key pair, builds and starts the stack as the Compose project `estateflow-e2e`, runs the tests, and always removes the stack and its volumes. Results are in `e2e/playwright-report` (`npx playwright show-report` from `e2e/`).

Some steps use the HTTP API instead of clicking (they are marked `(API)` in the test names): changing a lead's status, creating a property and a deal, moving a deal through the stages, and creating the automation. A second user for the role check is inserted directly into MongoDB, because the product has no working invitation flow yet.

## Not covered

- Visual regression, load testing and automated accessibility audits. End-to-end tests cover the main journey only.
- External integrations requiring third-party credentials or services.
- Production infrastructure, deployment environments, and real-world customer data.
