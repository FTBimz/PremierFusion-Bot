const { ActivityType } = require('discord.js');

module.exports = {
    name: 'ready',
    once: true,
    execute(client) {
        console.log(`[PremierFusion] Logged in successfully as ${client.user.tag}`);

        const updateStatus = () => {
            client.user.setPresence({
                activities: [
                    {
                        name: 'Back to Business',
                        state: 'Back to Business',
                        type: ActivityType.Custom,
                    },
                ],
                status: 'online',
            });
        };

        updateStatus();
        // Refresh status setiap 10 menit agar tidak hilang saat Discord reconnect
        setInterval(updateStatus, 10 * 60 * 1000);
    }
};