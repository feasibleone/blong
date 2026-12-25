/**
 * Concrete message/result vocabulary for the EIP demo patterns (`@@D-1469`).
 *
 * The patterns forward arbitrary JSON-shaped payloads; this open record is the
 * concrete contract the generated handler schemas describe instead of `unknown`.
 */
export type EipScalar = string | number | boolean | null;
export type EipRecord = {[key: string]: EipScalar | EipScalar[]};
export type EipValue = EipScalar | EipScalar[] | EipRecord | EipRecord[];
export type EipMessage = {[key: string]: EipValue};
export type EipResult = EipValue | EipMessage;
