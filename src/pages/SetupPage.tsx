import { Alert } from '../components/ui/Alert'
import { StoreLogo } from '../components/brand/StoreLogo'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { AlertTriangleIcon, PackageIcon } from '../components/ui/icons'
import { brandName } from '../config/brand'

const steps = [
  {
    title: 'Create a Supabase project',
    body: 'Create a free project at supabase.com, then open Project Settings → API to copy the project URL and anon public key.',
  },
  {
    title: 'Add the browser environment',
    body: 'Copy .env.example to .env.local and fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Restart the dev server afterwards.',
  },
  {
    title: 'Apply the database migrations',
    body: 'Link the project with the Supabase CLI and run supabase db push. The migrations create the schema, policies, functions, and the 69 wilayas.',
  },
  {
    title: 'Create the seller account',
    body: 'Add a user in Supabase Authentication, then set public.profiles.is_seller = true for that user. There is no public registration.',
  },
  {
    title: 'Configure the order endpoint',
    body: 'Copy .dev.vars.example to .dev.vars and add the service-role key. This is only read by the Cloudflare Function and never by the browser.',
  },
]

export function SetupPage() {
  return (
    <div className="min-h-screen bg-ice px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <StoreLogo name={brandName} size="md" fallback="platform" />
            <span className="font-display text-xl font-semibold text-navy">
              {brandName}
            </span>
          </div>
          <ThemeToggle />
        </div>

        <div className="mt-10">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-accent">
            One step before the shop opens
          </p>
          <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight text-navy">
            Connect your Supabase project
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-7 text-steel">
            The application is built, but it does not have a database yet. Follow
            these steps once, then reload this page. Nothing here is sent anywhere
            until the environment variables are configured.
          </p>
        </div>

        <Alert tone="warning" title="The browser configuration is missing" className="mt-8">
          <p>
            <code className="rounded bg-paper/60 px-1.5 py-0.5 text-xs">
              VITE_SUPABASE_URL
            </code>{' '}
            and{' '}
            <code className="rounded bg-paper/60 px-1.5 py-0.5 text-xs">
              VITE_SUPABASE_ANON_KEY
            </code>{' '}
            must be available when the app starts.
          </p>
        </Alert>

        <ol className="mt-8 space-y-4">
          {steps.map((step, index) => (
            <li key={step.title} className="surface flex gap-4 p-5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-surface font-display text-sm font-semibold text-brand-contrast">
                {index + 1}
              </span>
              <div>
                <h2 className="font-display text-lg font-semibold text-navy">
                  {step.title}
                </h2>
                <p className="mt-1 text-sm leading-6 text-steel">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="surface mt-8 p-5">
          <div className="flex items-center gap-2 text-brand">
            <AlertTriangleIcon className="h-5 w-5" />
            <h2 className="font-display text-lg font-semibold text-navy">
              Security reminder
            </h2>
          </div>
          <p className="mt-2 text-sm leading-6 text-steel">
            Only the anon key belongs in the browser environment. The service-role
            key must stay in Cloudflare Pages Functions (or .dev.vars locally) and
            must never be committed or prefixed with VITE_.
          </p>
        </div>

        <div className="mt-8 flex items-center gap-2 text-xs text-steel">
          <PackageIcon className="h-4 w-4" />
          Full setup instructions are in README.md and the docs folder.
        </div>
      </div>
    </div>
  )
}
