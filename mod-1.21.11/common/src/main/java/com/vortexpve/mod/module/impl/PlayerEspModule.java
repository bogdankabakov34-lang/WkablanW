package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.gui.VortexHudRenderer;
import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.settings.ModeSetting;
import com.vortexpve.mod.util.PlayerUtil;
import com.vortexpve.mod.util.WorldProjection;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * PlayerESP — подсвечивает других игроков сквозь стены:
 * 2D/3D рамки хитбокса, уголки, полоска HP, ник и дистанция, линии (Tracers) и 3D-свечение.
 */
public class PlayerEspModule extends PvEModule {
    public final DoubleSetting radius = addDouble("radius", "Дистанция", "Дальность подсветки игроков", 96, 16, 160, 8);
    public final ModeSetting boxStyle = addMode("boxStyle", "Стиль рамки", "Как подсвечивать хитбокс игрока", 0, "2D Рамка", "3D Куб", "Уголки");
    public final BoolSetting nametags = addBool("nametags", "Ники, HP и дистанция", "Показывать имя игрока, HP и метры сквозь стены", true);
    public final BoolSetting tracers = addBool("tracers", "Линии (Tracers)", "Рисовать линии от центра экрана к игрокам", true);
    public final BoolSetting glow3d = addBool("glow3d", "3D Свечение", "Включать ванильный контур свечения на игроках", true);
    public final BoolSetting ignoreCreative = addBool("ignoreCreative", "Игнор креатива", "Не выделять игроков в креативе", false);

    private int nearbyPlayers = 0;
    private String nearestSummary = "";

    public PlayerEspModule() {
        super("player_esp", "PlayerESP", "Подсвечивает игроков сквозь стены: 2D/3D рамки, полоска HP, ники с дистанцией, линии и 3D-свечение", Category.RENDER);
    }

    @Override
    public String getStatusTag() {
        return nearbyPlayers > 0 ? (nearbyPlayers + " игр.") : (radius.getInt() + "м");
    }

    public int getNearbyPlayerCount() {
        return nearbyPlayers;
    }

    public String getNearestSummary() {
        return nearestSummary;
    }

    @Override
    protected void onDisable(Minecraft mc) {
        nearbyPlayers = 0;
        nearestSummary = "";
        if (mc == null || mc.level == null) return;
        for (Entity e : mc.level.entitiesForRendering()) {
            if (e instanceof Player && e != mc.player) {
                PlayerUtil.setClientGlowing(e, false);
            }
        }
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null) return;
        double maxR = radius.get();
        boolean skipCreative = ignoreCreative.get();
        boolean wantGlow = glow3d.get();

        int count = 0;
        Player nearest = null;
        double nearestDist = Double.MAX_VALUE;

        for (Entity e : mc.level.entitiesForRendering()) {
            if (!(e instanceof Player other) || other == mc.player) continue;
            boolean valid = PlayerUtil.isValidPlayerTarget(other, mc.player, skipCreative);
            double dist = other.distanceTo(mc.player);
            boolean inRange = valid && dist <= maxR;
            if (inRange) {
                count++;
                if (dist < nearestDist) {
                    nearestDist = dist;
                    nearest = other;
                }
            }
            if (wantGlow) {
                PlayerUtil.setClientGlowing(other, inRange);
            } else {
                PlayerUtil.setClientGlowing(other, false);
            }
        }

        nearbyPlayers = count;
        if (nearest != null) {
            String name = nearest.getName() != null ? nearest.getName().getString() : "Игрок";
            nearestSummary = String.format("%s (%.0fм · %.0f HP)", name, nearestDist, nearest.getHealth());
        } else {
            nearestSummary = "";
        }
    }

    public void renderWorldOverlay(GuiGraphics gg, Minecraft mc, Font font) {
        if (!isEnabled() || !WorldProjection.isFrameValid() || mc.player == null || mc.level == null) return;

        double maxR = radius.get();
        boolean skipCreative = ignoreCreative.get();
        int style = boxStyle.getIndex();
        boolean showTags = nametags.get();
        boolean showTracers = tracers.get();

        List<Player> targets = new ArrayList<>();
        for (Entity e : mc.level.entitiesForRendering()) {
            if (PlayerUtil.isValidPlayerTarget(e, mc.player, skipCreative)) {
                Player p = (Player) e;
                if (p.distanceTo(mc.player) <= maxR) {
                    targets.add(p);
                }
            }
        }
        if (targets.isEmpty()) return;

        // Draw far players first so closer players render cleanly on top
        targets.sort(Comparator.comparingDouble((Player p) -> p.distanceTo(mc.player)).reversed());

        int screenW = WorldProjection.getScreenWidth();
        int screenH = WorldProjection.getScreenHeight();
        int tracerOriginX = screenW / 2;
        int tracerOriginY = screenH - 2;

        for (Player p : targets) {
            double halfW = Math.max(0.3, p.getBbWidth() * 0.55);
            double h = Math.max(0.8, p.getBbHeight() + 0.08);
            double minX = p.getX() - halfW;
            double maxX = p.getX() + halfW;
            double minY = p.getY();
            double maxY = p.getY() + h;
            double minZ = p.getZ() - halfW;
            double maxZ = p.getZ() + halfW;

            float hp = Math.max(0.0f, p.getHealth());
            float hpPct = Math.max(0.0f, Math.min(1.0f, hp / 20.0f));
            int accentColor = hpPct > 0.6f ? 0xFFFF3B8D : (hpPct > 0.3f ? 0xFFFBBF24 : 0xFFFF3B3B);
            int hpColor = hpPct > 0.6f ? 0xFF34D399 : (hpPct > 0.3f ? 0xFFFBBF24 : 0xFFFF4D6D);

            double[] rect = WorldProjection.projectBoxRect(minX, minY, minZ, maxX, maxY, maxZ);

            // 1. Optional Tracer line
            if (showTracers) {
                double[] feet = WorldProjection.project(p.getX(), p.getY() + h * 0.45, p.getZ());
                if (feet != null) {
                    WorldProjection.drawClippedLine2D(gg, tracerOriginX, tracerOriginY,
                        feet[0], feet[1], 0xAAFF3B8D, 1);
                }
            }

            if (rect == null) continue;

            int bx1 = Math.max(1, (int) Math.floor(rect[0]));
            int by1 = Math.max(1, (int) Math.floor(rect[1]));
            int bx2 = Math.min(screenW - 2, (int) Math.ceil(rect[2]));
            int by2 = Math.min(screenH - 2, (int) Math.ceil(rect[3]));
            int bw = bx2 - bx1;
            int bh = by2 - by1;
            if (bw < 2 || bh < 4) continue;

            // 2. Box ESP Style
            if (style == 1) {
                // Full 3D hitbox wireframe cube
                WorldProjection.drawBox3D(gg, minX, minY, minZ, maxX, maxY, maxZ, accentColor, 0x1FFF3B8D);
            } else if (style == 2) {
                // Sleek tactical corner brackets
                int cLen = Math.max(3, Math.min(10, Math.min(bw, bh) / 3));
                // Top-left
                gg.fill(bx1, by1, bx1 + cLen, by1 + 2, accentColor);
                gg.fill(bx1, by1, bx1 + 2, by1 + cLen, accentColor);
                // Top-right
                gg.fill(bx2 - cLen, by1, bx2, by1 + 2, accentColor);
                gg.fill(bx2 - 2, by1, bx2, by1 + cLen, accentColor);
                // Bottom-left
                gg.fill(bx1, by2 - 2, bx1 + cLen, by2, accentColor);
                gg.fill(bx1, by2 - cLen, bx1 + 2, by2, accentColor);
                // Bottom-right
                gg.fill(bx2 - cLen, by2 - 2, bx2, by2, accentColor);
                gg.fill(bx2 - 2, by2 - cLen, bx2, by2, accentColor);
            } else {
                // Full 2D ESP frame with subtle dark contrast border + faint fill
                gg.fill(bx1, by1, bx2, by2, 0x1CFF3B8D);
                VortexHudRenderer.drawBorder(gg, bx1 - 1, by1 - 1, bw + 2, bh + 2, 0xAA000000);
                VortexHudRenderer.drawBorder(gg, bx1, by1, bw, bh, accentColor);
            }

            // 3. Vertical HP bar on the left side of the box
            int barX = Math.max(1, bx1 - 4);
            gg.fill(barX - 1, by1 - 1, barX + 3, by2 + 1, 0xCC050A14);
            int filledH = Math.max(1, (int) Math.round(bh * hpPct));
            gg.fill(barX, by2 - filledH, barX + 2, by2, hpColor);

            // 4. Floating Nametag + Distance + HP pill above head
            if (showTags) {
                String name = p.getName() != null ? p.getName().getString() : "Игрок";
                double dist = p.distanceTo(mc.player);
                String tag = String.format("%s · %.0fм · %.0f❤", name, dist, hp);
                int tw = font.width(tag);
                int tx = Math.max(3, Math.min(screenW - tw - 5, (bx1 + bx2 - tw) / 2));
                int ty = Math.max(3, by1 - 13);
                gg.fill(tx - 3, ty - 2, tx + tw + 3, ty + 10, 0xCC090F1E);
                gg.fill(tx - 3, ty + 9, tx + tw + 3, ty + 10, accentColor);
                gg.drawString(font, tag, tx, ty, 0xFFF8FAFC, true);
            }
        }
    }
}
