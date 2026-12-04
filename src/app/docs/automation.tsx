import { evidence, organization } from "../../lib/testnet-evidence";
import { CodeExample } from "./code-example";

const nodeUsage = String.raw`curl -fSs -o pay-and-wait.mjs \
  https://stellar-policy-pay.vercel.app/examples/pay-and-wait.mjs &&
node pay-and-wait.mjs payment.json`;

const resumeUsage = String.raw`read -r -p 'Existing payment ID: ' SPP_PAYMENT_ID
node pay-and-wait.mjs --status "$SPP_PAYMENT_ID"`;

const mcpBuild = `git clone https://github.com/Stellar-Policy-Pay/backend.git stellar-policy-pay-backend
cd stellar-policy-pay-backend
npm ci
npm run build`;

const mcpConfig = `{
  "mcpServers": {
    "stellar-policy-pay": {
      "command": "node",
      "args": ["/absolute/path/to/stellar-policy-pay-backend/dist/mcp/server.js"],
      "env": {
        "AGENTPAY_BASE_URL": "https://stellar-policy-pay.vercel.app",
        "AGENTPAY_API_KEY": "<vault key>"
      }
    }
  }
}`;

export function Automation() {
  return <section className="guide-section" id="automation" aria-labelledby="automation-title">
    <h2 id="automation-title">Integrate an agent</h2>
    <p>Import the OpenAPI document into your HTTP tooling, or give your agent the plain-text guide. Supply the vault key through the tool’s secret configuration. Give each agent host its own vault credential and keep Stellar signing keys in the wallet or executor environment. Start with a purchase that the owner has authorized under the vault policy. <a href="/openapi.json">OpenAPI JSON</a> · <a href="/llms.txt">Plain-text agent guide</a></p>

    <h3>Run the Node example</h3>
    <p>Use Node.js 22.12 or newer. Set <code>SPP_AGENT_API_KEY</code> privately and use the saved <code>payment.json</code> from the REST walkthrough. The example submits that file once, prints the request ID, and checks status for up to five minutes. For a local deployment, set <code>SPP_BASE_URL</code> to the local frontend origin. <a href="/examples/pay-and-wait.mjs" download>Download the Node example</a> · <a href="#rest">Prepare payment.json</a></p>
    <CodeExample title="Run the Node example" text={nodeUsage} />
    <p>The script prints the latest record when it stops. Exit code <code>0</code> means settled with a Stellar hash. Code <code>1</code> covers client errors and terminal outcomes such as rejection. Code <code>2</code> covers outcomes that still need checking, including a polling timeout or <code>verification_failed</code>.</p>
    <p>Resume a pending request with its saved ID. If submission stopped before you obtained the ID, run the same saved file again. For <code>verification_failed</code>, reconcile any returned Stellar hash with the owner.</p>
    <CodeExample title="Resume payment polling" text={resumeUsage} />
  </section>;
}

export function McpIntegration() {
  return <section className="guide-section" id="mcp" aria-labelledby="mcp-title">
    <h2 id="mcp-title">Connect an MCP client</h2>
    <p>The MCP server runs as a local stdio process in your agent host and calls the hosted HTTPS API. Build the backend with Node.js 22.12 or newer. Use a separate host configuration and key for each vault. <a href={organization + "/backend#rest-and-mcp"}>Backend integration</a></p>
    <CodeExample title="Build the MCP server" text={mcpBuild} />
    <p>Add the server to your host’s configuration. Replace the path and supply the key privately using the host’s secret configuration. MCP uses <code>AGENTPAY_API_KEY</code> and <code>AGENTPAY_BASE_URL</code>.</p>
    <CodeExample title="MCP host configuration" text={mcpConfig} />
    <ol className="guide-steps">
      <li><strong>Submit.</strong> Call <code>agentpay_request_payment</code> with the fields from your saved <code>payment.json</code>. Save <code>structuredContent.data.id</code> with the original request.</li>
      <li><strong>Track.</strong> Call <code>agentpay_payment_status</code> with <code>{'{ "id": "' + evidence.request + '" }'}</code> using your own request ID. Poll until a terminal status and record the Stellar hash for a settled payment.</li>
      <li><strong>Review history.</strong> Call <code>agentpay_payment_history</code> with <code>{'{ "limit": 20 }'}</code> to read recent requests in the same vault. The limit defaults to 20 and ranges from 1 to 100.</li>
    </ol>
    <p>Tools return the result in <code>structuredContent</code> and a text JSON copy. A tool error sets <code>isError</code> and includes <code>error.code</code> and <code>error.message</code>. Use the same payload and key to recover an uncertain submission, and keep checking any recorded ID. <a href="#lifecycle">Status and retry guide</a></p>
  </section>;
}
