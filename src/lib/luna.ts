export const MODEL = 'gpt-6-luna';
export function usageCost(usage: Record<string, any>) {
  const input_tokens = Number(usage.input_tokens || 0),
    output_tokens = Number(usage.output_tokens || 0);
  const cached = Number(usage.input_tokens_details?.cached_tokens || 0);
  const estimated_cost_usd =
    ((input_tokens - cached) * Number(process.env.OPENAI_INPUT_USD_PER_MILLION || 0.1) +
      cached * 0.01 +
      output_tokens * Number(process.env.OPENAI_OUTPUT_USD_PER_MILLION || 0.5)) /
    1e6;
  return { input_tokens, output_tokens, estimated_cost_usd };
}
