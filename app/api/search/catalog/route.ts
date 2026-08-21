import { NextResponse } from "next/server";
import { getAuthenticatedSearchCatalog } from "@/lib/github/catalog";

export async function GET() {
  const result = await getAuthenticatedSearchCatalog();

  if (!result.ok) {
    return NextResponse.json(
      { error: "unauthorized" },
      { status: result.status },
    );
  }

  return NextResponse.json(result.catalog);
}
