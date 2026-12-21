const fs = require('fs');
const path = require('path');
const {
    Client,
    Collection,
    GatewayIntentBits,
    Partials,
    ActivityType,
    REST,
    Routes
} = require('discord.js');

const CLONES_FILE = path.join(process.cwd(), 'data', 'clones.json');
const MAX_CLONES = 5;
const DEFAULT_ACCENT_COLOR = '#d8b8ff';
const CLONE_BLACKLISTED_COMMANDS = new Set(['clone-bot', 'trigger', 'afk', 'branding', 'mod-log', 'experimental-features']);

const activeClones = new Map();

function loadClones() {
    try {
        if (!fs.existsSync(CLONES_FILE)) {
            saveClones([]);
            return [];
        }
        const data = JSON.parse(fs.readFileSync(CLONES_FILE, 'utf-8'));
        return Array.isArray(data) ? data : [];
    } catch {
        return [];
    }
}

function saveClones(list) {
    const dir = path.dirname(CLONES_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(CLONES_FILE, JSON.stringify(list, null, 2), 'utf-8');
}

function getClonesByGuild(guildId) {
    const allClones = loadClones();
    if (!guildId) return allClones;

    let migrated = false;
    for (const bot of allClones) {
        if (!bot.guildId) {
            bot.guildId = guildId;
            migrated = true;
        }
    }
    if (migrated) saveClones(allClones);

    return allClones.filter((b) => b.guildId === guildId);
}

// Fetch all slash commands from the main bot (excluding blacklisted clone commands)
function getAvailableCommandsList(mainClient) {
    if (!mainClient?.commands) return [];
    const list = [];
    for (const [, cmd] of mainClient.commands) {
        if (CLONE_BLACKLISTED_COMMANDS.has(cmd.data.name)) continue;
        list.push({
            name: cmd.data.name,
            description: cmd.data.description || 'Slash command'
        });
    }
    return list;
}

function getBotDisplayName(botData, client = null) {
    return botData?.nickname || client?.user?.username || botData?.username || 'Bot';
}

function applyClonePresence(client, botData) {
    if (!client?.user) return;

    const validStatuses = ['online', 'idle', 'dnd', 'invisible'];
    const presenceStatus = validStatuses.includes(botData.status) ? botData.status : 'online';

    if (!botData.activityType || botData.activityType === 'None') {
        client.user.setPresence({
            status: presenceStatus,
            activities: []
        });
        return;
    }

    const typeMap = {
        Playing: ActivityType.Playing,
        Listening: ActivityType.Listening,
        Watching: ActivityType.Watching,
        Streaming: ActivityType.Streaming,
        Custom: ActivityType.Custom
    };

    const actType = typeMap[botData.activityType] ?? ActivityType.Playing;
    const actText = botData.activityText || getBotDisplayName(botData, client);

    if (actType === ActivityType.Streaming) {
        client.user.setPresence({
            status: presenceStatus,
            activities: [{ name: actText, type: ActivityType.Streaming, url: botData.twitchUrl }]
        });
    } else if (actType === ActivityType.Custom) {
        client.user.setPresence({
            status: presenceStatus,
            activities: [{ name: actText, type: ActivityType.Custom, state: actText }]
        });
    } else {
        client.user.setPresence({
            status: presenceStatus,
            activities: [{ name: actText, type: actType }]
        });
    }
}

async function imageUrlToDataUri(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to download image (${res.status})`);
    const mime = res.headers.get('content-type') || 'image/png';
    if (!mime.startsWith('image/')) throw new Error('The provided file/URL is not a valid image.');
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${mime};base64,${buf.toString('base64')}`;
}

async function syncCloneProfile(client, botData, guildId) {
    if (!client?.user) return;
    client.cloneConfig = botData;

    const targetGuildId = guildId || botData.guildId;
    const displayName = getBotDisplayName(botData, client);

    const userPatch = {};
    if (botData.avatarDataUri) {
        userPatch.avatar = botData.avatarDataUri;
    } else if (botData.avatarUrl) {
        userPatch.avatar = await imageUrlToDataUri(botData.avatarUrl).catch(() => undefined);
    }

    if (botData.bannerDataUri) {
        userPatch.banner = botData.bannerDataUri;
    } else if (botData.bannerUrl) {
        userPatch.banner = await imageUrlToDataUri(botData.bannerUrl).catch(() => undefined);
    }

    if (Object.keys(userPatch).length > 0) {
        await client.rest.patch('/users/@me', { body: userPatch }).catch((err) => {
            console.error(`[Sync Avatar/Banner Error - ${displayName}]:`, err.message);
        });
    }

    if (typeof botData.bio === 'string') {
        await client.rest
            .patch('/applications/@me', {
                body: { description: botData.bio.slice(0, 400) }
            })
            .catch((err) => {
                console.error(`[Sync Bio Error - ${displayName}]:`, err.message);
            });
    }

    if (targetGuildId) {
        const guild = client.guilds.cache.get(targetGuildId);
        if (guild) {
            const me = await guild.members.fetchMe().catch(() => null);
            if (me) {
                await me.setNickname(botData.nickname || null).catch(() => {});
            }
        }
    }

    applyClonePresence(client, botData);
}

// Deploy selected commands in botData.deployedCommands (supports '__ALL__' for everything)
async function deployCommandsToClone(botData, appId, mainClient, guildId = null) {
    if (!mainClient?.commands) return { success: false, count: 0, deployed: [] };

    const botName = getBotDisplayName(botData);
    const targetGuildId = guildId || botData.guildId;

    const hasCustomSelection =
        Array.isArray(botData.deployedCommands) &&
        !botData.deployedCommands.includes('__ALL__');
    const selectedSet = hasCustomSelection ? new Set(botData.deployedCommands) : null;

    function replaceBrandInCommand(obj) {
        if (!obj) return obj;
        if (typeof obj === 'string') {
            return obj.replace(/PremierFusion/gi, botName);
        }
        if (Array.isArray(obj)) {
            return obj.map(replaceBrandInCommand);
        }
        if (typeof obj === 'object') {
            for (const key of Object.keys(obj)) {
                obj[key] = replaceBrandInCommand(obj[key]);
            }
        }
        return obj;
    }

    const commandsPayload = [];
    const deployedNames = [];

    for (const [, cmd] of mainClient.commands) {
        if (CLONE_BLACKLISTED_COMMANDS.has(cmd.data.name)) continue;
        if (selectedSet && !selectedSet.has(cmd.data.name)) continue;

        const json = replaceBrandInCommand(cmd.data.toJSON());
        json.integration_types = [0];
        json.contexts = [0, 1];
        commandsPayload.push(json);
        deployedNames.push(cmd.data.name);
    }

    const rest = new REST().setToken(botData.token);

    try {
        if (targetGuildId) {
            await rest.put(Routes.applicationGuildCommands(appId, targetGuildId), { body: [] }).catch(() => {});
        }
        await rest.put(Routes.applicationCommands(appId), { body: commandsPayload });
        console.log(`✅ [Commands Synced] ${commandsPayload.length} commands (${deployedNames.join(', ') || 'None'}) updated for ${botName}`);
        return { success: true, count: commandsPayload.length, deployed: deployedNames };
    } catch (err) {
        console.error(`[Clone Deploy Error - ${appId}]:`, err.message);
        return { success: false, count: 0, deployed: [], error: err.message };
    }
}

async function syncApplicationEmojis(mainClient, cloneClient) {
    try {
        const mainAppId = mainClient.user.id;
        const cloneAppId = cloneClient.user.id;

        const mainRes = await mainClient.rest.get(`/applications/${mainAppId}/emojis`);
        const mainEmojis = mainRes?.items || [];
        if (mainEmojis.length === 0) return {};

        const cloneRes = await cloneClient.rest.get(`/applications/${cloneAppId}/emojis`);
        const cloneEmojis = cloneRes?.items || [];

        const emojiMap = {};

        for (const emoji of mainEmojis) {
            let existing = cloneEmojis.find((e) => e.name === emoji.name);

            if (!existing) {
                const ext = emoji.animated ? 'gif' : 'png';
                const cdnUrl = `https://cdn.discordapp.com/emojis/${emoji.id}.${ext}?size=128&quality=lossless`;

                const imgRes = await fetch(cdnUrl);
                if (!imgRes.ok) continue;
                const buf = Buffer.from(await imgRes.arrayBuffer());
                const mime = emoji.animated ? 'image/gif' : 'image/png';
                const dataUri = `data:${mime};base64,${buf.toString('base64')}`;

                existing = await cloneClient.rest
                    .post(`/applications/${cloneAppId}/emojis`, {
                        body: { name: emoji.name, image: dataUri }
                    })
                    .catch((err) => {
                        console.error(`[Auto-Copy Emoji failed: ${emoji.name}]`, err.message);
                        return null;
                    });

                if (existing) {
                    console.log(`✨ [Emoji Copied] :${emoji.name}: -> ${cloneClient.user.username}`);
                }
            }

            if (existing) {
                const prefix = existing.animated ? '<a:' : '<:';
                emojiMap[existing.name] = `${prefix}${existing.name}:${existing.id}>`;
            }
        }

        cloneClient.customEmojis = emojiMap;
        return emojiMap;
    } catch (err) {
        console.error('[Sync Application Emojis Error]:', err.message);
        return {};
    }
}

function getEmojis(client) {
    const defaults = {
        youtube: '<:youtube:1570690779423313993>',
        instagram: '<:instagram:1570691672420122635>',
        tiktok: '<:tiktok:1570690759718600764>',
        discord_animated: '<a:discord_animated:1565881272637591672>',
        sociabuzz: '<:sociabuzz:1570690625093898330>',
        saweria: '<:saweria:1570690331433767082>',
        paypal: '<:paypal:1570690623198076938>',
        github: '<:github:1570689223567351899>',
        green_tick: '<:green_tick:1552640231239323668>',
        red_tick: '<:red_tick:1552640233164771338>',
        ticket: '<:ticket:1570690329441734728>'
    };

    return {
        ...defaults,
        ...(client?.customEmojis || {})
    };
}

function attachCloneAutoTransform(cloneClient, botData) {
    const defaultHexInt = parseInt(DEFAULT_ACCENT_COLOR.replace('#', ''), 16);

    function transformPayload(obj) {
        if (!obj) return obj;

        const activeHex = cloneClient.cloneConfig?.accentColor || botData.accentColor;
        const cloneHexInt = activeHex
            ? parseInt(activeHex.replace('#', ''), 16)
            : defaultHexInt;

        if (typeof obj === 'string') {
            const emojiMap = cloneClient.customEmojis || {};
            let transformed = obj.replace(/<(a?):([a-zA-Z0-9_]+):\d+>/g, (match, animated, name) => {
                return emojiMap[name] || match;
            });

            const activeName =
                cloneClient.cloneConfig?.nickname ||
                botData.nickname ||
                cloneClient.user?.username ||
                botData.username;

            if (activeName) {
                transformed = transformed.replace(
                    /(https?:\/\/[^\s)]+)|PremierFusion/gi,
                    (match, url) => (url ? url : activeName)
                );
            }
            return transformed;
        }

        if (Array.isArray(obj)) {
            return obj.map(transformPayload);
        }

        if (typeof obj === 'object') {
            for (const key of Object.keys(obj)) {
                if (key === 'color' && obj[key] === defaultHexInt) {
                    obj[key] = cloneHexInt;
                } else {
                    obj[key] = transformPayload(obj[key]);
                }
            }
        }
        return obj;
    }

    const originalRequest = cloneClient.rest.request.bind(cloneClient.rest);
    cloneClient.rest.request = async function (options) {
        if (options?.body && typeof options.body === 'object' && !(options.body instanceof Uint8Array)) {
            options.body = transformPayload(options.body);
        }
        return originalRequest(options);
    };
}

async function startCloneInstance(botData, mainClient, guildId = null) {
    if (activeClones.has(botData.id)) {
        const oldClient = activeClones.get(botData.id);
        oldClient.destroy();
        activeClones.delete(botData.id);
    }

    const effectiveGuildId = guildId || botData.guildId || null;

    const cloneClient = new Client({
        intents: [
            GatewayIntentBits.Guilds,
            GatewayIntentBits.GuildMembers,
            GatewayIntentBits.GuildMessages,
            GatewayIntentBits.MessageContent
        ],
        partials: [Partials.Channel]
    });

    cloneClient.commands = mainClient.commands;
    cloneClient.cooldowns = new Collection();
    cloneClient.cloneConfig = botData;
    cloneClient.mainClient = mainClient;
    attachCloneAutoTransform(cloneClient, botData);

    cloneClient.once('clientReady', async () => {
        // Simpan username asli bot ke JSON jika belum ada atau berubah
        const allClones = loadClones();
        const idx = allClones.findIndex((b) => b.id === botData.id);
        if (idx !== -1 && allClones[idx].username !== cloneClient.user.username) {
            allClones[idx].username = cloneClient.user.username;
            saveClones(allClones);
        }
        botData.username = cloneClient.user.username;

        const displayName = getBotDisplayName(botData, cloneClient);
        console.log(`🤖 [Clone Active] ${cloneClient.user.tag} (${displayName})`);
        await syncApplicationEmojis(mainClient, cloneClient);
        await syncCloneProfile(cloneClient, botData, effectiveGuildId);
        await deployCommandsToClone(botData, cloneClient.user.id, mainClient, effectiveGuildId);
    });

    cloneClient.on('interactionCreate', async (interaction) => {
        if (interaction.isChatInputCommand() && CLONE_BLACKLISTED_COMMANDS.has(interaction.commandName)) return;
        const eventFile = require.cache[require.resolve('../events/interactionCreate')];
        if (eventFile?.exports?.handleInteraction) {
            await eventFile.exports.handleInteraction(interaction, cloneClient);
        }
    });

    // Bot kloningan hanya merespons AI Chat (@mention / reply langsung ke kloningan)
    cloneClient.on('messageCreate', async (message) => {
        if (message.author?.bot || !message.guild) return;

        try {
            const aiChatMod = require('../events/aiChat');
            const aiChatEvent = aiChatMod?.default || aiChatMod;
            if (typeof aiChatEvent?.execute === 'function') {
                await aiChatEvent.execute(message, cloneClient);
            } else if (typeof aiChatEvent === 'function') {
                await aiChatEvent(message, cloneClient);
            }
        } catch (err) {
            console.error(`⚠️ [Clone aiChat Error - ${getBotDisplayName(botData, cloneClient)}]:`, err.message);
        }
    });

    cloneClient.on('error', (err) => {
        console.error(`⚠️ [Clone Error - ${getBotDisplayName(botData, cloneClient)}]:`, err.message);
    });

    cloneClient.on('shardDisconnect', () => {
        const displayName = getBotDisplayName(botData, cloneClient);
        console.warn(`🔄 [Clone Disconnect] ${displayName} disconnected, attempting to reconnect in 10 seconds...`);
        setTimeout(async () => {
            const latestData = loadClones().find((b) => b.id === botData.id);
            if (latestData) {
                await startCloneInstance(latestData, mainClient, effectiveGuildId).catch((e) => {
                    console.error(`❌ Failed to reconnect ${getBotDisplayName(latestData)}:`, e.message);
                });
            }
        }, 10000);
    });

    await cloneClient.login(botData.token);
    activeClones.set(botData.id, cloneClient);
    return cloneClient;
}

async function stopCloneInstance(botId) {
    const client = activeClones.get(botId);
    if (client) {
        client.destroy();
        activeClones.delete(botId);
    }
}

async function bootAllClones(mainClient) {
    const clones = loadClones();
    for (const botData of clones) {
        try {
            await startCloneInstance(botData, mainClient, botData.guildId || null);
        } catch (err) {
            console.error(`❌ Failed to start cloned bot "${getBotDisplayName(botData)}":`, err.message);
        }
    }
}

let autoRefreshInterval = null;

function startCloneAutoRefresh(mainClient, intervalMs = 60_000) {
    if (autoRefreshInterval) clearInterval(autoRefreshInterval);

    autoRefreshInterval = setInterval(async () => {
        const clones = loadClones();
        for (const botData of clones) {
            const client = activeClones.get(botData.id);
            if (!client || !client.isReady()) {
                console.warn(`🔄 [Auto-Refresh] "${getBotDisplayName(botData)}" tidak aktif, mencoba menghidupkan ulang...`);
                try {
                    await startCloneInstance(botData, mainClient, botData.guildId || null);
                } catch (err) {
                    console.error(`❌ [Auto-Refresh Failed] "${getBotDisplayName(botData)}":`, err.message);
                }
            }
        }
    }, intervalMs);
}

module.exports = {
    MAX_CLONES,
    DEFAULT_ACCENT_COLOR,
    CLONE_BLACKLISTED_COMMANDS,
    activeClones,
    loadClones,
    saveClones,
    getClonesByGuild,
    getAvailableCommandsList,
    applyClonePresence,
    syncCloneProfile,
    deployCommandsToClone,
    imageUrlToDataUri,
    syncApplicationEmojis,
    getEmojis,
    attachCloneAutoTransform,
    startCloneInstance,
    stopCloneInstance,
    bootAllClones,
    startCloneAutoRefresh
};