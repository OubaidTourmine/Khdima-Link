import { randomUUID } from "node:crypto";
import { connect } from "amqplib";
import type { ChannelModel, ConfirmChannel } from "amqplib";
import { EVENT_EXCHANGE } from "./event-contracts.js";

let connection: ChannelModel | null = null;
let channel: ConfirmChannel | null = null;
let connecting: Promise<ConfirmChannel> | null = null;
const returned = new Set<string>();
let missingUrlWarningLogged = false;

function resetPublisher(expectedConnection?: ChannelModel): void {
  if (expectedConnection && connection !== expectedConnection) return;
  const oldChannel = channel;
  const oldConnection = connection;
  channel = null;
  connection = null;
  connecting = null;
  if (oldChannel) void oldChannel.close().catch(() => undefined);
  if (oldConnection) void oldConnection.close().catch(() => undefined);
}

async function getConfirmChannel(url: string): Promise<ConfirmChannel> {
  if (channel) return channel;
  if (connecting) return connecting;

  const pending = (async () => {
    const activeConnection = await connect(url, { timeout: 5000 });
    connection = activeConnection;
    activeConnection.on("error", (error) => {
      console.error("RabbitMQ connection error:", error);
      resetPublisher(activeConnection);
    });
    activeConnection.on("close", () => resetPublisher(activeConnection));

    try {
      const activeChannel = await activeConnection.createConfirmChannel();
      if (connection !== activeConnection) {
        await activeChannel.close().catch(() => undefined);
        throw new Error("RabbitMQ connection closed while opening a channel");
      }
      activeChannel.on("return", message => returned.add(message.properties.messageId));
      channel = activeChannel;
      activeChannel.on("error", (error) => {
        console.error("RabbitMQ channel error:", error);
        resetPublisher(activeConnection);
      });
      activeChannel.on("close", () => resetPublisher(activeConnection));
      await activeChannel.assertExchange(EVENT_EXCHANGE, "topic", { durable: true });
      return activeChannel;
    } catch (error) {
      resetPublisher(activeConnection);
      throw error;
    }
  })();
  connecting = pending;
  try {
    return await pending;
  } finally {
    if (connecting === pending) connecting = null;
  }
}

export async function publishDomainEvent(routingKey: string, event: unknown): Promise<boolean> {
  const url = process.env.RABBITMQ_URL?.trim();
  if (!url) {
    if (!missingUrlWarningLogged) {
      missingUrlWarningLogged = true;
      console.warn("RABBITMQ_URL is not configured; domain events will not be published");
    }
    return false;
  }

  const messageId = randomUUID();
  try {
    const activeChannel = await getConfirmChannel(url);
    activeChannel.publish(
      EVENT_EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(event)),
      { persistent: true, contentType: "application/json", messageId, mandatory: true },
    );
    await activeChannel.waitForConfirms();
    return !returned.has(messageId);
  } catch (error) {
    console.error("Failed to publish HireFlow domain event:", error);
    resetPublisher();
    return false;
  } finally {
    returned.delete(messageId);
  }
}

export async function closeEventPublisher(): Promise<void> {
  const pending = connecting;
  if (pending) await pending.catch(() => undefined);

  const activeChannel = channel;
  const activeConnection = connection;
  channel = null;
  connection = null;
  connecting = null;

  if (activeChannel) await activeChannel.close().catch(() => undefined);
  if (activeConnection) await activeConnection.close().catch(() => undefined);
}
