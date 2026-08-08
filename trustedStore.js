// trustedStore.js
const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, 'trusted.json');

function load() {
  if (!fs.existsSync(filePath)) return {};
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {};

    return Object.fromEntries(
      Object.entries(data).map(([guildId, users]) => [
        guildId,
        Array.isArray(users) ? users.filter((id) => typeof id === 'string') : [],
      ])
    );
  } catch {
    return {};
  }
}

function save(data) {
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(data, null, 2));
  fs.renameSync(tempPath, filePath);
}

function getGuildTrusted(guildId) {
  const data = load();
  return data[guildId] || [];
}

function addTrusted(guildId, userId) {
  const data = load();
  if (!data[guildId]) data[guildId] = [];
  if (!data[guildId].includes(userId)) data[guildId].push(userId);
  save(data);
}

function removeTrusted(guildId, userId) {
  const data = load();
  if (!data[guildId]) return;
  data[guildId] = data[guildId].filter((id) => id !== userId);
  save(data);
}

module.exports = {
  getGuildTrusted,
  addTrusted,
  removeTrusted
};
