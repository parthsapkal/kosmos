import { NextRequest, NextResponse } from "next/server";
import {
  BriefingQueryParamsSchema,
  queryBriefings,
} from "@/lib/queries/briefings";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const rawParams: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (value !== "") {
      rawParams[key] = value;
    }
  }

  const parsed = BriefingQueryParamsSchema.safeParse(rawParams);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid query parameters",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
      { status: 400 }
    );
  }

  try {
    const result = await queryBriefings(parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load briefings";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
