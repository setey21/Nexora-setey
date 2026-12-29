import { pool } from '../config/db.js';

export function query(text, parameters = []) {
  return pool.query(text, parameters);
}
