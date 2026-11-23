import { createBrowserClient } from '@supabase/ssr'

export function getBrowserSupabaseConfigurationError(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim()
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim()

  if (!url) {
    return 'Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, then restart the app.'
  }

  if (!publishableKey) {
    return 'Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, then restart the app.'
  }

  try {
    const parsedUrl = new URL(url)
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('Unsupported protocol')
    }
  } catch {
    return 'NEXT_PUBLIC_SUPABASE_URL must be a valid HTTP or HTTPS URL.'
  }

  return null
}

export function createClient() {
  const configurationError = getBrowserSupabaseConfigurationError()
  if (configurationError) {
    throw new Error(configurationError)
  }

  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!.trim(),
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!.trim()
  )
}
