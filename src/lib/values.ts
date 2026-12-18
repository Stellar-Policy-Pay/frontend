import type { PolicyInput } from "./api";
import { CCTP_DESTINATION_LIMIT, CCTP_EVM_CHAINS, expandDestinationLines, parseDestinationLine } from "./chains";

export type PolicyFields = Omit<PolicyInput, "recipients" | "destinations"> & { recipients: string; destinations?: string };

const decimal = /^(?:\d+(?:\.\d{1,7})?|\.\d{1,7})$/;
const stellarAddress = /^[GC][A-Z2-7]{55}$/;
const maxUnits = 9_223_372_036_854_775_807n;

export function amountUnits(value: string): bigint | null {
  const trimmed = value.trim();
  if (trimmed.length > 40 || !decimal.test(trimmed)) return null;
  const [integer, fraction = ""] = trimmed.split(".");
  return BigInt(`${integer}${fraction.padEnd(7, "0")}`);
}

export function positiveAmount(value: string, label = "amount") {
  const units = amountUnits(value);
  if (units === null || units <= 0n) throw new Error(`Enter a positive ${label} with up to 7 decimal places.`);
  if (units > maxUnits) throw new Error(`The ${label} exceeds Stellar’s USDC limit.`);
  return value.trim().replace(/^0+(?=\d)/, "").replace(/^\./, "0.");
}

export function formatAmount(value: string) {
  const [integer, fraction = ""] = value.split(".");
  return `${(integer || "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${fraction.replace(/0+$/, "").padEnd(2, "0")}`;
}

export function formatUnits(units: bigint) {
  const value = units < 0n ? 0n : units;
  const whole = value / 10_000_000n;
  const fraction = (value % 10_000_000n).toString().padStart(7, "0").replace(/0+$/, "");
  return formatAmount(fraction ? `${whole}.${fraction}` : String(whole));
}

export function shorten(value: string) {
  return value.length > 15 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value;
}

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unavailable" : dateFormat.format(date);
}

export function localDateTime(date: Date) {
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 19);
}

const reviewerWhitespace = /[\p{White_Space}\u001c-\u001f]/u;

export function makePolicy(fields: PolicyFields): PolicyInput {
  const text = Array.from(fields.mandate);
  const first = text.findIndex((character) => !reviewerWhitespace.test(character));
  if (first === -1) throw new Error("Enter a spending mandate.");
  let end = text.length;
  while (end > first + 1 && reviewerWhitespace.test(text[end - 1])) end--;
  const length = end - first;
  if (length < 8 || length > 4000) throw new Error("Use 8 to 4,000 characters for the spending mandate.");
  const mandate = text.slice(first, end).join("");
  const perPayment = positiveAmount(fields.perPayment, "per-payment limit");
  const daily = fields.daily === undefined ? undefined : positiveAmount(fields.daily, "daily limit");
  const weekly = positiveAmount(fields.weekly, "weekly limit");
  const lifetime = positiveAmount(fields.lifetime, "lifetime limit");
  if (amountUnits(perPayment)! > amountUnits(weekly)! || amountUnits(weekly)! > amountUnits(lifetime)!) {
    throw new Error("Set the per-payment limit at or below the weekly limit, and the weekly limit at or below the lifetime limit.");
  }
  if (daily !== undefined && (amountUnits(perPayment)! > amountUnits(daily)! || amountUnits(daily)! > amountUnits(weekly)!)) {
    throw new Error("Set the per-payment limit at or below the daily limit, and the daily limit at or below the weekly limit.");
  }
  const expiry = new Date(fields.validUntil);
  if (!(expiry.getTime() > Date.now())) throw new Error("Choose a future expiry.");
  const recipients = [...new Set(fields.recipients.split(/[\s,]+/).filter(Boolean))];
  if (recipients.length < 1 || recipients.length > 64) throw new Error("Enter between 1 and 64 allowed recipients.");
  if (recipients.some((address) => /^0x[\da-f]{40}$/i.test(address))) {
    throw new Error("EVM addresses cannot be policy recipients. Add the 0x… address under Cross-chain destinations to pay another chain.");
  }
  if (recipients.some((address) => !stellarAddress.test(address))) {
    throw new Error("Enter a valid Stellar G… or C… address for each Stellar recipient. Use Cross-chain destinations for other chains.");
  }
  const destinations = [...new Set((fields.destinations ?? "").split(/[\n\r,]+/).map((line) => line.trim()).filter(Boolean))];
  if (destinations.length > 64) throw new Error("Enter at most 64 cross-chain destinations.");
  const parsedDestinations = destinations.map(parseDestinationLine);
  const expandedCount = expandDestinationLines(parsedDestinations).length;
  if (expandedCount > CCTP_DESTINATION_LIMIT) {
    throw new Error(`This expands to ${expandedCount} CCTP destinations; the vault supports at most ${CCTP_DESTINATION_LIMIT}. One EVM address covers all ${CCTP_EVM_CHAINS.length} EVM CCTP chains.`);
  }
  return { mandate, perPayment, ...(daily === undefined ? {} : { daily }), weekly, lifetime, validUntil: expiry.toISOString(), recipients,
    ...(parsedDestinations.length ? { destinations: parsedDestinations } : {}) };
}
