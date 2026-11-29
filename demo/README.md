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
