import type { Metadata } from "next";
import { OperatorWorkspace } from "../../components/operator-workspace";

export const metadata: Metadata = { title: "Vault workspace · Stellar Policy Pay", referrer: "no-referrer" };

export default function Workspace() {
  return <OperatorWorkspace />;
}
