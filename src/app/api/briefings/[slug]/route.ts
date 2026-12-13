import { NextRequest, NextResponse } from "next/server";
import { queryBriefingBySlug } from "@/lib/queries/briefings";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json({ error: "Invalid briefing slug" }, { status: 400 });
  }

  try {
    const result = await queryBriefingBySlug(slug);
    if (!result.briefing) {
      return NextResponse.json({ error: "Briefing not found" }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load briefing";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
