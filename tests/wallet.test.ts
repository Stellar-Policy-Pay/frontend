import { afterEach, describe, expect, it, vi } from "vitest";
import * as extension from "@stellar/varial-sdk";
import { connectWallet, signLogin, signOwnerTransaction } from "../src/lib/wallet";

vi.mock("@stellar/varial-sdk", () => ({
  isConnected: vi.fn(),
  requestAccess: vi.fn(),
  getNetwork: vi.fn(),
  getAddress: vi.fn(),
  signMessage: vi.fn(),
  signTransaction: vi.fn(),
}));

const address = "GBYBJXVCEQL5DYT5DNFFBUPBDE7EQLUCXZY47H75PZPK5SRYVETD73ZB";
const networkPassphrase = "Test SDF Network ; September 2015";
const network = { network: "TESTNET", networkPassphrase };

afterEach(() => vi.resetAllMocks());

describe("Stellar wallet owner actions", () => {
  it("returns the approved Testnet address and signs the unmodified SEP-53 challenge", async () => {
    const signature = Buffer.alloc(64, 7).toString("base64");
    vi.mocked(extension.isConnected).mockResolvedValue({ isConnected: true });
    vi.mocked(extension.requestAccess).mockResolvedValue({ address });
    vi.mocked(extension.getNetwork).mockResolvedValue(network);
    vi.mocked(extension.signMessage).mockResolvedValue({ signedMessage: signature, signerAddress: address });

    await expect(connectWallet(networkPassphrase)).resolves.toBe(address);
    await expect(signLogin("AgentPay\nNonce: 123", address, networkPassphrase)).resolves.toBe(signature);
    expect(extension.signMessage).toHaveBeenCalledWith("AgentPay\nNonce: 123", { address, networkPassphrase });
  });

  it("rejects mainnet before signing", async () => {
    vi.mocked(extension.isConnected).mockResolvedValue({ isConnected: true });
    vi.mocked(extension.requestAccess).mockResolvedValue({ address });
    vi.mocked(extension.getNetwork).mockResolvedValue({ network: "PUBLIC", networkPassphrase: "Public Global Stellar Network ; September 2015" });

    await expect(connectWallet(networkPassphrase)).rejects.toThrow("Switch your wallet to Stellar Testnet");
  });

  it("rechecks wallet account and network before accepting signed operation XDR", async () => {
    vi.mocked(extension.isConnected).mockResolvedValue({ isConnected: true });
    vi.mocked(extension.getNetwork).mockResolvedValue(network);
    vi.mocked(extension.getAddress).mockResolvedValue({ address });
    vi.mocked(extension.signTransaction).mockResolvedValue({ signedTxXdr: "signed", signerAddress: address });

    await expect(signOwnerTransaction("unsigned", address, networkPassphrase)).resolves.toBe("signed");
    expect(extension.signTransaction).toHaveBeenCalledWith("unsigned", { address, networkPassphrase });

    vi.mocked(extension.getAddress).mockResolvedValue({ address: "GOTHER" });
    await expect(signOwnerTransaction("unsigned", address, networkPassphrase)).rejects.toThrow("Select your signed-in account");
    expect(extension.signTransaction).toHaveBeenCalledTimes(1);
  });
});
