export const memberPhones = new Set<string>();

export function isPosMember(phone = "") {
  return memberPhones.has(phone.replace(/[ .()-]/g, ""));
}
