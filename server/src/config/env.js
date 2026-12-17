import dotenv from 'dotenv'
import { z } from 'zod'

dotenv.config({ quiet: true })
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.url().default('http://127.0.0.1:5173'),
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\/.+/).default('mongodb://127.0.0.1:27017/pulseapi'),
  ALLOW_LOCAL_DEMO: z.enum(['true', 'false']).default('false'),
  GEMINI_API_KEY: z.string().trim().optional(),
  GEMINI_MODEL: z.string().trim().optional().transform(value => value || 'gemini-3.1-flash-lite')
})

const result = schema.safeParse(process.env)
if (!result.success) throw new Error('Invalid settings: ' + result.error.issues.map(i => i.path[0]).join(', '))
export const env = result.data
export const demoEnabled = env.NODE_ENV === 'development' && env.ALLOW_LOCAL_DEMO === 'true'
