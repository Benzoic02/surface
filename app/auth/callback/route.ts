import { createClient } from '@/lib/supabase/server'
import { getAppOrigin } from '@/lib/url/origin'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const canonicalOrigin = getAppOrigin(origin)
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
    }

    if (error || !data.session?.user) {
      const loginUrl = new URL('/login', canonicalOrigin)
      loginUrl.searchParams.set('error', 'auth_failed')
      return NextResponse.redirect(loginUrl)
    }

    return NextResponse.redirect(new URL('/login?connect=github', canonicalOrigin))
  } catch (error) {
    console.error('Supabase OAuth code exchange failed', {
      error: error instanceof Error ? error.message : 'unknown_error',
    })
    const loginUrl = new URL('/login', canonicalOrigin)
    loginUrl.searchParams.set('error', 'auth_failed')
    return NextResponse.redirect(loginUrl)
  }
}
