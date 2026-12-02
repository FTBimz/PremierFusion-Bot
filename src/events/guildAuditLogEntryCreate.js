const { Events, AuditLogEvent, EmbedBuilder } = require('discord.js');
const { getGuildConfig, incrementCase } = require('../utils/modLogStorage');

module.exports = {
    name: Events.GuildAuditLogEntryCreate,
    async execute(auditLogEntry, guild) {
        const config = getGuildConfig(guild.id);
        if (!config.enabled || !config.channelId) return;

        const { action, executor, target, reason, changes } = auditLogEntry;

        let actionTitle = null;
        let embedColor = '#2b2d31';
        let expiresTimestamp = null;
        let isAutoMod = false;
        let isAutomaticUnmute = false;

        // 1. Ban
        if (action === AuditLogEvent.MemberBanAdd) {
            actionTitle = 'Ban';
            embedColor = '#ed4245';
        }
        // 2. Unban
        else if (action === AuditLogEvent.MemberBanRemove) {
            actionTitle = 'Unban';
            embedColor = '#2ecc71';
        }
        // 3. Kick
        else if (action === AuditLogEvent.MemberKick) {
            actionTitle = 'Kick';
            embedColor = '#fee75c';
        }
        // 4. Timeout (Mute / Unmute)
        else if (action === AuditLogEvent.MemberUpdate) {
            const timeoutChange = changes?.find(c => c.key === 'communication_disabled_until');
            if (!timeoutChange) return;

            if (timeoutChange.new) {
                actionTitle = 'Mute';
                embedColor = '#ed4245';
                const unixSeconds = Math.floor(new Date(timeoutChange.new).getTime() / 1000);
                expiresTimestamp = `<t:${unixSeconds}:F>`;
            } else if (timeoutChange.old && !timeoutChange.new) {
                actionTitle = 'Unmute';
                embedColor = '#2ecc71';
                // Jika tidak ada executor atau target sama dengan executor, berarti durasi habis otomatis
                if (!executor || (target && executor.id === target.id)) {
                    isAutomaticUnmute = true;
                }
            }
        }
        // 5. AutoMod Timeout
        else if (action === AuditLogEvent.AutoModerationUserCommunicationDisabled) {
            actionTitle = 'Mute [AutoMod]';
            embedColor = '#ed4245';
            isAutoMod = true;
        }

        // Abaikan jenis audit log lain di luar moderasi member
        if (!actionTitle || !target) return;

        const logChannel = guild.channels.cache.get(config.channelId) || await guild.channels.fetch(config.channelId).catch(() => null);
        if (!logChannel) return;

        // Pastikan data user target & moderator lengkap
        const targetUser = target.username ? target : await guild.client.users.fetch(target.id).catch(() => null);
        const targetName = targetUser ? targetUser.username : 'Unknown User';
        const targetField = `${targetName} (<@!${target.id}>)\n\`${target.id}\``;

        let moderatorField = 'System (automatic)';
        if (isAutomaticUnmute) {
            moderatorField = `${guild.client.user.username} (automatic)`;
        } else if (executor) {
            const execUser = executor.username ? executor : await guild.client.users.fetch(executor.id).catch(() => null);
            const execName = execUser ? execUser.username : 'Unknown Moderator';
            if (isAutoMod) {
                moderatorField = `${execUser ? execUser.tag : execName} (AutoMod)`;
            } else {
                moderatorField = `${execName} (<@${executor.id}>)\n\`${executor.id}\``;
            }
        }

        const caseNumber = incrementCase(guild.id);
        const finalReason = reason || (isAutomaticUnmute ? 'Mute duration expired' : 'No reason provided');

        const embed = new EmbedBuilder()
            .setColor(embedColor)
            .setTitle(`Case #${caseNumber} | ${actionTitle}`)
            .addFields(
                { name: 'User', value: targetField, inline: true },
                { name: 'Moderator', value: moderatorField, inline: true }
            )
            .setTimestamp();

        if (expiresTimestamp) {
            embed.addFields({ name: 'Expires', value: expiresTimestamp, inline: false });
        }

        embed.addFields({ name: 'Reason', value: finalReason, inline: false });

        // Kirim ke channel publik tanpa men-ping user/moderator
        await logChannel.send({
            embeds: [embed],
            allowedMentions: { parse: [] }
        }).catch(err => console.error('[ModLog] Failed to send log:', err));
    }
};