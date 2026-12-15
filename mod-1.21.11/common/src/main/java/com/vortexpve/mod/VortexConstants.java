package com.vortexpve.mod;

import org.lwjgl.glfw.GLFW;

public final class VortexConstants {
    public static final String MOD_ID = "vortexpve";
    public static final String MOD_NAME = "VortexPvE";
    public static final String MOD_VERSION = "1.0.0";
    public static final String MC_VERSION = "1.21.11";

    public static final int COLOR_BG_DARK = 0xEE0B101D;
    public static final int COLOR_PANEL = 0xEE111829;
    public static final int COLOR_PANEL_HOVER = 0xEE19243C;
    public static final int COLOR_HEADER = 0xF50E1526;
    public static final int COLOR_BORDER = 0xFF263554;
    public static final int COLOR_ACCENT = 0xFF38BDF8;
    public static final int COLOR_SUCCESS = 0xFF34D399;
    public static final int COLOR_WARNING = 0xFFFBBF24;
    public static final int COLOR_DANGER = 0xFFFF5E7E;
    public static final int COLOR_TEXT = 0xFFF1F5F9;
    public static final int COLOR_TEXT_MUTED = 0xFF94A3B8;

    private VortexConstants() {}

    public static String getKeyDisplayName(int keyCode) {
        if (keyCode <= 0) return "НЕТ";
        if (keyCode == GLFW.GLFW_KEY_RIGHT_SHIFT) return "RSHIFT";
        if (keyCode == GLFW.GLFW_KEY_LEFT_SHIFT) return "LSHIFT";
        if (keyCode == GLFW.GLFW_KEY_ESCAPE) return "ESC";
        if (keyCode >= 65 && keyCode <= 90) return String.valueOf((char) keyCode);
        if (keyCode >= 48 && keyCode <= 57) return String.valueOf((char) keyCode);
        if (keyCode >= 290 && keyCode <= 301) return "F" + (keyCode - 289);
        if (keyCode >= 320 && keyCode <= 329) return "NUM" + (keyCode - 320);
        try {
            String name = GLFW.glfwGetKeyName(keyCode, 0);
            if (name != null && !name.isEmpty()) return name.toUpperCase();
        } catch (Throwable ignored) {}
        return "KEY_" + keyCode;
    }
}
