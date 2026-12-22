import { lookup } from 'node:dns/promises';
import { connect, isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import mysql from 'mysql2/promise';
import ApiError from '../utils/ApiError.js';
import logger from '../config/logger.js';

const list = (value) =>
  (value ?? '')
    .toLowerCase()
    .split(',')
    .map((s) => s.trim());
let active = 0;

export async function resolveTarget(
  host,
  port,
  config = process.env,
  resolve = lookup
) {
  const endpoint = host.toLowerCase() + ':' + port;
  if (!list(config.CUSTOMER_DB_TARGETS).includes(endpoint)) {
    throw new ApiError(
      403,
      'Database target is outside the configured allowlist.'
    );
  }
  const addresses = await resolve(host, { all: true });
  const allowed = list(config.CUSTOMER_DB_PRIVATE_IPS);
  for (const { address } of addresses) {
    const ip = ipaddr.process(address);
    if (ip.range() === 'unicast') continue;
    if (
      ['private', 'loopback', 'uniqueLocal'].includes(ip.range()) &&
      allowed.includes(ip.toString())
    )
      continue;
    throw new ApiError(
      403,
      'Database address is outside the configured network policy.'
    );
  }
  if (!addresses.length) throw new ApiError(502, 'No database address found.');
  return addresses[0].address;
}

export async function openCustomerDatabase({
  host,
  port,
  user,
  password,
  database,
  idleTimeoutMs = 10000,
}) {
  if (active >= 10)
    throw new ApiError(503, 'Database connection limit reached.');
  active++;
  let socket;
  try {
    const address = await resolveTarget(host, port);
    const local = ipaddr.process(address).range() !== 'unicast';
    const plaintext =
      local && process.env.CUSTOMER_DB_ALLOW_LOCAL_PLAINTEXT === 'true';
    if (!plaintext && isIP(host))
      throw new ApiError(400, 'Use a DNS hostname for TLS verification.');
    const connection = await mysql.createConnection({
      host,
      port,
      user,
      password,
      database,
      stream: () => {
        socket = connect({ host: address, port });
        socket.setTimeout(idleTimeoutMs, () =>
          socket.destroy(
            Object.assign(new Error('Timeout'), { code: 'ETIMEDOUT' })
          )
        );
        socket.once('close', () => {
          active--;
        });
        return socket;
      },
      ssl: plaintext
        ? undefined
        : { rejectUnauthorized: true, verifyIdentity: true },
      connectTimeout: 5000,
      multipleStatements: false,
      flags: '-LOCAL_FILES',
      charset: 'utf8mb4',
    });
    connection.on('error', (error) => {
      logger.warn({ errorCode: error.code }, 'Customer database disconnected');
      socket.destroy();
    });
    return connection;
  } catch (error) {
    if (socket) socket.destroy();
    else active--;
    throw error;
  }
}
