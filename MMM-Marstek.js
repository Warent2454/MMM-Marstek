Module.register("MMM-Marstek", {

    defaults: {
        ip: null,                   // REQUIRED: IP address of your Marstek battery
        port: 30000,                // UDP port (default 30000)
        updateInterval: 60000,      // Update every 60 seconds
        fetchTimeout: 10000,        // UDP command timeout in ms
        maxWidth: "500px",
        showBatteryBar: true,       // Show visual SOC bar
        showPower: true,            // Show battery charge/discharge power
        showSolar: true,            // Show solar/PV power
        showGrid: true,             // Show grid import/export power
        showTemperature: true,      // Show battery temperature
        showMode: true,             // Show operating mode
        showEnergy: true,           // Show lifetime energy counters
        showCT: false,              // Show CT/energy meter data
        showDeviceInfo: false,      // Show model & firmware in footer
    },

    getStyles: function () {
        return ["MMM-Marstek.css"];
    },

    getTranslations: function () {
        return {
            en: "translations/en.json",
            nl: "translations/nl.json",
            de: "translations/de.json",
            fr: "translations/fr.json",
        };
    },

    start: function () {
        Log.info(`Starting module: ${this.name}`);
        this.marstekData = null;
        this.loaded = false;
        this.error = null;

        if (!this.config.ip) {
            this.error = "No IP address configured";
            return;
        }

        this.scheduleUpdate();
    },

    scheduleUpdate: function () {
        this.getData();
        this.updateTimer = setInterval(() => {
            this.getData();
        }, this.config.updateInterval);
    },

    stop: function () {
        if (this.updateTimer) clearInterval(this.updateTimer);
    },

    getData: function () {
        this.sendSocketNotification("GET_MARSTEK_DATA", this.config);
    },

    socketNotificationReceived: function (notification, payload) {
        if (notification === "MARSTEK_DATA_RESULT") {
            this.marstekData = payload;
            this.loaded = true;
            this.error = null;
            this.updateDom();
        } else if (notification === "MARSTEK_DATA_ERROR") {
            this.error = payload.error;
            this.updateDom();
        }
    },

    formatNumber: function (num, decimals) {
        if (num === null || num === undefined) return "—";
        decimals = decimals !== undefined ? decimals : 0;
        const lang = config.language || "en";
        try {
            return new Intl.NumberFormat(lang, {
                minimumFractionDigits: decimals,
                maximumFractionDigits: decimals,
            }).format(num);
        } catch (_) {
            return Number(num).toFixed(decimals);
        }
    },

    wToKw: function (watts) {
        if (watts === null || watts === undefined) return null;
        return watts / 1000;
    },

    whToKwh: function (wh) {
        if (wh === null || wh === undefined) return null;
        return wh / 1000;
    },

    // Get SOC — check ES.GetStatus (bat_soc), then ES.GetMode (bat_soc), then Bat.GetStatus (soc)
    getSOC: function () {
        const es = this.marstekData?.es || {};
        const mode = this.marstekData?.mode || {};
        const bat = this.marstekData?.battery || {};
        if (es.bat_soc !== undefined && es.bat_soc !== null) return es.bat_soc;
        if (mode.bat_soc !== undefined && mode.bat_soc !== null) return mode.bat_soc;
        if (bat.soc !== undefined && bat.soc !== null) return Number(bat.soc);
        return null;
    },

    // Get operating mode string from ES.GetMode response
    getMode: function () {
        const mode = this.marstekData?.mode || {};
        return mode.mode || null;
    },

    // Get battery power from ES.GetStatus (bat_power)
    // Fallback: estimate from energy balance (positive = charging, negative = discharging)
    // ongrid_power positive = inverter pushing power to AC side (discharge)
    getBatteryPower: function () {
        const es = this.marstekData?.es || {};
        if (es.bat_power !== undefined && es.bat_power !== null) return es.bat_power;
        // Estimate: bat_power = pv - ongrid - offgrid
        if (es.ongrid_power !== undefined && es.pv_power !== undefined) {
            return (es.pv_power || 0) - es.ongrid_power - (es.offgrid_power || 0);
        }
        return null;
    },

    getBatteryState: function () {
        const power = this.getBatteryPower();
        if (power !== null) {
            if (power > 0) return "charging";
            if (power < 0) return "discharging";
            return "idle";
        }
        return "passive";
    },

    getBatteryIcon: function () {
        const soc = this.getSOC();
        if (soc === null) return "fa-battery-empty";
        if (soc >= 90) return "fa-battery-full";
        if (soc >= 60) return "fa-battery-three-quarters";
        if (soc >= 35) return "fa-battery-half";
        if (soc >= 10) return "fa-battery-quarter";
        return "fa-battery-empty";
    },

    getSOCClass: function () {
        const soc = this.getSOC();
        if (soc === null) return "";
        if (soc >= 60) return "soc-good";
        if (soc >= 25) return "soc-medium";
        return "soc-low";
    },

    getDom: function () {
        const wrapper = document.createElement("div");
        wrapper.className = "marstek-wrapper";
        wrapper.style.maxWidth = this.config.maxWidth;

        if (this.error) {
            wrapper.innerHTML = `<span class="marstek-error"><i class="fa-solid fa-triangle-exclamation"></i>&nbsp;${this.error}</span>`;
            return wrapper;
        }

        if (!this.loaded) {
            wrapper.innerHTML = this.translate("LOADING");
            wrapper.classList.add("bright", "light", "small");
            return wrapper;
        }

        const d = this.marstekData;
        const battery = d.battery || {};
        const es = d.es || {};
        const mode = d.mode || {};
        const device = d.device || {};
        const em = d.em || {};

        const table = document.createElement("table");
        table.className = "small marstek-table";

        // --- Battery SOC ---
        const soc = this.getSOC();
        if (soc !== undefined && soc !== null) {
            const socRow = document.createElement("tr");
            socRow.className = "marstek-soc-row";
            socRow.appendChild(this.createCell(
                `<i class="fa-solid ${this.getBatteryIcon()}"></i>&nbsp;${this.translate("SOC")}`,
                "marstek-label"
            ));
            socRow.appendChild(this.createCell(
                `${this.formatNumber(soc)}%`,
                `marstek-value ${this.getSOCClass()}`
            ));
            table.appendChild(socRow);
        }

        // --- Visual SOC bar ---
        if (this.config.showBatteryBar && soc !== undefined && soc !== null) {
            const barRow = document.createElement("tr");
            const barCell = document.createElement("td");
            barCell.setAttribute("colspan", "2");
            barCell.className = "marstek-bar-cell";
            const barOuter = document.createElement("div");
            barOuter.className = "marstek-bar-outer";
            const barInner = document.createElement("div");
            barInner.className = `marstek-bar-inner ${this.getSOCClass()}`;
            barInner.style.width = `${Math.min(100, Math.max(0, soc))}%`;
            barOuter.appendChild(barInner);
            barCell.appendChild(barOuter);
            barRow.appendChild(barCell);
            table.appendChild(barRow);
        }

        // --- Battery State ---
        const state = this.getBatteryState();
        {
            const stateRow = document.createElement("tr");
            stateRow.className = "marstek-state-row";
            let stateIcon = "fa-circle-pause";
            let stateText = this.translate("IDLE");
            if (state === "charging") {
                stateIcon = "fa-bolt";
                stateText = this.translate("CHARGING");
            } else if (state === "discharging") {
                stateIcon = "fa-arrow-right-from-bracket";
                stateText = this.translate("DISCHARGING");
            } else if (state === "passive") {
                stateIcon = "fa-moon";
                stateText = this.translate("PASSIVE");
            }
            stateRow.appendChild(this.createCell(
                `<i class="fa-solid ${stateIcon}"></i>&nbsp;${this.translate("STATE")}`,
                "marstek-label"
            ));
            stateRow.appendChild(this.createCell(stateText, "marstek-value"));
            table.appendChild(stateRow);
        }

        // --- Battery Power ---
        const batPower = this.getBatteryPower();
        if (this.config.showPower && batPower !== null) {
            const powerRow = document.createElement("tr");
            powerRow.className = "marstek-power-row";
            powerRow.appendChild(this.createCell(
                `<i class="fa-solid fa-bolt-lightning"></i>&nbsp;${this.translate("POWER")}`,
                "marstek-label"
            ));
            const absPower = Math.abs(batPower);
            let powerText;
            if (absPower >= 1000) {
                powerText = `${this.formatNumber(this.wToKw(absPower), 2)} kW`;
            } else {
                powerText = `${this.formatNumber(absPower)} W`;
            }
            powerRow.appendChild(this.createCell(powerText, "marstek-value"));
            table.appendChild(powerRow);
        }

        // --- Solar Power ---
        if (this.config.showSolar && es.pv_power !== undefined) {
            const pvRow = document.createElement("tr");
            pvRow.className = "marstek-pv-row";
            pvRow.appendChild(this.createCell(
                `<i class="fa-solid fa-sun"></i>&nbsp;${this.translate("SOLAR")}`,
                "marstek-label"
            ));
            const pvPower = es.pv_power || 0;
            let pvText;
            if (pvPower >= 1000) {
                pvText = `${this.formatNumber(this.wToKw(pvPower), 2)} kW`;
            } else {
                pvText = `${this.formatNumber(pvPower)} W`;
            }
            pvRow.appendChild(this.createCell(pvText, "marstek-value"));
            table.appendChild(pvRow);
        }

        // --- Grid Power ---
        if (this.config.showGrid && es.ongrid_power !== undefined) {
            const gridRow = document.createElement("tr");
            gridRow.className = "marstek-grid-row";
            const gridPower = es.ongrid_power || 0;
            const gridLabel = gridPower >= 0 ? this.translate("GRID_IMPORT") : this.translate("GRID_EXPORT");
            const gridIcon = gridPower >= 0 ? "fa-plug-circle-bolt" : "fa-plug-circle-plus";
            gridRow.appendChild(this.createCell(
                `<i class="fa-solid ${gridIcon}"></i>&nbsp;${gridLabel}`,
                "marstek-label"
            ));
            const absGrid = Math.abs(gridPower);
            let gridText;
            if (absGrid >= 1000) {
                gridText = `${this.formatNumber(this.wToKw(absGrid), 2)} kW`;
            } else {
                gridText = `${this.formatNumber(absGrid)} W`;
            }
            gridRow.appendChild(this.createCell(gridText, "marstek-value"));
            table.appendChild(gridRow);
        }

        // --- Temperature (from Bat.GetStatus: bat_temp) ---
        if (this.config.showTemperature && battery.bat_temp !== undefined && battery.bat_temp !== null) {
            const tempRow = document.createElement("tr");
            tempRow.className = "marstek-temp-row";
            tempRow.appendChild(this.createCell(
                `<i class="fa-solid fa-temperature-half"></i>&nbsp;${this.translate("TEMP")}`,
                "marstek-label"
            ));
            tempRow.appendChild(this.createCell(
                `${this.formatNumber(battery.bat_temp, 1)} °C`,
                "marstek-value"
            ));
            table.appendChild(tempRow);
        }

        // --- Operating Mode (from ES.GetMode) ---
        const currentMode = this.getMode();
        if (this.config.showMode && currentMode) {
            const modeRow = document.createElement("tr");
            modeRow.className = "marstek-mode-row";
            modeRow.appendChild(this.createCell(
                `<i class="fa-solid fa-sliders"></i>&nbsp;${this.translate("MODE")}`,
                "marstek-label"
            ));
            modeRow.appendChild(this.createCell(currentMode, "marstek-value"));
            table.appendChild(modeRow);
        }

        // --- Operating Mode was already rendered above ---

        // --- Capacity (from ES.GetStatus: bat_cap, or Bat.GetStatus: rated_capacity) ---
        const capacity = es.bat_cap || (battery.rated_capacity ? battery.rated_capacity : null);
        if (capacity && soc !== null) {
            const capacityRow = document.createElement("tr");
            capacityRow.className = "marstek-capacity-row";
            capacityRow.appendChild(this.createCell(
                `<i class="fa-solid fa-database"></i>&nbsp;${this.translate("CAPACITY")}`,
                "marstek-label"
            ));
            const usedWh = capacity * (soc / 100);
            capacityRow.appendChild(this.createCell(
                `${this.formatNumber(this.whToKwh(usedWh), 2)} / ${this.formatNumber(this.whToKwh(capacity), 2)} kWh`,
                "marstek-value"
            ));
            table.appendChild(capacityRow);
        }

        // --- Energy Counters ---
        if (this.config.showEnergy) {
            if (es.total_pv_energy !== undefined) {
                table.appendChild(this.createEnergyRow(
                    "fa-sun", this.translate("TOTAL_SOLAR"), es.total_pv_energy
                ));
            }
            if (es.total_grid_input_energy !== undefined) {
                table.appendChild(this.createEnergyRow(
                    "fa-plug-circle-bolt", this.translate("TOTAL_GRID_IMPORT"), es.total_grid_input_energy
                ));
            }
            if (es.total_grid_output_energy !== undefined) {
                table.appendChild(this.createEnergyRow(
                    "fa-plug-circle-plus", this.translate("TOTAL_GRID_EXPORT"), es.total_grid_output_energy
                ));
            }
            if (es.total_load_energy !== undefined) {
                table.appendChild(this.createEnergyRow(
                    "fa-house", this.translate("TOTAL_LOAD"), es.total_load_energy
                ));
            }
        }

        // --- CT / Energy Meter (from EM.GetStatus, or fallback to ES.GetMode CT data) ---
        const ctData = em.total_power !== undefined ? em : (mode.total_power !== undefined ? mode : {});
        if (this.config.showCT && ctData.total_power !== undefined) {
            const ctRow = document.createElement("tr");
            ctRow.className = "marstek-ct-row";
            ctRow.appendChild(this.createCell(
                `<i class="fa-solid fa-gauge"></i>&nbsp;${this.translate("CT_POWER")}`,
                "marstek-label"
            ));
            ctRow.appendChild(this.createCell(
                `${this.formatNumber(ctData.total_power)} W`,
                "marstek-value"
            ));
            table.appendChild(ctRow);
        }

        wrapper.appendChild(table);

        // --- Footer: Device info ---
        if (this.config.showDeviceInfo && device.device) {
            const footer = document.createElement("div");
            footer.className = "marstek-footer small light";
            const fw = device.ver ? ` (FW: ${device.ver})` : "";
            footer.innerHTML = `<i class="fa-solid fa-microchip"></i>&nbsp;${device.device}${fw}`;
            wrapper.appendChild(footer);
        }

        return wrapper;
    },

    createCell: function (content, className) {
        const cell = document.createElement("td");
        cell.className = className || "";
        cell.innerHTML = content;
        return cell;
    },

    createEnergyRow: function (icon, label, whValue) {
        const row = document.createElement("tr");
        row.className = "marstek-energy-row";
        row.appendChild(this.createCell(
            `<i class="fa-solid ${icon}"></i>&nbsp;${label}`,
            "marstek-label marstek-energy-label"
        ));
        const kwh = this.whToKwh(whValue);
        row.appendChild(this.createCell(
            kwh !== null ? `${this.formatNumber(kwh, 1)} kWh` : "—",
            "marstek-value marstek-energy-value"
        ));
        return row;
    },
});
