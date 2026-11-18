import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// No account ID here on purpose: `cf` uses the account you are signed in with,
// so moving the project to another Cloudflare account is `cf auth login` + `cf deploy`.
// Secrets (AUTH_PEPPER, SETUP_TOKEN) are uploaded per account with `cf deploy --secrets-file`.
export default defineConfig({
	worker: {
		name: "plantes",
		compatibilityDate: "2026-11-04",
		entrypoint,
		env: {
			DB: bindings.d1({ name: "plantes-db" }),
			// R2 needs a payment method on the account. Until it is added, deploy without
			// photo storage; once it is, set ENABLE_R2=1 and deploy again.
			PHOTOS: (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.ENABLE_R2 === "1" ? bindings.r2({ name: "plantes-photos" }) : false,
			AUTH_PEPPER: bindings.secret(),
			SETUP_TOKEN: bindings.secret(),
		},
	},
});
