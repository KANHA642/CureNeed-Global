// Unicode mode consumes valid pairs as one code point. Only lone surrogates match.
export function hasUnpairedSurrogate(value: unknown): boolean {
  return typeof value === 'string' && /\p{Cs}/u.test(value);
}

// Called after structural validation (at most 5,000 UTF-16 code units).
// Look for a single potentially readable code point. Never rewrite stored text.
const contentCharacter = /[^\p{White_Space}\p{Cc}\p{Cf}\p{Cs}\p{Default_Ignorable_Code_Point}]/u;

export function hasEnquiryContent(description: string): boolean {
  return contentCharacter.test(description);
}
