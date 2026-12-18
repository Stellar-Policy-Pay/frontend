export type DestinationFamily = "evm" | "solana" | "sui" | "aptos" | "starknet";

export type CctpChain = { domain: number; slug: string; label: string; family: DestinationFamily };

export type DestinationLike = { chain: string; address: string; label?: string; family?: string };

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

export const CCTP_EVM_CHAINS = CCTP_CHAINS.filter((chain) => chain.family === "evm");
export const CCTP_DESTINATION_LIMIT = 64;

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

const evmAddressPattern = addressPatterns.evm;

export function isBareEvmAddress(value: string) {
  return evmAddressPattern.test(value.trim());
}

export function validDestinationAddress(family: DestinationFamily, address: string) {
  return addressPatterns[family].test(address.trim());
}

export function parseDestinationLine(line: string) {
  const trimmed = line.trim();
  if (isBareEvmAddress(trimmed)) return trimmed;
  const separator = trimmed.indexOf(":");
  if (separator <= 0 || separator === trimmed.length - 1)
    throw new Error("Write each cross-chain destination as a bare 0x… EVM address or chain:address, for example base-sepolia:0x…");
  const chain = resolveChain(trimmed.slice(0, separator));
  if (!chain) throw new Error(`Unknown CCTP chain "${trimmed.slice(0, separator).trim()}". Choose a supported chain slug such as base-sepolia or ethereum-sepolia.`);
  const address = trimmed.slice(separator + 1).trim();
  if (!validDestinationAddress(chain.family, address))
    throw new Error(`Enter a valid ${chain.label} address after ${chain.slug}:.`);
  return `${chain.slug}:${address}`;
}

export function expandDestinationLines(lines: readonly string[]) {
  const expanded: Array<{ chain: CctpChain; address: string }> = [];
  for (const line of lines) {
    const normalized = parseDestinationLine(line);
    if (!normalized.includes(":")) {
      for (const chain of CCTP_EVM_CHAINS) expanded.push({ chain, address: normalized });
      continue;
    }
    const separator = normalized.indexOf(":");
    const chain = resolveChain(normalized.slice(0, separator))!;
    expanded.push({ chain, address: normalized.slice(separator + 1) });
  }
  return expanded;
}

export function destinationInputLines(destinations: readonly DestinationLike[]) {
  const evmSlugs = new Set(CCTP_EVM_CHAINS.map((chain) => chain.slug));
  const evm = destinations.filter((destination) => evmSlugs.has(destination.chain));
  const other = destinations.filter((destination) => !evmSlugs.has(destination.chain));
  const covered = new Set(evm.map((destination) => destination.chain));
  const addresses = new Set(evm.map((destination) => destination.address.toLowerCase()));
  if (covered.size === CCTP_EVM_CHAINS.length && addresses.size === 1 && evm[0]) {
    return [evm[0].address, ...other.map((destination) => `${destination.chain}:${destination.address}`)];
  }
  return destinations.map((destination) => `${destination.chain}:${destination.address}`);
}

export function destinationSummaries(destinations: readonly DestinationLike[]) {
  const lines = destinationInputLines(destinations);
  if (lines.length && isBareEvmAddress(lines[0]!)) {
    const evmSlugs = new Set(CCTP_EVM_CHAINS.map((chain) => chain.slug));
    return [
      { label: `All ${CCTP_EVM_CHAINS.length} CCTP EVM chains`, address: lines[0]! },
      ...destinations.filter((destination) => !evmSlugs.has(destination.chain))
        .map((destination) => ({ label: destination.label ?? destination.chain, address: destination.address })),
    ];
  }
  return destinations.map((destination) => ({ label: destination.label ?? destination.chain, address: destination.address }));
}
