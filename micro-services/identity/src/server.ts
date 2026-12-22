import { env } from "./config/env";
import { startAccountDeletionRetries } from "./modules/auth/account-deletion";

async function start() {
    const { app } = await import("./app");
    startAccountDeletionRetries();
    app.listen(env.PORT, () => {
        console.log(`identity-service listening on ${env.PORT}`);
    });
}

start().catch((error) => {
    console.error("Failed to start identity service", error);
    process.exit(1);
});
