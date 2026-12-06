import type { User } from '@supabase/supabase-js'

/** Admin = app_metadata.role "admin". Users cannot set app_metadata; the server checks it too. */
export function isSuperAdmin(user?: Pick<User, 'app_metadata'> | null) {
  return user?.app_metadata?.role === 'admin'
}
