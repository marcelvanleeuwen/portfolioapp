/**
 * Orbit's database URL ends in sslmode=require. The pg driver reads that as "also verify the
 * certificate", which fails on a self-signed one. This restores the standard PostgreSQL meaning:
 * encrypted, without certificate verification. Use sslmode=verify-full to verify.
 * @param {string} connectionString
 */
export function withStandardSslMode(connectionString) {
  if (!/[?&]sslmode=require(&|$)/.test(connectionString)) return connectionString;
  if (connectionString.includes("uselibpqcompat=")) return connectionString;
  return `${connectionString}&uselibpqcompat=true`;
}
