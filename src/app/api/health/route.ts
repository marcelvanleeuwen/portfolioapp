// Health check for Flux Orbit. Does not reveal any portfolio data.
export function GET() {
  return Response.json({ status: "ok" });
}
