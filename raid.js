require('dotenv').config();
const { Client, GatewayIntentBits, Partials, Collection, PermissionsBitField } = require('discord.js');
const { getGuildTrusted } = require('./trustedStore');
const { RiskEngine } = require('./security/engine');
const { AuditDetector } = require('./security/detector');
const { guild, persist } = require('./security/store');
const { getLogChannel } = require('./security/logger');
const { definitions: slashCommandDefinitions, executeSlash } = require('./slashCommands');

const PREFIX = process.env.PREFIX || 'hs!';
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildModeration, GatewayIntentBits.GuildEmojisAndStickers, GatewayIntentBits.MessageContent], partials: [Partials.Channel, Partials.Message, Partials.User, Partials.GuildMember] });
client.commands = new Collection();
const engine = new RiskEngine(client); new AuditDetector(client, engine).bind();
const messageCounters = new Map();

function trusted(guildObject, userId) { return userId === guildObject.ownerId || getGuildTrusted(guildObject.id).includes(userId); }
async function logTimeout(guildObject, target, reason) {
  const channel = await getLogChannel(guildObject, client); if (channel) await channel.send(`Timed out <@${target.id}>: ${reason}`).catch(() => {});
}
client.once('ready', async () => {
  console.log(`HellSync online as ${client.user.tag} across ${client.guilds.cache.size} server(s).`);
  try {
    if (process.env.GUILD_ID) {
      const guild = await client.guilds.fetch(process.env.GUILD_ID);
      await guild.commands.set(slashCommandDefinitions);
      console.log(`Registered ${slashCommandDefinitions.length} slash commands in guild ${guild.id}.`);
    } else {
      await client.application.commands.set(slashCommandDefinitions);
      console.log(`Registered ${slashCommandDefinitions.length} global slash commands.`);
    }
  } catch (error) {
    console.error('Failed to register slash commands:', error);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  try { await executeSlash(interaction); }
  catch (error) {
    console.error('Slash command failed:', error);
    const response = { content: 'That command could not be completed. Check my permissions and try again.', ephemeral: true };
    if (interaction.replied || interaction.deferred) await interaction.followUp(response).catch(() => {});
    else await interaction.reply(response).catch(() => {});
  }
});

client.on('messageCreate', async (message) => {
  if (!message.guild || message.author.bot) return;
  const record = guild(message.guild.id);
  if (record.settings.antispamEnabled && !trusted(message.guild, message.author.id) && !message.content.startsWith(PREFIX)) {
    const now = Date.now(); const key = `${message.guild.id}:${message.author.id}`; const state = messageCounters.get(key) || { count: 0, startedAt: now };
    if (now - state.startedAt > 7_000) { state.count = 0; state.startedAt = now; } state.count += 1; messageCounters.set(key, state);
    if (state.count === 5) await message.reply('Please slow down, you are sending messages too quickly.').catch(() => {});
    if (state.count >= 7) { state.count = 0; const member = await message.guild.members.fetch(message.author.id).catch(() => null); if (member?.moderatable) { await member.timeout(60_000, 'HellSync anti-spam'); await logTimeout(message.guild, member, 'Automatic anti-spam'); } }
  }
  if (!message.content.startsWith(PREFIX)) return;
  const args = message.content.slice(PREFIX.length).trim().split(/\s+/); const command = (args.shift() || '').toLowerCase();
  if (command === 'antispam' || command === 'antinuke') {
    if (message.author.id !== message.guild.ownerId) return message.channel.send('Only the server owner can change this setting.');
    const enabled = args[0]?.toLowerCase() === 'on'; if (!['on', 'off'].includes(args[0]?.toLowerCase())) return message.channel.send(`Usage: \`${command} on|off\``);
    if (command === 'antispam') record.settings.antispamEnabled = enabled; else record.config.enabled = enabled; persist(); return message.channel.send(`${command} is now **${enabled ? 'ON' : 'OFF'}**.`);
  }
  if (command === 'untimeout') {
    if (!message.member.permissions.has(PermissionsBitField.Flags.ModerateMembers)) return message.channel.send('You need the **Moderate Members** permission.');
    const target = message.mentions.members.first(); if (!target) return message.channel.send('Usage: `hs!untimeout @user [reason]`');
    const reason = args.slice(1).join(' ') || 'No reason provided'; await target.timeout(null, `Timeout removed: ${reason}`); return message.channel.send(`Removed timeout for ${target.user.tag}.`);
  }
  if (command === 'securityhistory') { const target = message.mentions.users.first() || message.author; const user = guild(message.guild.id).users[target.id]; return message.channel.send(user ? `<@${target.id}> — risk: **${user.risk}**, peak: **${user.highestRisk}**, incidents: **${user.totalIncidents}**, punishments: **${user.punishments.length}**.` : 'No security history found.'); }
  if (command === 'addtrusted') return require('./addtrusted')(client, message, args);
  if (command === 'removetrusted') return require('./removetrusted')(client, message, args);
  if (command === 'trustedlist') return require('./trustedlist')(client, message, args);
  if (command === 'config') return require('./config')(client, message, args);
});
client.on('error', (error) => console.error('Discord client error:', error));
process.on('unhandledRejection', (error) => console.error('Unhandled rejection:', error));
process.on('uncaughtException', (error) => console.error('Uncaught exception:', error));
if (!process.env.DISCORD_TOKEN) throw new Error('Missing DISCORD_TOKEN in .env.');
client.login(process.env.DISCORD_TOKEN);
