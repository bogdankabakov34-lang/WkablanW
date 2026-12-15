package com.vortexpve.mod;

import com.mojang.brigadier.CommandDispatcher;
import com.vortexpve.mod.config.ConfigManager;
import com.vortexpve.mod.gui.ClickGuiScreen;
import com.vortexpve.mod.module.ModuleManager;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.commands.CommandSourceStack;
import net.minecraft.commands.Commands;
import org.lwjgl.glfw.GLFW;

public final class VortexClient {
    private static final ModuleManager MODULES = new ModuleManager();
    private static ConfigManager configManager;
    private static KeyMapping openMenuKey;
    private static boolean configLoaded = false;

    // Multi-path menu trigger & debounce state
    private static long lastMenuToggleMs = 0L;
    private static int pendingOpenMenuFrames = 0;

    // Hardware GLFW edge-detection state (handles Right Shift, Insert, F6 and custom module binds)
    private static final boolean[] PREV_KEY_DOWN = new boolean[512];

    // Tick heartbeat & fallback 20Hz driver (guarantees modules run even if ClientTickEvent is missed)
    private static long lastTickEventMs = 0L;
    private static long lastFallbackTickMs = 0L;

    // Diagnostic error state (never silently swallow errors!)
    private static volatile String lastErrorText = null;
    private static volatile long lastErrorTimeMs = 0L;

    private VortexClient() {}

    public static ModuleManager getModules() {
        return MODULES;
    }

    public static KeyMapping getOrCreateMenuKey() {
        if (openMenuKey == null) {
            openMenuKey = new KeyMapping("key.vortexpve.open_menu", GLFW.GLFW_KEY_RIGHT_SHIFT, KeyMapping.Category.MISC);
        }
        return openMenuKey;
    }

    public static void ensureConfigLoaded() {
        if (configLoaded) return;
        configLoaded = true;
        Minecraft mc = Minecraft.getInstance();
        configManager = new ConfigManager(mc != null ? mc.gameDirectory : null);
        configManager.load(MODULES);
    }

    public static void saveConfig() {
        if (configManager == null) {
            Minecraft mc = Minecraft.getInstance();
            configManager = new ConfigManager(mc != null ? mc.gameDirectory : null);
        }
        configManager.save(MODULES);
    }

    public static void reportError(String where, Throwable t) {
        if (t == null) return;
        long now = System.currentTimeMillis();
        String msg = where + ": " + t.getClass().getSimpleName() + (t.getMessage() != null ? (" " + t.getMessage()) : "");
        if (lastErrorText == null || !lastErrorText.equals(msg) || now - lastErrorTimeMs > 5000L) {
            System.err.println("[VortexPvE] Error in " + msg);
            t.printStackTrace(System.err);
        }
        lastErrorText = msg;
        lastErrorTimeMs = now;
    }

    public static String getRecentError() {
        if (lastErrorText == null) return null;
        if (System.currentTimeMillis() - lastErrorTimeMs > 15000L) return null;
        return lastErrorText;
    }

    public static boolean isMenuTriggerKey(int key) {
        return key == GLFW.GLFW_KEY_RIGHT_SHIFT
            || key == GLFW.GLFW_KEY_INSERT
            || key == GLFW.GLFW_KEY_F6;
    }

    public static void requestOpenMenuLater() {
        pendingOpenMenuFrames = 3;
    }

    public static void openClickGui() {
        try {
            Minecraft mc = Minecraft.getInstance();
            if (mc == null || mc.player == null) return;
            ensureConfigLoaded();

            long now = System.currentTimeMillis();
            if (now - lastMenuToggleMs < 250L) {
                return;
            }
            lastMenuToggleMs = now;

            if (mc.screen instanceof ClickGuiScreen) {
                mc.setScreen(null);
            } else if (mc.screen == null) {
                mc.setScreen(new ClickGuiScreen());
            }
        } catch (Throwable t) {
            reportError("openClickGui", t);
        }
    }

    public static void onClientTick() {
        lastTickEventMs = System.currentTimeMillis();
        Minecraft mc = Minecraft.getInstance();
        if (mc == null) return;
        ensureConfigLoaded();

        processPendingMenuOpen(mc);

        if (openMenuKey != null) {
            try {
                while (openMenuKey.consumeClick()) {
                    openClickGui();
                }
            } catch (Throwable t) {
                reportError("consumeClick", t);
            }
        }

        pollHardwareKeys(mc);

        if (mc.player != null && mc.level != null) {
            MODULES.tickAll(mc);
        }
    }

    /**
     * Called every rendered HUD frame from VortexHudRenderer.render().
     * Guarantees menu hotkeys (Right Shift / Insert / F6), /vortex command opening,
     * and 20Hz module ticking ALWAYS work even if a loader event is delayed or blocked.
     */
    public static void onRenderFrame(Minecraft mc) {
        if (mc == null) return;
        ensureConfigLoaded();
        processPendingMenuOpen(mc);
        pollHardwareKeys(mc);

        long now = System.currentTimeMillis();
        if (mc.player != null && mc.level != null
                && (now - lastTickEventMs > 120L)
                && (now - lastFallbackTickMs >= 50L)) {
            lastFallbackTickMs = now;
            MODULES.tickAll(mc);
        }
    }

    private static void processPendingMenuOpen(Minecraft mc) {
        if (pendingOpenMenuFrames > 0 && mc.player != null && mc.screen == null) {
            pendingOpenMenuFrames--;
            if (pendingOpenMenuFrames == 0) {
                lastMenuToggleMs = 0L;
                openClickGui();
            }
        }
    }

    public static void pollHardwareKeys(Minecraft mc) {
        if (mc == null || mc.player == null) return;
        long win;
        try {
            win = GLFW.glfwGetCurrentContext();
        } catch (Throwable ignored) {
            return;
        }
        if (win == 0L) return;

        boolean inGame = (mc.screen == null);

        // Always edge-detect Right Shift, Insert, and F6
        int[] menuKeys = { GLFW.GLFW_KEY_RIGHT_SHIFT, GLFW.GLFW_KEY_INSERT, GLFW.GLFW_KEY_F6 };
        for (int k : menuKeys) {
            boolean down = isGlfwKeyDown(win, k);
            boolean wasDown = PREV_KEY_DOWN[k];
            PREV_KEY_DOWN[k] = down;
            if (inGame && down && !wasDown) {
                openClickGui();
                return;
            }
        }

        // Edge-detect user-bound module hotkeys
        for (PvEModule m : MODULES.getAll()) {
            int k = m.getKeyCode();
            if (k <= 0 || k >= PREV_KEY_DOWN.length || isMenuTriggerKey(k)) continue;
            boolean down = isGlfwKeyDown(win, k);
            boolean wasDown = PREV_KEY_DOWN[k];
            PREV_KEY_DOWN[k] = down;
            if (inGame && down && !wasDown) {
                MODULES.handleKeyPress(k, mc);
            }
        }
    }

    private static boolean isGlfwKeyDown(long win, int key) {
        try {
            return GLFW.glfwGetKey(win, key) == GLFW.GLFW_PRESS;
        } catch (Throwable ignored) {
            return false;
        }
    }

    public static void onRawKey(int key, int action) {
        if (action != GLFW.GLFW_PRESS) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.player == null || mc.screen != null) return;
        ensureConfigLoaded();

        if (isMenuTriggerKey(key)) {
            if (key >= 0 && key < PREV_KEY_DOWN.length) {
                PREV_KEY_DOWN[key] = true;
            }
            openClickGui();
            return;
        }
        if (key > 0 && key < PREV_KEY_DOWN.length) {
            PREV_KEY_DOWN[key] = true;
        }
        MODULES.handleKeyPress(key, mc);
    }

    public static void registerClientCommands(CommandDispatcher<CommandSourceStack> dispatcher) {
        if (dispatcher == null) return;
        try {
            dispatcher.register(
                Commands.literal("vortex")
                    .executes(ctx -> {
                        requestOpenMenuLater();
                        return 1;
                    })
                    .then(Commands.literal("menu").executes(ctx -> {
                        requestOpenMenuLater();
                        return 1;
                    }))
                    .then(Commands.literal("pvp").executes(ctx -> toggleModuleCommand("killaura_pvp")))
                    .then(Commands.literal("xray").executes(ctx -> toggleModuleCommand("xray")))
                    .then(Commands.literal("esp").executes(ctx -> toggleModuleCommand("player_esp")))
                    .then(Commands.literal("fly").executes(ctx -> toggleModuleCommand("flight")))
                    .then(Commands.literal("build").executes(ctx -> toggleModuleCommand("auto_build")))
                    .then(Commands.literal("mob").executes(ctx -> applyPresetCommand("mob_farm", "Моб-ферма")))
                    .then(Commands.literal("mine").executes(ctx -> applyPresetCommand("diamond_mine", "Шахта")))
                    .then(Commands.literal("farm").executes(ctx -> applyPresetCommand("auto_farm", "Ферма")))
                    .then(Commands.literal("fish").executes(ctx -> applyPresetCommand("auto_fish", "Рыбалка")))
                    .then(Commands.literal("all").executes(ctx -> applyPresetCommand("all_pve", "Всё PvE")))
                    .then(Commands.literal("off").executes(ctx -> applyPresetCommand("off", "Выкл всё")))
            );
        } catch (Throwable t) {
            reportError("registerClientCommands", t);
        }
    }

    private static int applyPresetCommand(String presetId, String label) {
        Minecraft mc = Minecraft.getInstance();
        ensureConfigLoaded();
        MODULES.applyPreset(presetId, mc);
        saveConfig();
        PlayerUtil.notifyActionBar(mc, "§b⚡ VortexPvE §7» Пресет: §f" + label);
        return 1;
    }

    private static int toggleModuleCommand(String moduleId) {
        Minecraft mc = Minecraft.getInstance();
        ensureConfigLoaded();
        PvEModule m = MODULES.getById(moduleId);
        if (m != null) {
            m.toggle(mc);
            saveConfig();
            PlayerUtil.notifyActionBar(mc, "§b⚡ VortexPvE §7» §f" + m.getName() + (m.isEnabled() ? " §aВКЛ" : " §cВЫКЛ"));
        }
        return 1;
    }
}
