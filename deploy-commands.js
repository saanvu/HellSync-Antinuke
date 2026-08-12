require('dotenv').config();
const { REST, Routes } = require('discord.js');
const { definitions } = require('./slashCommands');

if (!process.env.DISCORD_TOKEN || !process.env.CLIENT_ID) throw new Error('DISCORD_TOKEN and CLIENT_ID must be set in .env.');

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_TOKEN);
const route = process.env.GUILD_ID
  ? Routes.applicationGuildCommands(process.env.CLIENT_ID, process.env.GUILD_ID)
  : Routes.applicationCommands(process.env.CLIENT_ID);

rest.put(route, { body: definitions })
  .then(() => console.log(`Deployed ${definitions.length} ${process.env.GUILD_ID ? 'guild' : 'global'} slash commands.`))
  .catch((error) => { console.error('Failed to deploy slash commands:', error); process.exitCode = 1; });
