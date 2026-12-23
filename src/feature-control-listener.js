import {
  DeleteMessageCommand,
  ReceiveMessageCommand,
  SQSClient,
} from "@aws-sdk/client-sqs";
import { setTimeout as delay } from "node:timers/promises";
import { defaultAwsEndpointUrl, defaultRegion } from "./config/config.js";

const DEFAULT_TIMEOUT_ON_ERROR_MS = 30000;
const WAIT_TIME_SECONDS = 20;
const MAX_MESSAGES = 10;

/**
 * Polls an SQS queue for feature-control update events and hands each one to
 * `onFeatureUpdate` as `{ name, value, scopes }`.
 *
 * The broker publishes the default-scope value as the message body
 * (`JSON.stringify(value)`) and the name/scopes as message attributes, so the
 * queue must use SNS raw message delivery. For a scope-valued feature it also
 * sends the full scope-map as the `valuesByScope` attribute; when present that
 * is used as the value in preference to the body.
 */
export class FeatureControlListener {
  #queueUrl;
  #onFeatureUpdate;
  #sqsClient;
  #timeoutOnErrorMs;
  #isRunning;
  #loopPromise;

  /**
   * @param {object} options
   * @param {string} [options.queueUrl] - SQS queue URL. When absent, `start()`
   *   is a no-op.
   * @param {(event: {name: string, value: *, scopes: string[]}) => void | Promise<void>} options.onFeatureUpdate
   * @param {string} [options.region] - AWS region.
   * @param {string} [options.awsEndpointUrl] - AWS endpoint (LocalStack).
   * @param {number} [options.timeoutOnErrorMs] - Backoff after a poll error.
   * @param {object} [options.sqsClient] - Injectable SQS client for testing.
   */
  constructor({
    queueUrl,
    onFeatureUpdate,
    region = defaultRegion,
    awsEndpointUrl = defaultAwsEndpointUrl,
    timeoutOnErrorMs = DEFAULT_TIMEOUT_ON_ERROR_MS,
    sqsClient,
  }) {
    this.#queueUrl = queueUrl;
    this.#onFeatureUpdate = onFeatureUpdate;
    this.#timeoutOnErrorMs = timeoutOnErrorMs;
    this.#sqsClient =
      sqsClient ?? new SQSClient({ region, endpoint: awsEndpointUrl });
    this.#isRunning = false;
    this.#loopPromise = null;
  }

  /**
   * Begin polling in the background. Returns false without polling when there
   * is no queue URL or polling is already running.
   *
   * @returns {boolean} Whether polling was started.
   */
  start() {
    if (!this.#queueUrl || this.#isRunning) {
      return false;
    }
    this.#isRunning = true;
    this.#loopPromise = this.#poll();
    return true;
  }

  /**
   * Stop polling and wait for the in-flight poll to finish.
   *
   * @returns {Promise<void>}
   */
  async stop() {
    this.#isRunning = false;
    await this.#loopPromise;
    this.#loopPromise = null;
  }

  async #poll() {
    while (this.#isRunning) {
      try {
        const messages = await this.#receiveMessages();
        await Promise.all(
          messages.map((message) => this.#handleMessage(message)),
        );
      } catch {
        await delay(this.#timeoutOnErrorMs);
      }
    }
  }

  async #receiveMessages() {
    const response = await this.#sqsClient.send(
      new ReceiveMessageCommand({
        QueueUrl: this.#queueUrl,
        MaxNumberOfMessages: MAX_MESSAGES,
        WaitTimeSeconds: WAIT_TIME_SECONDS,
        AttributeNames: ["All"],
        MessageAttributeNames: ["All"],
      }),
    );
    return response.Messages ?? [];
  }

  async #handleMessage(message) {
    const { name, scopes, valuesByScope } = this.#extractAttributes(message);
    const value =
      valuesByScope !== undefined
        ? JSON.parse(valuesByScope)
        : JSON.parse(message.Body);
    await this.#onFeatureUpdate({ name, value, scopes });
    await this.#deleteMessage(message);
  }

  async #deleteMessage(message) {
    await this.#sqsClient.send(
      new DeleteMessageCommand({
        QueueUrl: this.#queueUrl,
        ReceiptHandle: message.ReceiptHandle,
      }),
    );
  }

  #extractAttributes(message) {
    const attributes = {};
    for (const [key, attr] of Object.entries(message.MessageAttributes ?? {})) {
      attributes[key] =
        attr.DataType === "String.Array"
          ? JSON.parse(attr.StringValue)
          : attr.StringValue;
    }
    return attributes;
  }
}
