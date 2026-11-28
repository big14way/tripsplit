// Turns a typed trip request into the fields the agent needs, using Claude Haiku 5.5.
// The model only reads the request. Policy (free cancellation, no prepayment) is enforced in code, not here.
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";

export const TripRequest = z.object({
  city: z.string().nullable().describe("Destination city, or null if not stated"),
  country: z.string().nullable().describe("Destination country, or null if it cannot be told"),
  check_in: z.string().nullable().describe("Check-in date as YYYY-MM-DD, or null if not stated"),
  check_out: z.string().nullable().describe("Check-out date as YYYY-MM-DD, or null if it cannot be worked out"),
  travellers: z.number().int().nullable().describe("Number of people travelling, or null if not stated"),
  budget_per_person_usd: z.number().nullable().describe("Maximum each person will pay for the whole stay, in US dollars, or null if not stated"),
  missing: z.array(z.string()).describe("Plain names of required details the request left out: city, dates, travellers"),
  question: z.string().nullable().describe("One short question asking for the missing details, or null if nothing is missing"),
});

const SYSTEM = `You read a traveller's message for TripSplit, an agent that books one hotel room booking for a group and splits the cost between the travellers.

Extract only what the message says. The city, the dates and the number of travellers are required; the budget is optional. If a required detail is absent, leave it null, list it in "missing" and ask for it in "question". Never guess a city, a date or a head count.

Dates: work them out from today's date, which is given with the message. A stay of N nights checks out N days after check-in. If a date has no year, use the next time that date occurs.
Budget: report it per person for the whole stay. If the message gives a total for the group, divide by the number of travellers. If it gives a nightly figure, multiply by the nights. Amounts are in US dollars unless another currency is named; if another currency is named, leave the budget null and mention it in "question".`;

const client = new Anthropic();

export async function understand(message, today = new Date().toISOString().slice(0, 10)) {
  let response;
  try {
    response = await client.messages.parse({
      model: "claude-haiku-5-5",
      max_tokens: 4000,
      output_config: { effort: "low", format: zodOutputFormat(TripRequest) },
      system: SYSTEM,
      messages: [{ role: "user", content: `Today's date: ${today}\n\nTraveller's message:\n${message}` }],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new Error("The Anthropic API key was rejected");
    if (error instanceof Anthropic.RateLimitError) throw new Error("Rate limited by the Anthropic API; try again shortly");
    if (error instanceof Anthropic.APIError) throw new Error(`Anthropic API error ${error.status}: ${error.message}`);
    throw error;
  }
  if (response.stop_reason === "refusal") throw new Error("The model declined this request");
  if (response.stop_reason === "max_tokens" || !response.parsed_output) throw new Error("The model's answer was cut off or could not be read");
  return { trip: response.parsed_output, usage: response.usage };
}
