import { NextResponse } from "next/server";

export async function GET(_request?: Request) {
  const appName = process.env.GITHUB_APP_NAME;

  if (!appName) {
    return NextResponse.json({ error: "github_app_not_configured" }, { status: 503 });
  }

  return NextResponse.redirect(`https://github.com/apps/${appName}/installations/new`, { status: 302 });
}
