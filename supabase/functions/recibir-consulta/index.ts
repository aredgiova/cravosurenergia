import { receive } from './handler.ts'

const config = {
  url: Deno.env.get('SUPABASE_URL')!,
  keys: Object.values<string>(JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}')),
  service: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
}
Deno.serve((request: Request) => receive(request, config))
