import { currencyDefinition } from "../../../../shared";

export function toMajor(minor: number, currency: string): number {
  return minor / 10 ** currencyDefinition(currency).minorUnits;
}

export function toMinor(major: number, currency: string): number {
  return Math.round(major * 10 ** currencyDefinition(currency).minorUnits);
}
