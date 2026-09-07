export function normalizeAppOrigin(input: string | URL): string {
  const url = typeof input === "string" ? new URL(input) : new URL(input.toString());
  const hostname = url.hostname.toLowerCase();
  const normalizedHostname =
    hostname === "0.0.0.0" || hostname === "127.0.0.1" || hostname === "::" || hostname === "[::]"
      ? "localhost"
      : hostname;

  const port = url.port ? `:${url.port}` : "";
  return `${url.protocol}//${normalizedHostname}${port}`;
}

export function getAppOrigin(input: string | URL): string {
  const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL ?? process.env.NEXT_PUBLIC_SITE_URL;

  if (configuredOrigin) {
    return normalizeAppOrigin(configuredOrigin);
  }

  const normalizedOrigin = normalizeAppOrigin(input);
  const hostname = new URL(normalizedOrigin).hostname;

  if (process.env.NODE_ENV === "production" && hostname === "localhost") {
    return "https://surface.benzoicai.com";
  }

  return normalizedOrigin;
}
