type WalletError = { message: string } | undefined;

function walletError(error: WalletError) {
  if (error) throw new Error(error.message);
}

async function extension() {
  const sdk = await import("@stellar/varial-sdk");
  const result = await sdk.isConnected();
  walletError(result.error);
  if (!result.isConnected) throw new Error("Install or enable Varial or Freighter to connect your Stellar wallet.");
  return sdk;
}

async function checkNetwork(sdk: Awaited<ReturnType<typeof extension>>, passphrase: string) {
  const network = await sdk.getNetwork();
  walletError(network.error);
  if (network.networkPassphrase !== passphrase) throw new Error("Switch your wallet to Stellar Testnet and try again.");
}

export async function connectWallet(networkPassphrase: string) {
  const sdk = await extension();
  const account = await sdk.requestAccess();
  walletError(account.error);
  if (!account.address) throw new Error("Choose a Stellar account and approve the connection in your wallet.");
  await checkNetwork(sdk, networkPassphrase);
  return account.address;
}

export async function signLogin(message: string, address: string, networkPassphrase: string) {
  const { signMessage } = await import("@stellar/varial-sdk");
  const result = await signMessage(message, { address, networkPassphrase });
  walletError(result.error);
  if (!result.signedMessage || result.signerAddress !== address) {
    throw new Error("Approve the sign-in message with the connected account.");
  }
  return typeof result.signedMessage === "string" ? result.signedMessage : result.signedMessage.toString("base64");
}

export async function signOwnerTransaction(xdr: string, address: string, networkPassphrase: string) {
  const sdk = await extension();
  const [account] = await Promise.all([sdk.getAddress(), checkNetwork(sdk, networkPassphrase)]);
  walletError(account.error);
  if (account.address !== address) throw new Error("Select your signed-in account in your wallet and try again.");
  const result = await sdk.signTransaction(xdr, { address, networkPassphrase });
  walletError(result.error);
  if (!result.signedTxXdr || result.signerAddress !== address) {
    throw new Error("Approve the transaction with your signed-in account.");
  }
  return result.signedTxXdr;
}
