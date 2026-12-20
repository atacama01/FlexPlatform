import type { Session, User } from '@supabase/supabase-js'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { supabase } from '../lib/supabase'

interface SellerProfile {
  id: string
  full_name: string | null
  is_seller: boolean
  role: 'super_admin' | 'seller' | 'buyer'
  store_id: string | null
}

interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: SellerProfile | null
  isSeller: boolean
  isSuperAdmin: boolean
  loading: boolean
  signIn: (email: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<SellerProfile | null>(null)
  const [profileUserId, setProfileUserId] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [profileLoading, setProfileLoading] = useState(false)

  useEffect(() => {
    let active = true

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setAuthLoading(false)
    })

    const { data: subscription } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession)
        setAuthLoading(false)
      },
    )

    return () => {
      active = false
      subscription.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const userId = session?.user?.id
    if (!userId) {
      setProfile(null)
      setProfileUserId(null)
      setProfileLoading(false)
      return
    }

    let active = true
    setProfileLoading(true)

    void supabase
      .from('profiles')
      .select('id, full_name, is_seller, role, store_id')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          setProfile(null)
        } else {
          setProfile((data as SellerProfile | null) ?? null)
        }
        setProfileUserId(userId)
        setProfileLoading(false)
      })

    return () => {
      active = false
    }
  }, [session?.user?.id])

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })
    if (!error) return null
    if (error.message.toLowerCase().includes('invalid login credentials')) {
      return 'Incorrect email or password.'
    }
    if (error.message.toLowerCase().includes('email not confirmed')) {
      return 'This account has not been confirmed. Confirm it in Supabase first.'
    }
    return error.message
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setProfile(null)
    setProfileUserId(null)
  }, [])

  const profilePending =
    Boolean(session?.user) &&
    (profileLoading || profileUserId !== session?.user?.id)
  const loading = authLoading || profilePending

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        isSeller: Boolean(profile?.is_seller || profile?.role === 'super_admin'),
        isSuperAdmin: profile?.role === 'super_admin',
        loading,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
