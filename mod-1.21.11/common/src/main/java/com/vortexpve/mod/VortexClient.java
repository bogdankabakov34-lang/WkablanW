package com.vortexpve.mod;

import com.vortexpve.mod.config.ConfigManager;
import com.vortexpve.mod.gui.ClickGuiScreen;
import com.vortexpve.mod.module.ModuleManager;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import org.lwjgl.glfw.GLFW;

public final class VortexClient {
    private static final ModuleManager MODULES = new ModuleManager();
    private static ConfigManager configManager;
    private static KeyMapping openMenuKey;
    private static boolean configLoaded = false;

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

    public static void openClickGui() {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.player == null) return;
        ensureConfigLoaded();
        if (mc.screen instanceof ClickGuiScreen) {
            mc.setScreen(null);
        } else if (mc.screen == null) {
            mc.setScreen(new ClickGuiScreen());
        }
    }

    public static void onClientTick() {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null) return;
        ensureConfigLoaded();

        if (openMenuKey != null) {
            while (openMenuKey.consumeClick()) {
                openClickGui();
            }
        }

        if (mc.player != null && mc.level != null) {
            MODULES.tickAll(mc);
        }
    }

    public static void onRawKey(int key, int action) {
        if (action != GLFW.GLFW_PRESS) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.player == null || mc.screen != null) return;
        ensureConfigLoaded();

        // Fallback direct Right Shift open even if keybind wasn't rebound
        if (key == GLFW.GLFW_KEY_RIGHT_SHIFT && openMenuKey == null) {
            openClickGui();
            return;
        }
        MODULES.handleKeyPress(key, mc);
    }
}
