# Stellar Policy Pay dashboard

Manage separate USDC vaults for agents on Stellar Testnet. A Varial wallet, formerly Freighter, signs setup, funding, policy changes, and withdrawals. Each agent receives a separate API key. Payment history displays the GenLayer decision and the verified Stellar receipt.

The landing page at `/` explains the payment workflow. Wallet operations are at `/workspace`. See the [product design prompt](docs/design-brief.md) for the layout and motion.

[Open the hosted workspace](https://stellar-policy-pay.vercel.app/workspace). Connect a Stellar Testnet wallet with Testnet XLM and a Circle Testnet USDC trustline.

Start the sibling backend using its setup guide. Copy `.env.example` to `.env.local`, set `BACKEND_URL` to the backend origin, then run `npm ci` and `npm run dev`. The backend's `SPP_APP_ORIGIN` must match the dashboard's browser origin. For local development both examples use `http://localhost:3000` for the dashboard.

```sh
npm run typecheck
npm run test:coverage
npm run build
npx playwright install chromium
npm run test:e2e
```

The Playwright suite supplies external wallet and API fixtures so it can run without Testnet keys.
