import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";

export interface Environment {
    PORT: number;
    DATABASE_URL: string;
    RABBITMQ_URL: string;
    JWT_PUBLIC_KEY_B64: string;
    CORS_ORIGIN: string;
}

let loadedEnvironment: Environment | null = null;

export function loadEnv(): Environment {
    loadedEnvironment = null;
    const envPath = resolve(process.cwd(), ".env");
    if (existsSync(envPath)) {
        loadEnvFile(envPath);
    }

    const errors: string[] = [];
    const portValue = process.env.PORT;
    const databaseUrl = process.env.DATABASE_URL;
    const rabbitmqUrl = process.env.RABBITMQ_URL;
    const jwtPublicKey = process.env.JWT_PUBLIC_KEY_B64;
    const corsOrigin = process.env.CORS_ORIGIN || "*";

    if (!portValue) {
        errors.push("PORT is required");
    }

    const port = Number(portValue);
    if (portValue && (!Number.isInteger(port) || port < 1 || port > 65535)) {
        errors.push("PORT must be an integer between 1 and 65535");
    }

    if (!databaseUrl) {
        errors.push("DATABASE_URL is required");
    } else {
        try {
            const parsedUrl = new URL(databaseUrl);
            if (parsedUrl.protocol !== "postgres:" && parsedUrl.protocol !== "postgresql:") {
                errors.push("DATABASE_URL must use the postgres or postgresql protocol");
            } else if (!parsedUrl.hostname || parsedUrl.pathname.length <= 1) {
                errors.push("DATABASE_URL must include a database host and database name");
            }
        } catch {
            errors.push("DATABASE_URL must be a valid PostgreSQL connection URL");
        }
    }

    if (!rabbitmqUrl || rabbitmqUrl.trim().length === 0) {
        errors.push("RABBITMQ_URL is required");
    }

    if (!jwtPublicKey || jwtPublicKey.trim().length === 0) {
        errors.push("JWT_PUBLIC_KEY_B64 is required");
    }

    if (errors.length > 0) {
        throw new Error(`Invalid environment configuration: ${errors.join("; ")}`);
    }

    loadedEnvironment = {
        PORT: port,
        DATABASE_URL: databaseUrl as string,
        RABBITMQ_URL: rabbitmqUrl as string,
        JWT_PUBLIC_KEY_B64: jwtPublicKey as string,
        CORS_ORIGIN: corsOrigin,
    };
    return loadedEnvironment;
}

export function getEnv(): Environment {
    return loadedEnvironment ?? loadEnv();
}
