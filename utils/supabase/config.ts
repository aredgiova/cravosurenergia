export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ''
export const configured = Boolean(supabaseUrl && supabaseKey)
export const cookieOptions = { secure: process.env.NODE_ENV === 'production' }
