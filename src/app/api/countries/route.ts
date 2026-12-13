import { NextRequest, NextResponse } from "next/server";
import { queryCountriesWithCounts } from "@/lib/queries/events";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q")?.trim().toLowerCase() ?? "";

  try {
    const result = await queryCountriesWithCounts();
    const filtered = q
      ? result.countries.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.officialName.toLowerCase().includes(q) ||
            c.iso3.toLowerCase().includes(q)
        )
      : result.countries;

    return NextResponse.json({
      countries: filtered,
      total: filtered.length,
      supabaseConfigured: result.supabaseConfigured,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load countries";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
