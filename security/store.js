const fs = require('fs');
const path = require('path');
const { DEFAULT_CONFIG } = require('./defaults');

const filePath = path.join(__dirname, '..', 'security-data.json');
let state;

function cloneDefaults() { return JSON.parse(JSON.stringify(DEFAULT_CONFIG)); }
function load() {
  if (state) return state;
  try { state = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch { state = {}; }
  state.guilds ||= {};
  return state;
}
function save() {
  const temp = `${filePath}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(load(), null, 2));
  fs.renameSync(temp, filePath);
}
function guild(guildId) {
  const db = load();
  if (!db.guilds[guildId]) {
    db.guilds[guildId] = { config: cloneDefaults(), users: {}, incidents: [], cooldowns: {}, settings: { antispamEnabled: true } };
    save();
  }
  return db.guilds[guildId];
}
function getConfig(guildId) { return guild(guildId).config; }
function updateConfig(guildId, patch) { Object.assign(guild(guildId).config, patch); save(); }
function getUser(guildId, userId) {
  const record = guild(guildId);
  return record.users[userId] ||= { risk: 0, highestRisk: 0, totalIncidents: 0, punishments: [], dailyRisk: [], lastIncident: null, notes: [] };
}
function persist() { save(); }

module.exports = { guild, getConfig, updateConfig, getUser, persist };
