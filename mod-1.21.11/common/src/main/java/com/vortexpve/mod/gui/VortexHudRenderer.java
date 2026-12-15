package com.vortexpve.mod.gui;

import com.vortexpve.mod.VortexClient;
import com.vortexpve.mod.VortexConstants;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.module.impl.HudOverlayModule;
import com.vortexpve.mod.module.impl.OreEspModule;
import com.vortexpve.mod.module.impl.PlayerEspModule;
import com.vortexpve.mod.module.impl.XRayModule;
import com.vortexpve.mod.radar.OreRadarScanner;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import com.vortexpve.mod.util.WorldProjection;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;

import java.util.ArrayList;
import java.util.List;

public final class VortexHudRenderer {
    private VortexHudRenderer() {}

    public static void render(GuiGraphics gg) {
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.player == null || mc.level == null || mc.font == null || gg == null) return;

        // Drive hardware key polling + delayed /vortex command + 20Hz fallback tick on every frame
        VortexClient.onRenderFrame(mc);

        Font font = mc.font;
        int screenW = gg.guiWidth();
        int screenH = gg.guiHeight();

        // 0. 3D Projected World Overlays (X-Ray & PlayerESP) — rendered behind HUD pills & even if HUD is hidden
        if (!(mc.screen instanceof ClickGuiScreen)) {
            XRayModule xray = VortexClient.getModules().get(XRayModule.class);
            PlayerEspModule playerEsp = VortexClient.getModules().get(PlayerEspModule.class);
            boolean need3d = (xray != null && xray.isEnabled()) || (playerEsp != null && playerEsp.isEnabled());
            if (need3d && WorldProjection.beginFrame(mc, screenW, screenH)) {
                if (xray != null && xray.isEnabled()) {
                    try {
                        xray.renderWorldOverlay(gg, mc, font);
                    } catch (Throwable t) {
                        VortexClient.reportError("X-Ray", t);
                    }
                }
                if (playerEsp != null && playerEsp.isEnabled()) {
                    try {
                        playerEsp.renderWorldOverlay(gg, mc, font);
                    } catch (Throwable t) {
                        VortexClient.reportError("PlayerESP", t);
                    }
                }
            }
        }

        if (mc.screen instanceof ClickGuiScreen) return;

        HudOverlayModule hud = VortexClient.getModules().get(HudOverlayModule.class);
        if (hud == null || !hud.isEnabled()) return;

        boolean compact = hud.style.getIndex() == 1;

        // 1. Watermark & Coords pill (Top-Left)
        int x = 8;
        int y = 8;
        String title = "VORTEX PvE";
        String sub = compact
            ? "RShift / F6"
            : ("1.21.11 | RShift / F6 / /vortex | " + mc.getFps() + " FPS");
        int wTitle = font.width(title);
        int wSub = font.width(sub);
        int boxW = wTitle + wSub + 22;
        int boxH = 18;

        gg.fill(x, y, x + boxW, y + boxH, 0xCC0A101E);
        gg.fill(x, y, x + 3, y + boxH, VortexConstants.COLOR_ACCENT);
        drawBorder(gg, x, y, boxW, boxH, 0x6638BDF8);
        gg.drawString(font, title, x + 7, y + 5, 0xFF38BDF8, true);
        gg.drawString(font, sub, x + 13 + wTitle, y + 5, 0xFFE2E8F0, true);
        y += boxH + 4;

        String recentErr = VortexClient.getRecentError();
        if (recentErr != null) {
            String errLine = "ERR: " + (recentErr.length() > 64 ? recentErr.substring(0, 64) : recentErr);
            int ew = font.width(errLine) + 12;
            gg.fill(x, y, x + ew, y + 14, 0xCC450A0A);
            gg.fill(x, y, x + 2, y + 14, 0xFFFF4D6D);
            gg.drawString(font, errLine, x + 6, y + 3, 0xFFFCA5A5, true);
            y += 18;
        }

        if (hud.showCoords.get() && !compact) {
            String coords = String.format("XYZ: %d, %d, %d  |  HP: %.0f",
                (int) Math.floor(mc.player.getX()),
                (int) Math.floor(mc.player.getY()),
                (int) Math.floor(mc.player.getZ()),
                mc.player.getHealth());
            int cw = font.width(coords) + 12;
            gg.fill(x, y, x + cw, y + 14, 0xB80A101E);
            gg.fill(x, y, x + 2, y + 14, 0xFF34D399);
            gg.drawString(font, coords, x + 6, y + 3, 0xFFCBD5E1, true);
            y += 18;
        }

        // Nearby players alert pill when PlayerESP is active
        PlayerEspModule playerEsp = VortexClient.getModules().get(PlayerEspModule.class);
        if (playerEsp != null && playerEsp.isEnabled() && playerEsp.getNearbyPlayerCount() > 0 && !compact) {
            String pLine = "Игроки [" + playerEsp.getNearbyPlayerCount() + "]: " + playerEsp.getNearestSummary();
            int pw = font.width(pLine) + 12;
            gg.fill(x, y, x + pw, y + 14, 0xCC1E0B1A);
            gg.fill(x, y, x + 2, y + 14, 0xFFFF3B8D);
            gg.drawString(font, pLine, x + 6, y + 3, 0xFFFBCFE8, true);
            y += 18;
        }

        // 2. Live 2D Ore, Mob & Player Radar (when OreESP is enabled)
        OreEspModule oreEsp = VortexClient.getModules().get(OreEspModule.class);
        if (oreEsp != null && oreEsp.isEnabled() && oreEsp.showMinimap.get()) {
            renderRadar(gg, mc, font, x, y, oreEsp.radius.getInt());
        }

        // 3. Active Modules ArrayList (Top-Right)
        if (hud.showArrayList.get()) {
            List<PvEModule> active = new ArrayList<>();
            for (PvEModule m : VortexClient.getModules().getEnabled()) {
                if (!m.getId().equals("hud_overlay")) {
                    active.add(m);
                }
            }
            active.sort((a, b) -> Integer.compare(font.width(formatModuleRow(b)), font.width(formatModuleRow(a))));

            int ry = 8;
            for (PvEModule m : active) {
                String label = m.getName();
                String tag = m.getStatusTag();
                String full = (tag != null && !tag.isEmpty()) ? (label + " [" + tag + "]") : label;
                int rw = font.width(full) + 12;
                int rx = screenW - rw - 8;

                gg.fill(rx, ry, rx + rw, ry + 13, 0xBC0B1120);
                gg.fill(rx + rw - 2, ry, rx + rw, ry + 13, m.getCategory().getAccentColor());
                gg.drawString(font, label, rx + 5, ry + 3, 0xFFF1F5F9, true);
                if (tag != null && !tag.isEmpty()) {
                    gg.drawString(font, "[" + tag + "]", rx + 5 + font.width(label + " "), ry + 3, 0xFF94A3B8, true);
                }
                ry += 14;
                if (ry > screenH - 40) break;
            }
        }

        // 4. Session PvE Farm Stats Strip (Bottom-Left)
        if (hud.showStats.get()) {
            String stats = String.format("Фарм [%s]  Мобы:%d  Руда:%d  Урожай:%d  Рыба:%d",
                SessionStats.getFormattedUptime(),
                SessionStats.getMobsAttacked(),
                SessionStats.getBlocksMined(),
                SessionStats.getCropsHarvested(),
                SessionStats.getFishCaught());
            int sw = font.width(stats) + 14;
            int sy = screenH - 22;
            gg.fill(8, sy, 8 + sw, sy + 15, 0xB80A101E);
            gg.fill(8, sy, 10, sy + 15, 0xFFFBBF24);
            gg.drawString(font, stats, 14, sy + 4, 0xFFE2E8F0, true);
        }
    }

    private static String formatModuleRow(PvEModule m) {
        String tag = m.getStatusTag();
        return (tag != null && !tag.isEmpty()) ? (m.getName() + " [" + tag + "]") : m.getName();
    }

    private static void renderRadar(GuiGraphics gg, Minecraft mc, Font font, int x, int y, int radius) {
        int size = 86;
        int cx = x + size / 2;
        int cy = y + size / 2;

        gg.fill(x, y, x + size, y + size, 0xCC070C17);
        drawBorder(gg, x, y, size, size, 0xAA38BDF8);

        // Crosshairs
        gg.fill(cx, y + 2, cx + 1, y + size - 2, 0x3338BDF8);
        gg.fill(x + 2, cy, x + size - 2, cy + 1, 0x3338BDF8);

        double yawRad = Math.toRadians(mc.player.getYRot() + 180.0);
        double cos = Math.cos(yawRad);
        double sin = Math.sin(yawRad);
        double scale = (size * 0.44) / Math.max(8.0, radius);

        double px = mc.player.getX();
        double pz = mc.player.getZ();

        // Draw ore & chest blips
        for (OreRadarScanner.RadarBlip b : OreRadarScanner.getOres()) {
            double dx = (b.x() + 0.5) - px;
            double dz = (b.z() + 0.5) - pz;
            double rx = (dx * cos + dz * sin) * scale;
            double rz = (-dx * sin + dz * cos) * scale;
            int bx = cx + (int) Math.round(rx);
            int by = cy + (int) Math.round(rz);
            if (bx >= x + 3 && bx <= x + size - 4 && by >= y + 3 && by <= y + size - 4) {
                gg.fill(bx - 1, by - 1, bx + 2, by + 2, b.color());
            }
        }

        // Draw hostile mob blips
        for (OreRadarScanner.RadarBlip b : OreRadarScanner.getMobs()) {
            double dx = b.x() - px;
            double dz = b.z() - pz;
            double rx = (dx * cos + dz * sin) * scale;
            double rz = (-dx * sin + dz * cos) * scale;
            int bx = cx + (int) Math.round(rx);
            int by = cy + (int) Math.round(rz);
            if (bx >= x + 3 && bx <= x + size - 4 && by >= y + 3 && by <= y + size - 4) {
                gg.fill(bx - 1, by - 1, bx + 2, by + 2, 0xFFFF4D6D);
            }
        }

        // Draw other player blips (bright neon magenta)
        for (Entity e : mc.level.entitiesForRendering()) {
            if (PlayerUtil.isValidPlayerTarget(e, mc.player, false)) {
                Player other = (Player) e;
                double dx = other.getX() - px;
                double dz = other.getZ() - pz;
                double rx = (dx * cos + dz * sin) * scale;
                double rz = (-dx * sin + dz * cos) * scale;
                int bx = cx + (int) Math.round(rx);
                int by = cy + (int) Math.round(rz);
                if (bx >= x + 3 && bx <= x + size - 4 && by >= y + 3 && by <= y + size - 4) {
                    gg.fill(bx - 2, by - 2, bx + 3, by + 3, 0xFFFF3B8D);
                    gg.fill(bx - 1, by - 1, bx + 2, by + 2, 0xFFFFFFFF);
                }
            }
        }

        // Center player marker
        gg.fill(cx - 2, cy - 2, cx + 3, cy + 3, 0xFFFFFFFF);
        gg.fill(cx - 1, cy - 1, cx + 2, cy + 2, 0xFF38BDF8);

        // Nearest valuable ore compass bar right beneath radar
        OreRadarScanner.RadarBlip nearest = OreRadarScanner.getNearestValuableOre();
        int infoY = y + size + 3;
        if (nearest != null) {
            int dy = nearest.y() - (int) Math.floor(mc.player.getY());
            String dirY = dy > 0 ? ("↑+" + dy) : (dy < 0 ? ("↓" + dy) : "=");
            String line = String.format("%s · %.0fм (%s)", nearest.label(), nearest.distance(), dirY);
            int lw = Math.max(size, font.width(line) + 10);
            gg.fill(x, infoY, x + lw, infoY + 14, 0xCC070C17);
            gg.fill(x, infoY, x + 2, infoY + 14, nearest.color());
            gg.drawString(font, line, x + 5, infoY + 3, nearest.color(), true);
        } else {
            gg.fill(x, infoY, x + size, infoY + 13, 0xAA070C17);
            gg.drawString(font, "Радар: чисто", x + 5, infoY + 3, 0xFF94A3B8, true);
        }
    }

    public static void drawBorder(GuiGraphics gg, int x, int y, int w, int h, int color) {
        gg.fill(x, y, x + w, y + 1, color);
        gg.fill(x, y + h - 1, x + w, y + h, color);
        gg.fill(x, y, x + 1, y + h, color);
        gg.fill(x + w - 1, y, x + w, y + h, color);
    }
}
