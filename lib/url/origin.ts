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
