/**
 * Hive executor backed by the beekeeper CLI.
 *
 * Used when HIVE_MODE=hive (docker compose deployment). Runs HQL through
 * `beekeeper -h <host> -p <port> -e "<hql>"` and parses the tab-separated
 * output back into a ResultSet. The HQL strings are identical to the ones
 * the local in-process engine executes, so local and cluster results match.
 *
 * Note: the server container must have the beekeeper binary on PATH (the
 * production image is built from the Apache Hive distribution).
 */

import { execFile } from 'node:child_process';
import type { ResultSet, Cell } from '../../shared/types.ts';

export interface BeekeeperConfig {
  host: string;
  port: number;
  /** Optional username; beekeeper prompts otherwise. */
  username?: string;
  /** Command timeout in milliseconds. */
  timeoutMs?: number;
}

export class BeekeeperError extends Error {
  stderr: string;

  constructor(message: string, stderr = '') {
    super(message);
    this.name = 'BeekeeperError';
    this.stderr = stderr;
  }
}

function parseValue(raw: string): Cell {
  const trimmed = raw.trim();
  if (trimmed === '' || trimmed === 'NULL' || trimmed === 'null') return null;
  const num = Number(trimmed);
  if (trimmed !== '' && !Number.isNaN(num) && /^-?\d+(\.\d+)?$/.test(trimmed)) return num;
  return trimmed;
}

function parseBeekeeperOutput(output: string): ResultSet {
  const lines = output.split(/\r?\n/).filter((line) => line.trim() !== '');
  if (lines.length === 0) {
    return { columns: [], rows: [] };
  }
  // beekeeper prints a header line with column names, then data rows.
  const columns = lines[0].split('\t').map((c) => c.trim());
  const rows = lines.slice(1).map((line) => line.split('\t').map(parseValue));
  return { columns, rows };
}

export function runBeekeeper(config: BeekeeperConfig, hql: string): Promise<ResultSet> {
  const args = ['-h', config.host, '-p', String(config.port), '-e', hql];
  if (config.username) args.push('-u', config.username);

  return new Promise((resolve, reject) => {
    execFile(
      'beekeeper',
      args,
      { timeout: config.timeoutMs ?? 60_000, maxBuffer: 10 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          reject(new BeekeeperError(
            `beekeeper failed: ${error.message}`,
            (stderr ?? '').trim(),
          ));
          return;
        }
        resolve(parseBeekeeperOutput(stdout));
      },
    );
  });
}
