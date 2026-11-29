const explorer = "https://stellar.expert/explorer/testnet";
const horizon = "https://horizon-testnet.stellar.org";

export const organization = "https://github.com/Stellar-Policy-Pay";
export const evidence = {
  ledger: 5977074,
  paidAt: "2026-11-28 23:36:55 UTC",
  funding: "0f7cd3bfac6b23c7f37aad2af103034960e4d0337ddba024e4a742e7ba9f1ae1",
  setup: "da478f67233cb1bb9911378d44bbd88148706cba2277ff139489548cb84e57b3",
  payout: "4656e117e325f5cf1c5bcc7669af477182f8707533ed225b8916b42eac254013",
  vault: "CBR2JT2TBCPKKP6KSH6AGFXDDG4L2IG3AD3MHZ2FTEWQDV6D4D7SS6FQ",
  recipient: "GBEDYAIRWCFSCTQZGFXS56BJEKJRJPUP6P3BYC3PJ7WUQ2RKVJM4AOH7",
  issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
  usdc: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
  wasm: "008fe4db6e979fa828b6aee17a0f50163f0b7fe51f7b79d5ed4354dc6527441b",
  upload: "f358e2887766e90759fc7f697cde90f4864a6582e5a4671512892a8ae13e5489",
  reviewer: "0xdaE11F3080Cd0491ED97a19538011a32983392ea",
  review: "0xad9a16b5801d29d575a1ccf6a57ae19d4db65f2aca059ca378aae38ebc4d68b6",
  request: "0x84f3d6020445b92c82d6407bc6622705d0d1e0e03a48fcaa33c71d08853da7a9",
  record: organization + "/backend/blob/main/docs/deployments/hosted-testnet.json",
  deployments: organization + "/backend/blob/main/docs/deployments/testnet.json",
} as const;

export const stellarTransaction = (hash: string) => explorer + "/tx/" + hash;
export const stellarContract = (address: string) => explorer + "/contract/" + address;
export const stellarOperations = (hash: string) => horizon + "/transactions/" + hash + "/operations";
