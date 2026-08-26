# Analysis Provider Configuration

Surface's first analysis provider is a server-only native Gemini REST integration.

Required environment variable:

```text
GEMINI_API_KEY
```

Optional environment variable:

```text
GEMINI_MODEL=gemini-2.5-flash
```

The API key is read only by `lib/analysis/providers/gemini.ts`. It must not be prefixed with `NEXT_PUBLIC_`, committed to the repository, sent in request bodies from the browser, or included in logs and error responses.