import type { Channel } from "amqplib";

import { EVENT_EXCHANGE, ROUTING_KEYS } from "./contracts.js";

export const DEAD_LETTER_EXCHANGE = "hireflow.events.dlx" as const;
export const DEAD_LETTER_QUEUE = "notification.events.dlq" as const;
export const NOTIFICATION_QUEUE = "notification.events" as const;
export const RETRY_QUEUE = "notification.events.retry" as const;

export const CONSUMED_ROUTING_KEYS = [
    ROUTING_KEYS.ApplicationCreated,
    ROUTING_KEYS.InterviewScheduled,
    ROUTING_KEYS.InterviewUpdated,
    ROUTING_KEYS.MessageSent,
] as const;

export async function assertTopology(channel: Channel): Promise<void> {
    await channel.assertExchange(EVENT_EXCHANGE, "topic", { durable: true });
    await channel.assertExchange(DEAD_LETTER_EXCHANGE, "topic", { durable: true });

    await channel.assertQueue(DEAD_LETTER_QUEUE, { durable: true });
    await channel.bindQueue(DEAD_LETTER_QUEUE, DEAD_LETTER_EXCHANGE, "#");

    await channel.assertQueue(NOTIFICATION_QUEUE, {
        durable: true,
        arguments: { "x-dead-letter-exchange": DEAD_LETTER_EXCHANGE },
    });
    await channel.unbindQueue(NOTIFICATION_QUEUE, EVENT_EXCHANGE, ROUTING_KEYS.ApplicationAccepted);
    await channel.unbindQueue(NOTIFICATION_QUEUE, EVENT_EXCHANGE, ROUTING_KEYS.ApplicationRejected);
    for (const routingKey of CONSUMED_ROUTING_KEYS) {
        await channel.bindQueue(NOTIFICATION_QUEUE, EVENT_EXCHANGE, routingKey);
    }

    await channel.assertQueue(RETRY_QUEUE, {
        durable: true,
        arguments: {
            "x-message-ttl": 5000,
            "x-dead-letter-exchange": "",
            "x-dead-letter-routing-key": NOTIFICATION_QUEUE,
        },
    });
}
