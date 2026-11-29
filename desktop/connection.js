function resolveConnection(current, incoming) {
 if (!incoming || !incoming.vaultId) return current;
 if (typeof incoming.vaultId !== 'string' || typeof incoming.vaultName !== 'string' || !Number.isInteger(incoming.port) || incoming.port < 1025 || incoming.port > 65535) return null;
 if (current.vaultId && current.vaultId !== incoming.vaultId) return null;
 return { port: incoming.port, vaultId: incoming.vaultId, vaultName: incoming.vaultName };
}
module.exports = { resolveConnection };
