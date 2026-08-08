const { PermissionsBitField } = require('discord.js');
const { getGuildTrusted } = require('../trustedStore');
const { getConfig, getUser, guild, persist } = require('./store');
const { logIncident } = require('./logger');

class RiskEngine {
  constructor(client) { this.client = client; this.locks = new Map(); }
  trusted(guild, userId, config) {
    if (!userId || userId === guild.ownerId || userId === this.client.user.id || getGuildTrusted(guild.id).includes(userId)) return true;
    return config.ignoredUsers.includes(userId);
  }
  async report(guild, executor, action, metadata = {}) {
    if (!guild || !executor?.id) return null;
    const config = getConfig(guild.id);
    if (!config.enabled || this.trusted(guild, executor.id, config)) return null;
    if (metadata.targetId && config.ignoredChannels.includes(metadata.targetId)) return null;
    const lockKey = `${guild.id}:${executor.id}`;
    const prior = this.locks.get(lockKey) || Promise.resolve();
    const task = prior.then(() => this.#apply(guild, executor, action, metadata, config));
    this.locks.set(lockKey, task.catch(() => {}));
    return task;
  }
  async #apply(guildObject, executor, action, metadata, config) {
    const now = Date.now();
    const record = guild(guildObject.id);
    const user = getUser(guildObject.id, executor.id);
    const elapsed = Math.max(0, now - (user.lastRiskUpdatedAt || now));
    user.risk = Math.max(0, user.risk - Math.floor(elapsed / config.riskDecayIntervalMs) * config.riskDecayAmount);
    const points = Number(metadata.points ?? config.actionRisk[action] ?? 0);
    if (!points) return null;
    user.risk += points; user.highestRisk = Math.max(user.highestRisk, user.risk); user.lastRiskUpdatedAt = now;
    user.totalIncidents += 1; user.lastIncident = now; user.dailyRisk.push({ at: now, points });
    user.dailyRisk = user.dailyRisk.filter((item) => now - item.at < 86_400_000);
    const level = [...config.levels].sort((a, b) => b.min - a.min).find((item) => user.risk >= item.min);
    const incident = { id: `${now}-${metadata.auditLogId || action}`, action, executorId: executor.id, executorTag: executor.tag, targetId: metadata.targetId, points, risk: user.risk, auditLogId: metadata.auditLogId, createdAt: now, punishment: level?.action || 'none' };
    // Reverting every verified administrative edit would itself create false positives.
    // Rollback begins only once the correlated score reaches a configured response level.
    incident.rollback = level ? await this.rollback(metadata).catch((error) => `failed: ${error.message}`) : 'Deferred: risk below response threshold';
    if (level) await this.punish(guildObject, executor.id, level.action, config, incident);
    record.incidents.push(incident); if (record.incidents.length > 500) record.incidents.splice(0, record.incidents.length - 500);
    persist(); await logIncident(this.client, guildObject, incident); return incident;
  }
  async punish(guild, userId, action, config, incident) {
    const member = await guild.members.fetch(userId).catch(() => null); if (!member) return;
    if (action === 'warn') { incident.punishment = 'warn'; return; }
    if (action === 'timeout' && member.moderatable) { await member.timeout(config.timeoutMs, `HellSync: risk score ${incident.risk}`); incident.punishment = 'timeout'; }
    else if (action === 'strip_roles' && member.manageable) {
      const dangerous = member.roles.cache.filter((role) => role.editable && role.permissions.any(config.dangerousPermissions.map(BigInt)));
      await member.roles.remove(dangerous, `HellSync: risk score ${incident.risk}`); incident.punishment = 'strip_roles';
    } else if (action === 'ban' && member.bannable) { await member.ban({ reason: `HellSync: risk score ${incident.risk}` }); incident.punishment = 'ban'; }
    else incident.punishment = `${action} (insufficient hierarchy/permission)`;
    getUser(guild.id, userId).punishments.push({ at: Date.now(), action: incident.punishment, risk: incident.risk });
  }
  async rollback(metadata) {
    if (typeof metadata.rollback !== 'function') return 'Not applicable';
    await metadata.rollback(); return 'Restored successfully';
  }
}
module.exports = { RiskEngine };
