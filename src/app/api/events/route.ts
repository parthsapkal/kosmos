import { NextRequest, NextResponse } from "next/server";
import {
  EventQueryParamsSchema,
  queryEvents,
  type EventRecordDto,
} from "@/lib/queries/events";

function toGeoJsonFeatureCollection(events: EventRecordDto[]) {
  const features = events
    .filter((evt) => evt.lat !== null && evt.lng !== null)
    .map((evt) => ({
      type: "Feature" as const,
      id: evt.id,
      geometry: {
        type: "Point" as const,
        coordinates: [evt.lng as number, evt.lat as number],
      },
      properties: {
        id: evt.id,
        title: evt.title,
        category: evt.category,
        epistemicStatus: evt.epistemicStatus,
        occurredAt: evt.occurredAt,
        locationName: evt.locationName,
        importanceScore: evt.importanceScore,
        importanceTier: evt.importanceTier,
        isSimulated: evt.isSimulated,
        primarySourceUrl: evt.sources[0]?.originalUrl ?? null,
        primarySourceName: evt.sources[0]?.sourceName ?? null,
      },
    }));

  return {
    type: "FeatureCollection" as const,
    features,
  };
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const rawParams: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (value !== "") {
      rawParams[key] = value;
    }
  }

  const parsed = EventQueryParamsSchema.safeParse(rawParams);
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
    const result = await queryEvents(parsed.data);

    if (searchParams.get("format") === "geojson") {
      return NextResponse.json({
        ...toGeoJsonFeatureCollection(result.events),
        meta: {
          total: result.total,
          supabaseConfigured: result.supabaseConfigured,
        },
      });
    }

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load events";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
