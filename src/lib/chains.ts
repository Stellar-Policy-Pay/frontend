export type DestinationFamily = "evm" | "solana" | "sui" | "aptos" | "starknet";

export type CctpChain = { domain: number; slug: string; label: string; family: DestinationFamily };

export const CCTP_CHAINS: readonly CctpChain[] = [
  { domain: 0, slug: "ethereum-sepolia", label: "Ethereum Sepolia", family: "evm" },
  { domain: 1, slug: "avalanche-fuji", label: "Avalanche Fuji", family: "evm" },
  { domain: 2, slug: "op-sepolia", label: "OP Sepolia", family: "evm" },
  { domain: 3, slug: "arbitrum-sepolia", label: "Arbitrum Sepolia", family: "evm" },
  { domain: 5, slug: "solana-devnet", label: "Solana Devnet", family: "solana" },
  { domain: 6, slug: "base-sepolia", label: "Base Sepolia", family: "evm" },
  { domain: 7, slug: "polygon-amoy", label: "Polygon PoS Amoy", family: "evm" },
  { domain: 8, slug: "sui-testnet", label: "Sui Testnet", family: "sui" },
  { domain: 9, slug: "aptos-testnet", label: "Aptos Testnet", family: "aptos" },
  { domain: 10, slug: "unichain-sepolia", label: "Unichain Sepolia", family: "evm" },
  { domain: 11, slug: "linea-sepolia", label: "Linea Sepolia", family: "evm" },
  { domain: 12, slug: "codex-testnet", label: "Codex Testnet", family: "evm" },
  { domain: 13, slug: "sonic-testnet", label: "Sonic Testnet", family: "evm" },
  { domain: 14, slug: "world-chain-sepolia", label: "World Chain Sepolia", family: "evm" },
  { domain: 15, slug: "monad-testnet", label: "Monad Testnet", family: "evm" },
  { domain: 16, slug: "sei-testnet", label: "Sei Testnet", family: "evm" },
  { domain: 18, slug: "xdc-apothem", label: "XDC Apothem", family: "evm" },
  { domain: 19, slug: "hyperevm-testnet", label: "HyperEVM Testnet", family: "evm" },
  { domain: 21, slug: "ink-testnet", label: "Ink Testnet", family: "evm" },
  { domain: 22, slug: "plume-testnet", label: "Plume Testnet", family: "evm" },
  { domain: 25, slug: "starknet-sepolia", label: "Starknet Sepolia", family: "starknet" },
  { domain: 26, slug: "arc-testnet", label: "Arc Testnet", family: "evm" },
  { domain: 28, slug: "edge-testnet", label: "EDGE Testnet", family: "evm" },
  { domain: 29, slug: "injective-testnet", label: "Injective Testnet", family: "evm" },
  { domain: 30, slug: "morph-hoodi", label: "Morph Hoodi Testnet", family: "evm" },
  { domain: 31, slug: "pharos-atlantic", label: "Pharos Testnet", family: "evm" },
  { domain: 32, slug: "cronos-testnet", label: "Cronos Testnet", family: "evm" },
  { domain: 33, slug: "plasma-testnet", label: "Plasma Testnet", family: "evm" },
  { domain: 37, slug: "x-layer-testnet", label: "X Layer Testnet", family: "evm" },
];

const aliases: Record<string, string> = {
  ethereum: "ethereum-sepolia", sepolia: "ethereum-sepolia", avalanche: "avalanche-fuji", fuji: "avalanche-fuji",
  optimism: "op-sepolia", op: "op-sepolia", arbitrum: "arbitrum-sepolia", solana: "solana-devnet", base: "base-sepolia",
  polygon: "polygon-amoy", amoy: "polygon-amoy", sui: "sui-testnet", aptos: "aptos-testnet", unichain: "unichain-sepolia",
  linea: "linea-sepolia", sonic: "sonic-testnet", worldchain: "world-chain-sepolia", "world-chain": "world-chain-sepolia",
  monad: "monad-testnet", sei: "sei-testnet", xdc: "xdc-apothem", hyperevm: "hyperevm-testnet", ink: "ink-testnet",
  plume: "plume-testnet", starknet: "starknet-sepolia", arc: "arc-testnet", edge: "edge-testnet",
  injective: "injective-testnet", morph: "morph-hoodi", pharos: "pharos-atlantic", cronos: "cronos-testnet",
  plasma: "plasma-testnet", "x-layer": "x-layer-testnet",
};

export function resolveChain(selector: string): CctpChain | undefined {
  const trimmed = selector.trim().toLowerCase().replace(/[_\s]+/g, "-");
  if (/^\d+$/.test(trimmed)) return CCTP_CHAINS.find((chain) => chain.domain === Number(trimmed));
  const slug = aliases[trimmed] ?? trimmed;
  return CCTP_CHAINS.find((chain) => chain.slug === slug || chain.label.toLowerCase() === trimmed);
}

const addressPatterns: Record<DestinationFamily, RegExp> = {
  evm: /^0x[0-9a-fA-F]{40}$/,
  solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  sui: /^0x[0-9a-fA-F]{64}$/,
  aptos: /^0x[0-9a-fA-F]{1,64}$/,
  starknet: /^0x[0-9a-fA-F]{1,64}$/,
};

export function validDestinationAddress(family: DestinationFamily, address: string) {
  return addressPatterns[family].test(address.trim());
}

export function parseDestinationLine(line: string) {
  const separator = line.indexOf(":");
  if (separator <= 0 || separator === line.length - 1)
    throw new Error("Write each cross-chain destination as chain:address, for example base-sepolia:0x…");
  const chain = resolveChain(line.slice(0, separator));
  if (!chain) throw new Error(`Unknown CCTP chain "${line.slice(0, separator).trim()}". Choose a supported chain slug such as base-sepolia or ethereum-sepolia.`);
  const address = line.slice(separator + 1).trim();
  if (!validDestinationAddress(chain.family, address))
    throw new Error(`Enter a valid ${chain.label} address after ${chain.slug}:.`);
  return `${chain.slug}:${address}`;
}
