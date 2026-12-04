# Stellar Policy Pay design prompt

Design a responsive landing page and wallet workspace for Stellar Policy Pay. The audience is an agent builder or operations lead who needs to fund an AI agent, set a spending policy, and verify which requests moved USDC. Use the top-down lens ring from Aperture Row as the landing page’s primary interaction.

## Explain authority and payment outcomes

Give builders a direct path from the overview to the explanation of agent signing risk, the wallet setup, and the first verified receipt. Keep the narrative grounded in Stellar’s live payment tooling and the product’s Circle USDC Testnet run. [Why agent spending needs a policy](https://stellar-policy-pay.vercel.app/docs#why-policy) · [Verified payout](https://stellar-policy-pay.vercel.app/docs#verification)

In the workspace, use **Agent key** for the request credential and **Wallet signature** for owner approval. A review is a decision about the purchase. A Stellar receipt establishes that USDC moved. Surface pending confirmation and requests for evidence with the next action and the available chain links.

## Visual direction

Use a near-black canvas `#0b0c0e`, off-white text `#eef0f3`, muted gray, thin borders, and cobalt `#3d7bff` with lighter blue for focus and active controls. Set headings in uppercase Barlow Condensed, interface labels in Barlow Semi Condensed, and body copy in Inter. Carry the same type, aperture mark, and color palette into the workspace. Draw the static grain once.

## Landing page

- **Header.** Keep the brand and workspace link visible. Give the main navigation direct access to Workflow, Integrate, and GitHub. Shrink and blur the header behind the links after the page scrolls.
- **Lens ring.** Pin a top-down view of the upper arc. Draw the disc and grooves on one canvas on resize. On a second canvas, redraw only the visible knurling, ticks, and engraved terms while the ring turns. Place six mechanical plates on the dial for Soroban vaults, funding, on-chain controls, GenLayer review, Stellar settlement, and receipts. Each stage updates the left-hand headline, copy, index, and tags. Keep position controls available with a mouse, keyboard, and touch. Let the ring release into the rest of the page at either end.
- **Stage details.** A selected plate opens a right-side drawer with the stage’s actual inputs, authorization, and result. Keep the workspace link available inside it. Use native dialog focus and Escape handling, a small hover tilt on the plate, and a full-width drawer on narrow screens.
- **Payment controls.** Replace the servicing bench with a nine-blade iris that responds to scroll and hover. Explain the recipient allowlist, spending caps, policy expiry, and owner control alongside it.
- **Workflow index.** Replace the camera catalog with six compact stage rows. Each row opens its corresponding drawer.
- **Integration.** Link to the wallet workspace, the REST and MCP setup, and a confirmed Testnet transaction. End with a large typographic Stellar Policy Pay wordmark.

## Wallet workspace

Make the wallet, selected agent vault, available USDC, and policy controls easy to locate. Connect with a compatible Stellar wallet. Show the live vault balance and expose wallet-signed funding, withdrawals, and policy changes. Let the owner issue an agent key and inspect the GenLayer decision and Stellar receipt for a payment request.

Label the environment as Stellar Testnet. Use the real Circle Testnet USDC asset, finalized StudioNet decisions, and ledger receipts. When a vault has no payments, explain how to request the first one. Keep synthetic balances and placeholder receipts confined to automated tests.

Use a static ring layout for reduced-motion preferences. Keep the ring and iris idle when their positions stop changing. Check the drawer, wallet actions, and status messages on both phone and desktop widths.
