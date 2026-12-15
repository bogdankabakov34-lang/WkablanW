package com.vortexpve.mod.module;

import com.vortexpve.mod.module.impl.*;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

public final class ModuleManager {
    private final Map<String, PvEModule> byId = new LinkedHashMap<>();
    private final List<PvEModule> allModules = new ArrayList<>();

    public ModuleManager() {
        // Combat
        register(new KillAuraPvPModule());
        register(new KillAuraPvEModule());
        register(new AutoWeaponModule());
        register(new AutoCritModule());

        // Survival
        register(new FlightModule());
        register(new AutoEatModule());
        register(new AutoTotemModule());
        register(new AutoArmorModule());
        register(new AutoSprintModule());
        register(new AutoMlgModule());
        register(new AntiAfkModule());

        // Mining & Building
        register(new AutoBuildModule());
        register(new AutoToolModule());
        register(new AutoMineModule());
        register(new VeinMinerModule());
        register(new AutoTorchModule());

        // Farming
        register(new AutoFarmModule());
        register(new AutoBoneMealModule());
        register(new AutoFishModule());
        register(new AutoBreedModule());

        // Render & HUD
        register(new XRayModule());
        register(new PlayerEspModule());
        register(new HudOverlayModule());
        register(new FullbrightModule());
        register(new OreEspModule());
        register(new MobEspModule());
    }

    private void register(PvEModule module) {
        byId.put(module.getId(), module);
        allModules.add(module);
    }

    public List<PvEModule> getAll() {
        return Collections.unmodifiableList(allModules);
    }

    public PvEModule getById(String id) {
        return byId.get(id);
    }

    public <T extends PvEModule> T get(Class<T> clazz) {
        for (PvEModule m : allModules) {
            if (clazz.isInstance(m)) {
                return clazz.cast(m);
            }
        }
        return null;
    }

    public List<PvEModule> getByCategory(Category category) {
        List<PvEModule> list = new ArrayList<>();
        for (PvEModule m : allModules) {
            if (m.getCategory() == category) list.add(m);
        }
        return list;
    }

    public List<PvEModule> getEnabled() {
        List<PvEModule> list = new ArrayList<>();
        for (PvEModule m : allModules) {
            if (m.isEnabled()) list.add(m);
        }
        return list;
    }

    public void tickAll(Minecraft mc) {
        if (mc == null || mc.player == null || mc.level == null) return;
        for (PvEModule m : allModules) {
            if (m.isEnabled()) {
                try {
                    m.onTick(mc);
                } catch (Throwable t) {
                    com.vortexpve.mod.VortexClient.reportError(m.getId(), t);
                }
            }
        }
    }

    public void handleKeyPress(int keyCode, Minecraft mc) {
        if (keyCode <= 0) return;
        for (PvEModule m : allModules) {
            if (m.getKeyCode() == keyCode) {
                m.toggle(mc);
                PlayerUtil.notifyActionBar(mc, "§b⚡ VortexPvE §7» §f" + m.getName() + (m.isEnabled() ? " §aВКЛ" : " §cВЫКЛ"));
            }
        }
    }

    public void applyPreset(String presetId, Minecraft mc) {
        for (PvEModule m : allModules) {
            if (!m.getId().equals("hud_overlay")) {
                m.setEnabled(false, mc);
            }
        }
        switch (presetId) {
            case "mob_farm" -> enable(mc, "killaura_pve", "auto_eat", "auto_totem", "auto_armor", "auto_sprint", "mob_esp", "fullbright", "hud_overlay");
            case "diamond_mine" -> enable(mc, "auto_tool", "vein_miner", "auto_torch", "auto_eat", "auto_sprint", "fullbright", "ore_esp", "mob_esp", "hud_overlay");
            case "auto_farm" -> enable(mc, "auto_farm", "auto_bonemeal", "auto_eat", "auto_sprint", "anti_afk", "hud_overlay");
            case "auto_fish" -> enable(mc, "auto_fish", "auto_eat", "anti_afk", "hud_overlay");
            case "all_pve" -> enable(mc, "killaura_pve", "auto_eat", "auto_totem", "auto_armor", "auto_sprint", "auto_tool", "vein_miner", "auto_farm", "fullbright", "ore_esp", "mob_esp", "hud_overlay");
            case "off" -> { /* keep only HUD */ }
            default -> {}
        }
    }

    private void enable(Minecraft mc, String... ids) {
        for (String id : ids) {
            PvEModule m = byId.get(id);
            if (m != null) m.setEnabled(true, mc);
        }
    }
}
