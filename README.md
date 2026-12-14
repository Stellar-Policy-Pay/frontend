# Stellar Policy Pay frontend

Give each software agent a USDC vault with its own spending policy. In the workspace, you can fund a vault, set limits, issue a key to an agent, and trace a payment from its GenLayer verdict to its Stellar receipt. The hosted workspace uses Circle USDC on Stellar Testnet. [Open the workspace](https://stellar-policy-pay.vercel.app/workspace) · [Read the documentation](https://stellar-policy-pay.vercel.app/docs)

## Changes made for Stellar Hacks: Full Orbit

The local Full Orbit build adds passkey registration, fee-sponsored Stellar vault actions, Telegram pairing, and CCTP funding and withdrawal views. Passkey-owned vaults display the daily USDC limit and today’s spend. The payment history shows when an x402 request is awaiting merchant settlement.

- Open the workspace from the bot’s private chat. The browser completes WebAuthn on the configured app origin. Confirm the pairing to make `/vault` and `/activity` available in Telegram.
- Review the chain, amount, destination, Circle fee, and estimated delivery before signing a CCTP transfer. EVM wallets can send directly. The source wallet shows network fees before signing, and a compatible wallet can request configured sponsorship. Other route families can use the prepared deposit and return a source transaction ID for tracking.
- Confirm withdrawals with the passkey. The workspace shows a source transaction, the Circle attestation and mint stages, and an explorer link after receipt verification.

The linked hosted workspace demonstrates the public baseline. Full Orbit work in this checkout has local test evidence. Record the applicable commits, deployed contract IDs, verified route receipts, and demo links with the submission. [Full Orbit rules](https://dorahacks.io/hackathon/stellar-hacks-full-orbit/rules)

## Why the workspace exists

Stellar already gives agents a way to pay for APIs through x402. An owner still needs to control what a given agent can spend. A model can infer the wrong amount or follow a misleading instruction, and a wallet signing key gives it the authority to act on that output. The workspace keeps the owner’s key in the connected Stellar wallet and gives the agent a separate, one-vault request credential. [Stellar x402 announcement](https://stellar.org/blog/foundation-news/x402-on-stellar) · [Why agent spending needs a policy](https://stellar-policy-pay.vercel.app/docs#why-policy)

The workspace lets the owner set hard recipient and budget limits alongside a written mandate. For a research agent, allowlist the data provider, set a small per-payment and weekly cap, and ask for evidence that the requested data fits its task. The workspace shows the review outcome and the Stellar receipt so the owner can check why a payout was approved and where the USDC went. [Policy walkthrough](https://stellar-policy-pay.vercel.app/docs#quickstart)

## Set up your first vault

1. Install Varial, formerly Freighter, and select Stellar Testnet. Fund your signing account with test XLM for network fees. Add a trustline for Circle Testnet USDC to your wallet and to any Stellar account you plan to pay. [Stellar Testnet funding](https://lab.stellar.org/account/fund) · [Circle USDC faucet](https://faucet.circle.com/)
2. Open the workspace and connect your wallet. Approve the sign-in message, then select **Create your first vault**. Set allowed recipients, per-payment, weekly, and lifetime caps, an expiry, and a written mandate. Sign the vault creation transaction. [Workspace](https://stellar-policy-pay.vercel.app/workspace)
3. Select **Fund vault** and sign the USDC deposit. When Stellar confirms it, select **Issue or rotate key**. Copy the key into your agent's secrets. The workspace displays it once, and issuing a replacement invalidates the previous key.
4. Use the key for the REST API or MCP server. Watch **Payment history** for review status, the GenLayer rationale, and the Stellar link. A payout marked **Settled** has a verified transfer. [REST and MCP integration](https://stellar-policy-pay.vercel.app/docs)

For a funding or policy action that is already awaiting confirmation, use **Check status** to retry the prepared operation with its existing wallet signature.

If a vault key is exposed, select **Issue or rotate key** for that vault. An accepted payment request can still be in flight after rotation. To stop new payouts, sign a pause or revocation and confirm it on Stellar, then check any recorded transaction hashes in **Payment history**. [Incident response](https://stellar-policy-pay.vercel.app/docs#incident-response)

## Architecture

```mermaid
flowchart LR
    Owner["Owner in /workspace"] <-->|"Sign-in message and transaction XDR"| Wallet["Varial / Freighter"]
    Owner -->|"Owner session and signed transactions"| Proxy["Next.js /api proxy"]
    Agent["Agent or MCP client"] -->|"Vault-scoped bearer key"| Proxy
    Proxy -->|"HTTP requests and session cookies"| API["Payment API"]
    API -->|"Persist requests and owner operations"| Store[("MongoDB")]
    API -->|"Prepare and confirm owner operations"| Vault["Soroban vault and Circle USDC"]
    API -->|"Wake hosted worker"| Worker["Payment worker"]
    Worker -->|"Load and persist work"| Store
    Worker -->|"Submit request and read finalized verdict"| GenLayer["GenLayer StudioNet"]
    Worker -->|"Submit approved payout and verify receipt"| Vault
```

- The workspace obtains a one-use sign-in challenge and verifies the wallet's Stellar network before requesting a signature. For changes to funds or policy, the backend prepares transaction XDR, the wallet signs it, and the workspace submits the signed envelope for confirmation. [Wallet integration](src/lib/wallet.ts) · [Workspace operation flow](src/components/signed-in-workspace.tsx)
- The Next.js route forwards relative `/api` GET and POST requests to `BACKEND_URL`. It preserves the original request origin, agent authorization header, and owner session cookies. The browser receives owner session cookies on the same origin as the workspace. [Proxy implementation](src/app/api/%5B...path%5D/route.ts)
- The backend persists and processes payment requests. It checks the finalized GenLayer verdict before its executor signs a payout. The Soroban vault enforces spending authority and limits, and the backend verifies the resulting Stellar transfer before reporting settlement. [Backend and agent API](https://github.com/Stellar-Policy-Pay/backend) · [Soroban vault and GenLayer reviewer](https://github.com/Stellar-Policy-Pay/contracts)

## Integrate an agent

Use the hosted app origin as the REST base URL. Set `SPP_AGENT_API_KEY` in the agent's environment to the key issued from its vault. Use this command to verify the key and list recent requests for that vault.

```sh
SPP_BASE_URL=https://stellar-policy-pay.vercel.app

curl --fail-with-body --silent --show-error \
  -H "Authorization: Bearer ${SPP_AGENT_API_KEY}" \
  "${SPP_BASE_URL}/api/v1/payments"
```

| Method | Route | Use |
| --- | --- | --- |
| `POST` | `/api/v1/payments` | Submit a recipient, decimal amount, service, purpose, and idempotency key. Add evidence to support the purchase. |
| `GET` | `/api/v1/payments/:id` | Check an individual request for its decision and settlement receipt. |
| `GET` | `/api/v1/payments` | List recent requests for the vault associated with the credential. |

Keep the original request body and idempotency key together when retrying. For an MCP host, use the same vault key with `AGENTPAY_API_KEY` and set `AGENTPAY_BASE_URL` to the app origin. The backend packages the stdio MCP server. [Integration walkthrough and examples](https://stellar-policy-pay.vercel.app/docs) · [Backend source and setup](https://github.com/Stellar-Policy-Pay/backend)

## Run locally

Use Node.js 22.20 or newer. Clone `contracts`, `backend`, and `frontend` into sibling directories. Start the backend on `http://127.0.0.1:4000` and set its `SPP_APP_ORIGIN=http://localhost:3000`. The backend guide covers MongoDB, the Stellar Testnet executor, the uploaded vault WASM, and the GenLayer reviewer. [Backend setup](https://github.com/Stellar-Policy-Pay/backend#local-setup)

Run these commands from the frontend directory.

```sh
cp .env.example .env.local
npm ci
npm run dev
```

Set `BACKEND_URL` in `.env.local` if your backend uses another origin. Open `http://localhost:3000/workspace`. For a connectivity check, run this in a second terminal. A healthy response includes `"success":true` and `"network":"stellar:testnet"`.

```sh
curl --fail-with-body --silent --show-error http://localhost:3000/api/config
```

Use the same frontend origin in your browser and in `SPP_APP_ORIGIN`, including scheme, host, and port. For a Vercel deployment, set `BACKEND_URL` in the frontend's environment to the hosted backend URL and set the backend's `SPP_APP_ORIGIN` to the public frontend origin. Verify the deployed `/api/config` before testing a wallet sign-in. [Example environment](.env.example) · [Hosted network configuration](https://stellar-policy-pay.vercel.app/api/config)

For per-client rate limits through the Vercel frontend, set the server-only `BACKEND_PROXY_TOKEN` to the same 32–128 character base64url secret as `SPP_FRONTEND_PROXY_TOKEN` on the HTTPS backend. Leave it unset for local development.

### How to run the local Full Orbit checks

Install dependencies and the Playwright Chromium browser, then run the workspace demo against local fixtures.

```sh
npm run test:e2e -- tests/e2e/workspace.spec.ts tests/e2e/bridge.spec.ts
```

For the interactive workspace with configured services, use `npm run dev` and open `http://localhost:3000/workspace`. Set `NEXT_PUBLIC_SPP_CCTP_PAYMASTERS` to a JSON map of CCTP domains to public EVM paymaster URLs when testing compatible wallets. Keep the app’s WebAuthn origin stable across registration and sign-in. [Backend configuration](https://github.com/Stellar-Policy-Pay/backend)

## Routes

| Route | What it does |
| --- | --- |
| `/` | Interactive walkthrough from vault creation to a settled payment. [Design brief](docs/design-brief.md) |
| `/workspace` | Wallet sign-in, vault administration, agent credentials, and payment evidence. |
| `/docs` | Owner setup, architecture, REST and MCP examples, and deployment evidence. |
| `/api/*` | Server-side proxy for the payment API and wallet session. |

## Verify the frontend

```sh
npm run typecheck
npm run test:coverage
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright starts the app locally by default and uses wallet and API fixtures. It checks stage navigation on desktop and mobile, wallet sign-in, per-vault controls, recovery after an interrupted confirmation, and payment evidence. Use the hosted receipt to verify the on-chain transfer separately. [Browser tests](tests/e2e) · [CI workflow](.github/workflows/checks.yml)

The hosted run created and funded a Soroban vault, received a GenLayer approval, and transferred 0.01 Circle Testnet USDC to the intended recipient on ledger 5977074. An out-of-policy request was rejected, and retrying the approved request returned the original receipt. [Stellar transfer](https://stellar.expert/explorer/testnet/tx/4656e117e325f5cf1c5bcc7669af477182f8707533ed225b8916b42eac254013) · [Horizon operation](https://horizon-testnet.stellar.org/transactions/4656e117e325f5cf1c5bcc7669af477182f8707533ed225b8916b42eac254013/operations) · [Hosted run record](https://github.com/Stellar-Policy-Pay/backend/blob/main/docs/deployments/hosted-testnet.json)

## Changes since the previous commit

- **Documentation update.** Added `/docs` and navigation from the landing page and workspace. Expanded this README with setup, integration, architecture, and receipt verification. [Changes since the previous frontend commit](https://github.com/Stellar-Policy-Pay/frontend/compare/5824b0b9b1b975799e6b53572d5654a58c427bda...main)
- **Previous frontend commit.** Stage navigation waits for the dial to initialize, including when the browser requests reduced motion. [`5824b0b`](https://github.com/Stellar-Policy-Pay/frontend/commit/5824b0b9b1b975799e6b53572d5654a58c427bda)
- **Earlier frontend changes.** Added the interactive landing page and moved the vault UI to `/workspace`, improved responsive stage navigation, and linked the confirmed payment from the landing page. [Dashboard-to-landing comparison](https://github.com/Stellar-Policy-Pay/frontend/compare/f947f1b72b09b83f9a5df20d9e30d1976073c943...5824b0b9b1b975799e6b53572d5654a58c427bda)

[MIT license](LICENSE)
