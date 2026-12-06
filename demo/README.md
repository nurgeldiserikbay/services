# Local integrated demo (development only)

Requires Docker Desktop with Compose v2 and the four repositories cloned side by side, with this documentation repository named services. Run from services/demo:

    docker compose up

Open http://localhost:3000/kk or /ru. Search globally or online for Demo. Open http://localhost:3002 for the admin shell. Database and API are internal to the compose network; only loopback web ports are published. All identities are synthetic. No OTP provider, privileged session or mutation feature flags are enabled. This is a real catalog stack, not full marketplace acceptance or a public deployment.

Stop with docker compose down. Volumes persist. Use fresh checkouts without node_modules or .env files; never mount production credentials or use a real database. To rebuild from updated sources, stop the stack and remove only the demo work volumes (not external databases). The sample password is for the isolated demo network only.

Verification pending: first cold boot, catalog results, profile and offer navigation, admin shell, repeat startup. Next milestone: isolated interactive request/auth demo using approved fixture delivery, then staging TLS and provider configuration.

## Optional local account demo

Requires Node 22 and Docker Compose v2.24.4 or later. Use only disposable demo data; never use real contact information. Stop the catalog-only stack before switching modes.

    node init-auth-env.mjs
    docker compose --env-file .env.demo-auth -f compose.yaml -f compose.auth.yaml up -d

Open http://localhost:3000/kk/account/login. Choose registration, enter a synthetic address such as demo-first@example.test, accept both demo agreements, and request an email code. Read the latest code locally:

    docker compose --env-file .env.demo-auth -f compose.yaml -f compose.auth.yaml exec -T backend cat /tmp/services-demo-otp.json

Enter the code in the form. The code file is a local fixture, not an email provider. Sign out from the account page. Keep generated keys private; do not publish the demo port or mount real credentials. The web port belongs to the trusted ingress only. The default catalog-only configuration still has account flags disabled.

Stop with:

    docker compose --env-file .env.demo-auth -f compose.yaml -f compose.auth.yaml down

For a disposable reset, append -v (deletes local demo data). Do not regenerate keys while retaining sessions or encrypted contacts. This mode is not a production deployment and does not constitute approved legal terms or delivery integration.

## Full journey demo (seller and customer)

Covers the whole path in one stack: registration by email code, a professional profile, an online or in-person offer in a city, moderation, publication, public search, a guest request confirmed by a one-time code, and the seller accepting it. Requires Node 22, Docker Compose v2.24.4 or later, and the backend/frontend branches that add `OTP_DELIVERY_MODE`, profile moderation intake, in-person offers and `scripts/demo-moderation.ts`. Use only synthetic data. Stop other demo modes first.

    node init-journey-env.mjs
    docker compose --env-file .env.demo-journey -f compose.yaml -f compose.journey.yaml up -d db backend guest-bridge web ingress

Open http://localhost:3000/ru. The ingress signs account code requests and `guest-bridge` signs guest code requests between the web server and the backend, the same way the repositories' CI does. One-time codes for both accounts and guests are written to a local outbox, never sent anywhere. Read the latest one with:

    docker compose --env-file .env.demo-journey -f compose.yaml -f compose.journey.yaml exec -T backend tail -n 3 /demo-outbox/otp.jsonl

There is no admin login yet, so moderation decisions are made with a local script. It calls the same decision functions as the admin API (exact version and revision checks, case states, audit rows) on behalf of a dedicated demo operator, and refuses to run outside `NODE_ENV=development` with `SERVICES_LOCAL_DEMO=explicit-opt-in`:

    docker compose --env-file .env.demo-journey -f compose.yaml -f compose.journey.yaml exec -T -w /work backend npx tsx scripts/demo-moderation.ts list
    docker compose --env-file .env.demo-journey -f compose.yaml -f compose.journey.yaml exec -T -w /work backend npx tsx scripts/demo-moderation.ts approve <case_id>

Suggested walk-through:

1. `/ru/account/login`: register `demo-seller@example.test`, enter the code from the outbox.
2. `/ru/account/profiles`: create a profile, fill in the title (3+ characters) and description (20+), create an offer and choose "С выездом к клиенту" and a city.
3. Open the offer list, submit the offer for moderation, approve it with the script, publish it.
4. Open the profile preview, submit the profile for moderation, approve it with the script, publish it.
5. In a private window, search for the offer with the city filter, open it, leave a request as a guest with `demo-guest@example.test` and the code from the outbox.
6. Back as the seller, open `/ru/seller/requests` and accept the request.

Companies (needs the `feat/companies` backend and frontend branches):

7. Register `demo-owner@example.test`, open `/ru/account/organizations`, create a company, send it for verification and approve the case with the script. The company page becomes public.
8. On the company's Team page, paste the seller's public page link and invite them.
9. As the seller, open `/ru/account/affiliations`, accept, and choose which fields of the page this company may show.
10. As the owner, choose among those fields on the Team page and add a role. The card appears on the public company page, with a link to the seller's personal page.

Account codes can be re-requested only after a short cooldown; wait about a minute between two sign-ins of the same address. Stop with `down`; append `-v` for a disposable reset. This is a development stack, not a deployment: keys are local, terms texts are placeholders and no real delivery provider is configured.
