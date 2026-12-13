/** A token usage as the stats read it; compatible with the client's `TokenUsageInfo`. */
export interface TokenLike {
  input: number
  output: number
  reasoning: number
  cache: { read: number; write: number }
}

/** Zero usage, also the fallback for sessions the server reports none for. */
export const EMPTY_TOKENS: TokenLike = { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } }

/** The sum of two usages, field by field. */
export function addTokens(a: TokenLike, b: TokenLike): TokenLike {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    reasoning: a.reasoning + b.reasoning,
    cache: { read: a.cache.read + b.cache.read, write: a.cache.write + b.cache.write },
  }
}

/** The tokens a usage counts in total: input, output, reasoning, and both cache directions. */
export function totalTokens(tokens: TokenLike): number {
  return tokens.input + tokens.output + tokens.reasoning + tokens.cache.read + tokens.cache.write
}
