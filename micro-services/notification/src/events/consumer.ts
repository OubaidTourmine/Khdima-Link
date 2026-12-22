import amqp from "amqplib";
import type { Channel, ChannelModel, ConsumeMessage } from "amqplib";

import { buildNotification, validateNotificationEvent } from "./contracts.js";
import {
    assertTopology,
    CONSUMED_ROUTING_KEYS,
    NOTIFICATION_QUEUE,
    RETRY_QUEUE,
} from "./rabbitmq.js";
import { emitNotificationsCreated, type CreatedNotification } from "../modules/notifications/notification-events.js";
import { createFromEntries } from "../modules/notifications/notification-service.js";
import type { Notification } from "../generated/prisma/client.js";

type HandlerChannel = Pick<Channel, "ack" | "nack" | "publish">;

export interface MessageHandlerDependencies {
    createFromEntries: typeof createFromEntries;
    emitNotificationsCreated: (notifications: CreatedNotification[]) => void;
}

const defaultDependencies: MessageHandlerDependencies = {
    createFromEntries,
    emitNotificationsCreated,
};

export async function handleRawMessage(
    channel: HandlerChannel,
    msg: ConsumeMessage,
    dependencies: MessageHandlerDependencies = defaultDependencies,
): Promise<void> {
    if (msg.fields.routingKey !== NOTIFICATION_QUEUE && !CONSUMED_ROUTING_KEYS.includes(msg.fields.routingKey as (typeof CONSUMED_ROUTING_KEYS)[number])) {
        console.warn("[notification-service] acknowledging unhandled RabbitMQ routing key:", msg.fields.routingKey);
        channel.ack(msg);
        return;
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(msg.content.toString("utf8")) as unknown;
    } catch (error) {
        console.warn("[notification-service] rejected malformed RabbitMQ JSON:", errorMessage(error));
        channel.nack(msg, false, false);
        return;
    }

    const validation = validateNotificationEvent(parsed);
    if (!validation.valid) {
        const eventId = isRecord(parsed) && typeof parsed.eventId === "string"
            ? parsed.eventId
            : undefined;
        console.warn("[notification-service] rejected invalid RabbitMQ event:", {
            eventId,
            reason: validation.problems.join("; "),
        });
        channel.nack(msg, false, false);
        return;
    }

    try {
        const entries = buildNotification(validation.value);
        const result = await dependencies.createFromEntries(entries);
        if (result.created.length > 0) {
            dependencies.emitNotificationsCreated(result.created.map(toCreatedNotification));
        }
        channel.ack(msg);
    } catch (error) {
        await retryOrDeadLetter(channel, msg, error);
    }
}

function toCreatedNotification(notification: Notification): CreatedNotification {
    return {
        userId: notification.userId,
        id: notification.id,
        type: notification.type,
        title: notification.title,
        body: notification.body,
        data: notification.data,
        readAt: notification.readAt,
        createdAt: notification.createdAt,
    };
}

async function retryOrDeadLetter(
    channel: HandlerChannel,
    msg: ConsumeMessage,
    error: unknown,
): Promise<void> {
    const retryCount = Number(msg.properties.headers?.["x-retry-count"] ?? 0);
    if (Number.isFinite(retryCount) && retryCount < 3) {
        try {
            channel.publish("", RETRY_QUEUE, msg.content, {
                persistent: true,
                headers: {
                    ...(msg.properties.headers ?? {}),
                    "x-retry-count": retryCount + 1,
                },
            });
            channel.ack(msg);
            console.warn("[notification-service] queued RabbitMQ retry:", {
                eventId: readEventId(msg),
                retryCount: retryCount + 1,
                reason: errorMessage(error),
            });
        } catch (publishError) {
            console.error("[notification-service] failed to publish RabbitMQ retry:", errorMessage(publishError));
            channel.nack(msg, false, true);
        }
        return;
    }

    console.error("[notification-service] RabbitMQ event exhausted retries:", {
        eventId: readEventId(msg),
        retryCount,
        reason: errorMessage(error),
    });
    channel.nack(msg, false, false);
}

function readEventId(msg: ConsumeMessage): string | undefined {
    try {
        const parsed: unknown = JSON.parse(msg.content.toString("utf8"));
        return isRecord(parsed) && typeof parsed.eventId === "string" ? parsed.eventId : undefined;
    } catch {
        return undefined;
    }
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

let activeConnection: ChannelModel | null = null;
let activeChannel: Channel | null = null;
let activeConsumerTag: string | null = null;
let consumerLoop: Promise<void> | null = null;
let connected = false;
let stopRequested = false;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let wakeReconnect: (() => void) | null = null;

export function isRabbitConnected(): boolean {
    return connected;
}

export function startConsumer(rabbitUrl: string): void {
    if (consumerLoop) return;
    stopRequested = false;
    consumerLoop = runConsumerLoop(rabbitUrl).finally(() => {
        connected = false;
        consumerLoop = null;
    });
}

export async function stopConsumer(): Promise<void> {
    stopRequested = true;
    connected = false;
    wakeReconnect?.();

    const channel = activeChannel;
    const connection = activeConnection;
    if (channel && activeConsumerTag) {
        await channel.cancel(activeConsumerTag).catch(() => undefined);
    }
    await closeQuietly(channel);
    await closeQuietly(connection);
    await consumerLoop;
}

async function runConsumerLoop(rabbitUrl: string): Promise<void> {
    let retryDelayMs = 1000;

    while (!stopRequested) {
        let connection: ChannelModel | null = null;
        let channel: Channel | null = null;
        try {
            connection = await amqp.connect(rabbitUrl);
            if (stopRequested) {
                await closeQuietly(connection);
                break;
            }
            activeConnection = connection;

            const connectionEnded = createConnectionEndedPromise(connection);
            channel = await connection.createChannel();
            if (stopRequested) {
                await closeQuietly(channel);
                await closeQuietly(connection);
                break;
            }
            activeChannel = channel;

            const channelEnded = attachChannelListeners(channel);
            await assertTopology(channel);
            await channel.prefetch(10);
            const consumer = await channel.consume(NOTIFICATION_QUEUE, (msg) => {
                if (!msg) return;
                void handleRawMessage(channel!, msg).catch((error: unknown) => {
                    console.error("[notification-service] RabbitMQ message handler failed:", errorMessage(error));
                });
            }, { noAck: false });
            activeConsumerTag = consumer.consumerTag;

            const connectedAt = Date.now();
            connected = true;
            console.log("[notification-service] RabbitMQ consumer connected");
            await Promise.race([connectionEnded, channelEnded]);
            connected = false;
            if (Date.now() - connectedAt >= 30_000) {
                retryDelayMs = 1000;
            }
            if (!stopRequested) {
                console.warn("[notification-service] RabbitMQ connection closed; reconnecting");
            }
        } catch (error) {
            connected = false;
            if (!stopRequested) {
                console.error("[notification-service] RabbitMQ connection failed:", errorMessage(error));
            }
        }

        activeConsumerTag = null;
        activeChannel = null;
        activeConnection = null;
        await closeQuietly(channel);
        await closeQuietly(connection);

        if (!stopRequested) {
            await waitBeforeReconnect(retryDelayMs);
            retryDelayMs = Math.min(retryDelayMs * 2, 30_000);
        }
    }
}

function createConnectionEndedPromise(connection: ChannelModel): Promise<void> {
    return new Promise((resolve) => {
        let ended = false;
        const finish = (): void => {
            if (ended) return;
            ended = true;
            resolve();
        };

        connection.once("close", finish);
        connection.on("error", (error: Error) => {
            console.error("[notification-service] RabbitMQ connection error:", error.message);
            finish();
        });
    });
}

function attachChannelListeners(channel: Channel): Promise<void> {
    return new Promise((resolve) => {
        let ended = false;
        const finish = (): void => {
            if (ended) return;
            ended = true;
            resolve();
        };

        channel.once("close", finish);
        channel.on("error", (error: Error) => {
            console.error("[notification-service] RabbitMQ channel error:", error.message);
            finish();
        });
    });
}

async function waitBeforeReconnect(delayMs: number): Promise<void> {
    await new Promise<void>((resolve) => {
        const finish = (): void => {
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = null;
            wakeReconnect = null;
            resolve();
        };
        reconnectTimer = setTimeout(finish, delayMs);
        wakeReconnect = finish;
    });
}

async function closeQuietly(resource: { close(): Promise<void> } | null): Promise<void> {
    if (!resource) return;
    await resource.close().catch(() => undefined);
}
