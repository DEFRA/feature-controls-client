import { setTimeout as delay } from "node:timers/promises";
import { FeatureControlListener } from "./feature-control-listener.js";

const aMessage = ({
  value = true,
  name = "show-new-thing",
  scopes = ["feature.show-new-thing"],
  receiptHandle = "receipt-1",
} = {}) => ({
  MessageId: "message-1",
  ReceiptHandle: receiptHandle,
  Body: JSON.stringify(value),
  MessageAttributes: {
    name: { DataType: "String", StringValue: name },
    scopes: { DataType: "String.Array", StringValue: JSON.stringify(scopes) },
    valueType: { DataType: "String", StringValue: "boolean" },
    updatedBy: { DataType: "String", StringValue: "someone" },
  },
});

// A fake SQS client whose send() dispatches on the command's class name.
// ReceiveMessage returns each queued batch once; once drained it waits a beat
// before returning an empty batch, emulating SQS long-polling so the poll
// loop yields to the event loop instead of hot-spinning.
const fakeSqsClient = ({ batches = [], onReceive, idleMs = 1 } = {}) => {
  const receives = [...batches];
  const deleted = [];
  return {
    deleted,
    receiveCount: 0,
    async send(command) {
      const type = command.constructor.name;
      if (type === "ReceiveMessageCommand") {
        this.receiveCount += 1;
        if (onReceive) {
          await onReceive(this.receiveCount);
        }
        const batch = receives.shift();
        if (!batch) {
          await delay(idleMs);
          return { Messages: [] };
        }
        return { Messages: batch };
      }
      if (type === "DeleteMessageCommand") {
        deleted.push(command.input.ReceiptHandle);
        return {};
      }
      return {};
    },
    destroy() {},
  };
};

const waitFor = async (predicate, { timeout = 1000, step = 5 } = {}) => {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) {
      throw new Error("waitFor timed out");
    }
    await delay(step);
  }
};

describe("FeatureControlListener", () => {
  it("start() returns false and never polls when no queue url is set", async () => {
    const sqsClient = fakeSqsClient();

    const listener = new FeatureControlListener({
      queueUrl: null,
      onFeatureUpdate: () => {},
      sqsClient,
    });

    const started = await listener.start();

    expect(started).toBe(false);
    expect(sqsClient.receiveCount).toBe(0);
  });

  it("delivers the parsed feature to onFeatureUpdate and deletes the message", async () => {
    const updates = [];
    const sqsClient = fakeSqsClient({ batches: [[aMessage()]] });

    const listener = new FeatureControlListener({
      queueUrl: "http://sqs/queue",
      onFeatureUpdate: (event) => updates.push(event),
      sqsClient,
    });

    const started = await listener.start();
    await waitFor(() => updates.length === 1);
    await listener.stop();

    expect(started).toBe(true);
    expect(updates).toEqual([
      {
        name: "show-new-thing",
        value: true,
        scopes: ["feature.show-new-thing"],
      },
    ]);
    expect(sqsClient.deleted).toEqual(["receipt-1"]);
  });

  it("uses the valuesByScope attribute as the value when present", async () => {
    const updates = [];
    const scopeMap = { default: 2, "grant.x": 5 };
    const message = aMessage({ value: 2 });
    message.MessageAttributes.valuesByScope = {
      DataType: "String",
      StringValue: JSON.stringify(scopeMap),
    };
    const sqsClient = fakeSqsClient({ batches: [[message]] });

    const listener = new FeatureControlListener({
      queueUrl: "http://sqs/queue",
      onFeatureUpdate: (event) => updates.push(event),
      sqsClient,
    });

    await listener.start();
    await waitFor(() => updates.length === 1);
    await listener.stop();

    expect(updates[0].value).toEqual(scopeMap);
  });

  it("keeps polling after a receive error rather than throwing", async () => {
    const updates = [];
    const sqsClient = fakeSqsClient({
      batches: [[aMessage()]],
      onReceive: (count) => {
        if (count === 1) {
          throw new Error("sqs unavailable");
        }
      },
    });

    const listener = new FeatureControlListener({
      queueUrl: "http://sqs/queue",
      onFeatureUpdate: (event) => updates.push(event),
      sqsClient,
      timeoutOnErrorMs: 0,
    });

    await listener.start();
    await waitFor(() => updates.length === 1);
    await listener.stop();

    expect(updates).toHaveLength(1);
  });

  it("stop() halts polling", async () => {
    const sqsClient = fakeSqsClient();

    const listener = new FeatureControlListener({
      queueUrl: "http://sqs/queue",
      onFeatureUpdate: () => {},
      sqsClient,
    });

    await listener.start();
    await listener.stop();
    const countAfterStop = sqsClient.receiveCount;
    await delay(20);

    expect(sqsClient.receiveCount).toBe(countAfterStop);
  });
});
