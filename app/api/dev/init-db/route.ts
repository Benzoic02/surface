import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Development-only endpoint to check and initialize the database schema.
 * Reads the migration SQL from the supabase/migrations directory.
 * Only accessible in development environments.
 */
export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not available in production" }, { status: 403 });
  }

  try {
    const supabase = await createClient();

    // Check if tables exist
    const { error: prError } = await supabase.from("pull_requests").select("id").limit(1);

    const tablesExist =
      !prError || (prError.code !== "PGRST205" && prError.code !== "42P01");

    if (tablesExist) {
      return NextResponse.json({
        status: "success",
        message: "Database tables already exist",
        tables_ready: true,
      });
    }

    // Tables don't exist - read the migration file for instructions
    const migrationPath = join(
      process.cwd(),
      "supabase/migrations/20260826_000001_surface_persistence_layer.sql",
    );

    let migrationSQL = "";
    try {
      migrationSQL = readFileSync(migrationPath, "utf-8");
    } catch {
      migrationSQL = "Could not read migration file";
    }

    return NextResponse.json(
      {
        status: "tables_missing",
        message:
          "Database tables do not exist. Please run the migration SQL in the Supabase dashboard.",
        instructions:
          "Go to https://app.supabase.com/project/mzijccykcubetaeqlvil/sql, paste the SQL below, and execute it.",
        migration_sql: migrationSQL,
        tables_ready: false,
      },
      { status: 200 },
    );
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        message: error instanceof Error ? error.message : "Unknown error",
        tables_ready: false,
      },
      { status: 500 },
    );
  }
}
