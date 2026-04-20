const NodeHelper = require("node_helper");
const dgram = require("dgram");

module.exports = NodeHelper.create({

    start: function () {
        console.log(`Starting node_helper for: ${this.name}`);
        this.msgIdCounter = 0;
    },

    /**
     * Send a UDP JSON-RPC command to the Marstek device and return the result.
     */
    sendUdpCommand: function (host, port, method, params, timeout) {
        return new Promise((resolve, reject) => {
            const client = dgram.createSocket("udp4");
            const msgId = ++this.msgIdCounter % 1000000;
            const payload = JSON.stringify({
                id: msgId,
                method: method,
                params: params || { id: 0 },
            });

            let timer = null;
            let resolved = false;

            const cleanup = () => {
                if (timer) clearTimeout(timer);
                try { client.close(); } catch (_) { /* ignore */ }
            };

            client.on("message", (data) => {
                if (resolved) return;
                try {
                    const msg = JSON.parse(data.toString());
                    if (msg.id === msgId) {
                        resolved = true;
                        cleanup();
                        if (msg.error) {
                            reject(new Error(`API error ${msg.error.code}: ${msg.error.message}`));
                        } else {
                            resolve(msg.result || null);
                        }
                    }
                } catch (err) {
                    // Ignore parse errors from other UDP traffic
                }
            });

            client.on("error", (err) => {
                if (!resolved) {
                    resolved = true;
                    cleanup();
                    reject(err);
                }
            });

            timer = setTimeout(() => {
                if (!resolved) {
                    resolved = true;
                    cleanup();
                    reject(new Error(`Timeout waiting for ${method}`));
                }
            }, timeout);

            client.send(payload, 0, payload.length, port, host, (err) => {
                if (err && !resolved) {
                    resolved = true;
                    cleanup();
                    reject(err);
                }
            });
        });
    },

    /**
     * Fetch all status data from the Marstek device.
     */
    async fetchMarstekData(config) {
        const host = config.ip;
        const port = config.port || 30000;
        const timeout = config.fetchTimeout || 10000;
        const data = {};

        const delay = (ms) => new Promise((r) => setTimeout(r, ms));

        // ES.GetStatus — primary data source (SOC, capacity, power, grid, solar, energy)
        // Official API fields: bat_soc, bat_cap, pv_power, ongrid_power, offgrid_power,
        //   bat_power, total_pv_energy, total_grid_output_energy, total_grid_input_energy, total_load_energy
        try {
            data.es = await this.sendUdpCommand(host, port, "ES.GetStatus", { id: 0 }, timeout);
        } catch (err) {
            console.warn(`MMM-Marstek: ES.GetStatus failed: ${err.message}`);
        }

        await delay(1000);

        // Bat.GetStatus — battery details (temp, remaining/rated capacity, charge flags)
        // Official API fields: soc, charg_flag, dischrg_flag, bat_temp, bat_capacity, rated_capacity
        try {
            data.battery = await this.sendUdpCommand(host, port, "Bat.GetStatus", { id: 0 }, timeout);
        } catch (err) {
            console.warn(`MMM-Marstek: Bat.GetStatus failed: ${err.message}`);
        }

        await delay(1000);

        // ES.GetMode — operating mode + also returns bat_soc, ongrid/offgrid power, CT data
        // Official API fields: mode, ongrid_power, offgrid_power, bat_soc, ct_state,
        //   a_power, b_power, c_power, total_power, input_energy, output_energy
        try {
            data.mode = await this.sendUdpCommand(host, port, "ES.GetMode", { id: 0 }, timeout);
        } catch (err) {
            console.warn(`MMM-Marstek: ES.GetMode failed: ${err.message}`);
        }

        await delay(1000);

        // Marstek.GetDevice — device info
        try {
            data.device = await this.sendUdpCommand(host, port, "Marstek.GetDevice", { ble_mac: "0" }, timeout);
        } catch (err) {
            console.warn(`MMM-Marstek: Marstek.GetDevice failed: ${err.message}`);
        }

        // EM.GetStatus — energy meter / CT clamp data
        // Official API fields: ct_state, a_power, b_power, c_power, total_power,
        //   input_energy (*0.1 Wh), output_energy (*0.1 Wh)
        if (config.showCT) {
            await delay(1000);
            try {
                data.em = await this.sendUdpCommand(host, port, "EM.GetStatus", { id: 0 }, timeout);
            } catch (err) {
                console.warn(`MMM-Marstek: EM.GetStatus failed: ${err.message}`);
            }
        }

        return data;
    },

    socketNotificationReceived: async function (notification, payload) {
        if (notification === "GET_MARSTEK_DATA") {
            try {
                const data = await this.fetchMarstekData(payload);
                this.sendSocketNotification("MARSTEK_DATA_RESULT", data);
            } catch (err) {
                console.error(`MMM-Marstek: Error fetching data: ${err.message}`);
                this.sendSocketNotification("MARSTEK_DATA_ERROR", { error: err.message });
            }
        }
    },
});
