import pino from 'pino';

const isProduction = process.env.NODE_ENV === 'production';
const logLevel = process.env.LOG_LEVEL ?? (isProduction ? 'info' : 'debug');

export const logger = pino({
  level: logLevel,
  base: {
    service: 'placify-api',
  },
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'password', 'idToken'],
    censor: '[REDACTED]',
  },
});
