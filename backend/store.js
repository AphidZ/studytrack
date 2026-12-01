import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function openStore(file) {
  mkdirSync(dirname(file), { recursive: true });
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    data = { users: [], courses: [], tasks: [], sessions: [] };
  }

  return {
    read: () => data,
    change(update) {
      const next = structuredClone(data);
      const result = update(next);
      const temporary = file + '.tmp';
      writeFileSync(temporary, JSON.stringify(next, null, 2) + '\n', { mode: 0o600 });
      renameSync(temporary, file);
      data = next;
      return result;
    }
  };
}
