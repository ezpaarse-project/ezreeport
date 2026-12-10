import type { Readable, Writable } from 'node:stream';
import { randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';

import type { Logger } from 'pino';

import type {
  JSONMessageTransport,
  JSONMessageTransportQueue,
  rabbitmq,
} from '@ezreeport/rabbitmq';
import { parseJSONMessage, sendJSONMessage } from '@ezreeport/rabbitmq';

import type { RPCStreamRequestType, RPCStreamResponseType } from './types';
import { setIdleTimeout } from '../timeout';
import { readStreamFromQueue, writeStreamIntoQueue } from './queue-streams';
import { RPCStreamResponse } from './types';

type OnMessageFnc<ResponseType extends RPCStreamResponseType> = (
  msg: rabbitmq.ConsumeMessage,
  data: ResponseType
) => Promise<void> | void;

interface ResponseQueue {
  correlationId: string;
  replyTo: string;
}

type RPCClientTransport = JSONMessageTransport<JSONMessageTransportQueue>;

export class RPCStreamClient {
  private logger: Logger;

  private transport: Promise<RPCClientTransport>;

  constructor(
    channel: rabbitmq.Channel,
    queueName: string,
    appLogger: Logger,
    private opts?: { compression?: boolean }
  ) {
    this.logger = appLogger.child({
      queue: queueName,
      scope: 'rpc-stream.client',
    });

    this.transport = this.assertTransport(channel, queueName);
  }

  private assertTransport(
    channel: rabbitmq.Channel,
    queueName: string
  ): Promise<RPCClientTransport> {
    this.logger.debug('RPC client setup');
    // oxlint-disable-next-line promise/prefer-await-to-then
    return Promise.resolve({
      channel,
      queue: { name: queueName },
    });
  }

  private async setupResponseQueue(
    onMessage: OnMessageFnc<RPCStreamResponseType>
  ): Promise<ResponseQueue> {
    const { channel } = await this.transport;

    const correlationId = randomUUID();
    const { queue: responseQueue } = await channel.assertQueue('', {
      durable: false,
      exclusive: true,
    });

    await channel.consume(responseQueue, async (msg) => {
      if (!msg) {
        return;
      }
      if (msg.properties.correlationId !== correlationId) {
        channel.nack(msg);
        return;
      }

      // Parse message
      const { data, raw, parseError } = parseJSONMessage(
        msg,
        RPCStreamResponse
      );
      if (!data) {
        this.logger.error({
          data: process.env.NODE_ENV === 'production' ? undefined : raw,
          err: parseError,
          msg: 'Invalid data',
        });
        channel.nack(msg, undefined, false);
        return;
      }

      await onMessage(msg, data);
    });

    return { correlationId, replyTo: responseQueue };
  }

  public async requestWriteStream(...params: unknown[]): Promise<Writable> {
    const { channel, queue } = await this.transport;
    const stream = new PassThrough();

    // Read data from stream and write it to the queue
    const { dataQueue } = await writeStreamIntoQueue(
      channel,
      stream,
      this.logger,
      this.opts?.compression !== false
    );

    let replyTo: string | undefined;

    const timeout = setIdleTimeout(async () => {
      if (!replyTo) {
        return;
      }

      stream.emit('error', new Error('RPC Request timed out'));
      await channel.deleteQueue(replyTo);
    }, false);

    // Wait and handle response
    const responseQueue = await this.setupResponseQueue(async (msg, _data) => {
      timeout.stop();

      // TODO: handle error ?

      if (replyTo) {
        await channel.deleteQueue(replyTo);
      }
      channel.ack(msg);
    });

    const { correlationId } = responseQueue;
    replyTo = responseQueue.replyTo;

    const { size } = sendJSONMessage<RPCStreamRequestType>(
      { channel, queue },
      { dataQueue, method: 'createWriteStream', params },
      { correlationId, expiration: timeout.duration, replyTo }
    );
    this.logger.debug({
      method: 'createWriteStream',
      msg: 'Request sent',
      params,
      size,
      sizeUnit: 'B',
    });

    timeout.start();

    return stream;
  }

  public async requestReadStream(...params: unknown[]): Promise<Readable> {
    const { channel, queue } = await this.transport;
    const stream = new PassThrough();
    let replyTo: string | undefined;

    const timeout = setIdleTimeout(async () => {
      if (!replyTo) {
        return;
      }

      stream.emit('error', new Error('RPC Request timed out'));
      await channel.deleteQueue(replyTo);
    }, false);

    // Wait and handle response
    const responseQueue = await this.setupResponseQueue(async (msg, data) => {
      timeout.stop();

      if (data.error) {
        stream.emit('error', new Error(data.error));
      }

      if (data.result) {
        // Read data from stream and write it to the queue
        await readStreamFromQueue(
          channel,
          msg.properties.replyTo,
          stream,
          this.logger,
          this.opts?.compression !== false
        );
      }

      if (replyTo) {
        await channel.deleteQueue(replyTo);
      }
      channel.ack(msg);
    });

    const { correlationId } = responseQueue;
    replyTo = responseQueue.replyTo;

    const { size } = sendJSONMessage<RPCStreamRequestType>(
      { channel, queue },
      { method: 'createReadStream', params },
      { correlationId, expiration: timeout.duration, replyTo }
    );
    this.logger.debug({
      method: 'createReadStream',
      msg: 'Request sent',
      params,
      size,
      sizeUnit: 'B',
    });

    timeout.start();

    return stream;
  }
}
