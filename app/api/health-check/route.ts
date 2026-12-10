import { NextResponse } from "next/server";
import { loadSnapshot, runHealthCheck, validate } from "@/lib/health";

/** POST { teams, rosterSpots, players: [{ name, il? }] } -> the Health Check, scored by the analyst engine. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Send JSON." }, { status: 400 });
  }
  const parsed = validate(body);
  if (typeof parsed === "string") return NextResponse.json({ ok: false, error: parsed }, { status: 400 });
  let snapshot;
  try {
    snapshot = await loadSnapshot();
  } catch {
    return NextResponse.json({ ok: false, error: "The player data could not be loaded. Try again in a minute." }, { status: 503 });
  }
  const result = runHealthCheck(parsed, snapshot);
  return NextResponse.json(result, { status: result.ok || "names" in result ? 200 : 400 });
}
