import { createClient } from '@/lib/supabase/server'
import { normalizeAppOrigin } from '@/lib/url/origin'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const canonicalOrigin = normalizeAppOrigin(origin)
  const code = searchParams.get('code')

  if (process.env.NODE_ENV !== 'production') {
    console.log('OAuth callback reached: yes')
    console.log('code present:', Boolean(code))
    console.log('provider: github')
    console.log('redirect destination:', new URL('/dashboard', canonicalOrigin).toString())
  }

  if (!code) {
    const loginUrl = new URL('/login', canonicalOrigin)
    loginUrl.searchParams.set('error', 'auth_failed')
    if (process.env.NODE_ENV !== 'production') {
      console.log('code exchange: failure')
    }
    return NextResponse.redirect(loginUrl)
  }

  try {
    const supabase = await createClient()
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)

    if (process.env.NODE_ENV !== 'production') {
      console.log('code exchange: ', error ? 'failure' : 'success')
      console.log('user present:', Boolean(data?.session?.user))
      console.log('provider token present:', Boolean(data?.session?.provider_token))
    }

    if (error || !data.session || !data.session.user || !data.session.provider_token) {
      const loginUrl = new URL('/login', canonicalOrigin)
      loginUrl.searchParams.set('error', 'auth_failed')
      return NextResponse.redirect(loginUrl)
    }

    return NextResponse.redirect(new URL('/dashboard', canonicalOrigin))
  } catch {
    const loginUrl = new URL('/login', canonicalOrigin)
    loginUrl.searchParams.set('error', 'auth_failed')
    if (process.env.NODE_ENV !== 'production') {
      console.log('code exchange: failure')
    }
    return NextResponse.redirect(loginUrl)
  }
}
