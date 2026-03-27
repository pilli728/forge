/**
 * Realistic repo file fixtures for testing the analyzer.
 * These represent actual Next.js + Supabase + Stripe projects
 * that vibe coders would build.
 */

export const nextjsSupabaseStripeRepo = {
  "package.json": JSON.stringify(
    {
      name: "my-saas-app",
      version: "0.1.0",
      private: true,
      scripts: {
        dev: "next dev",
        build: "next build",
        start: "next start",
      },
      dependencies: {
        next: "14.2.3",
        react: "^18",
        "react-dom": "^18",
        "@supabase/supabase-js": "^2.43.0",
        "@supabase/ssr": "^0.3.0",
        stripe: "^15.0.0",
        "@stripe/stripe-js": "^3.0.0",
        resend: "^3.2.0",
      },
      devDependencies: {
        typescript: "^5",
        "@types/react": "^18",
        tailwindcss: "^3.4.1",
      },
    },
    null,
    2
  ),

  "src/app/layout.tsx": `import { Inter } from 'next/font/google'
import './globals.css'

const inter = Inter({ subsets: ['latin'] })

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={inter.className}>{children}</body>
    </html>
  )
}`,

  "src/lib/supabase.ts": `import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export const supabase = createClient(supabaseUrl, supabaseAnonKey)`,

  "src/lib/supabase-server.ts": `import { createClient } from '@supabase/supabase-js'

export function createServiceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )
}`,

  "src/lib/stripe.ts": `import Stripe from 'stripe'

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-04-10',
})`,

  "src/app/api/webhook/route.ts": `import { stripe } from '@/lib/stripe'

export async function POST(request: Request) {
  const body = await request.text()
  const sig = request.headers.get('stripe-signature')!
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET!

  const event = stripe.webhooks.constructEvent(body, sig, webhookSecret)
  return new Response('ok')
}`,

  "src/app/api/send/route.ts": `import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY!)

export async function POST() {
  const data = await resend.emails.send({
    from: 'onboarding@resend.dev',
    to: ['user@example.com'],
    subject: 'Hello',
    html: '<p>Hello world</p>',
  })
  return Response.json(data)
}`,

  ".env.example": `NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
STRIPE_SECRET_KEY=
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=
STRIPE_WEBHOOK_SECRET=
RESEND_API_KEY=
DATABASE_URL=`,

  "next.config.mjs": `/** @type {import('next').NextConfig} */
const nextConfig = {}
export default nextConfig`,
};

export const nextjsOnlyRepo = {
  "package.json": JSON.stringify(
    {
      name: "my-landing-page",
      version: "0.1.0",
      private: true,
      dependencies: {
        next: "14.2.3",
        react: "^18",
        "react-dom": "^18",
      },
      devDependencies: {
        typescript: "^5",
      },
    },
    null,
    2
  ),
  "src/app/page.tsx": `export default function Home() {
  return <h1>Hello World</h1>
}`,
};

export const pythonRepo = {
  "requirements.txt": `flask==3.0.0
sqlalchemy==2.0.25
stripe==8.0.0`,
  "app.py": `import os
from flask import Flask

app = Flask(__name__)
DATABASE_URL = os.environ["DATABASE_URL"]
STRIPE_SECRET = os.environ.get("STRIPE_SECRET_KEY")`,
};

export const nextjsNeonClerkRepo = {
  "package.json": JSON.stringify(
    {
      name: "my-clerk-app",
      version: "0.1.0",
      dependencies: {
        next: "15.0.0",
        react: "^19",
        "@clerk/nextjs": "^5.0.0",
        "@neondatabase/serverless": "^0.9.0",
        drizzle: "^0.1.0",
      },
    },
    null,
    2
  ),
  "src/app/layout.tsx": `import { ClerkProvider } from '@clerk/nextjs'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html><body>{children}</body></html>
    </ClerkProvider>
  )
}`,
  "drizzle.config.ts": `import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  driver: 'pg',
  dbCredentials: {
    connectionString: process.env.DATABASE_URL!,
  },
})`,
  ".env.example": `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=
CLERK_SECRET_KEY=
DATABASE_URL=`,
};

export const emptyRepo = {};
