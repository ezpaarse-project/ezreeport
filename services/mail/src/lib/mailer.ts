import type { Transporter } from 'nodemailer';
import { createTransport } from 'nodemailer';

import type { HeartbeatType } from '@ezreeport/heartbeats/types';

import config from '~/lib/config';
import { appLogger } from '~/lib/logger';

let transporter: Transporter | undefined;

const logger = appLogger.child({ scope: 'nodemailer' });

const { smtp } = config;

export function getMailer(): Transporter {
  if (!transporter) {
    transporter = createTransport(smtp);
    transporter.on('error', (err) => {
      logger.error({
        err,
        msg: 'Error on transporter',
      });
    });

    logger.debug({
      msg: 'Connected to SMTP',
      smtp,
    });
  }

  return transporter;
}

export const SMTPPing = async (): Promise<
  Omit<HeartbeatType, 'nextAt' | 'updatedAt'>
> => {
  const transport = getMailer();
  await transport.verify();

  return {
    hostname: smtp.host,
    service: 'smtp',
    version: transport.transporter.version.split('[')[0],
  };
};

process.on('SIGTERM', () => {
  if (!transporter) {
    return;
  }

  try {
    transporter.close();
    logger.debug('Connection closed');
  } catch (error) {
    logger.error({ error, msg: 'Failed to close connection' });
  }
});
