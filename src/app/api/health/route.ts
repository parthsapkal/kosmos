import { NextResponse } from "next/server";
import { isDatabaseConfigured } from "@/db";
import { getSupabaseClient } from "@/lib/supabase/client";

export async function GET() {
  const supabase = getSupabaseClient();
  let supabaseReachable = false;

  if (supabase) {
    try {
      const { error } = await supabase
        .from("sources")
        .select("id", { count: "exact", head: true });
      supabaseReachable = !error;
    } catch {
      supabaseReachable = false;
    }
  }

  return NextResponse.json({
    status: "ok",
    platform: "KOSMOS",
    phase: "1-foundation",
    supabaseConfigured: Boolean(supabase),
    supabaseReachable,
    databaseConfigured: isDatabaseConfigured(),
  });
}
