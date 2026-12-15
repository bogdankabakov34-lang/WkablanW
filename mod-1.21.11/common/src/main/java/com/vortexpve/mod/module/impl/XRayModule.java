package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.VortexClient;
import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.util.PlayerUtil;
import com.vortexpve.mod.util.WorldProjection;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.core.BlockPos;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.effect.MobEffects;
import net.minecraft.world.level.block.state.BlockState;

import java.util.ArrayList;
import java.util.List;

/**
 * 3D Projected X-Ray Wallhack for Minecraft 1.21.11 (Forge & NeoForge).
 * Scans real world chunks around the player and renders 3D wireframe cubes + color fills + labels
 * through stone, deepslate, and walls for diamonds, ancient debris, emeralds, gold, iron, chests, and spawners.
 */
public class XRayModule extends PvEModule {
    public record XRayBlock(int x, int y, int z, String shortLabel, int edgeColor, int fillColor, int priority, double distSq) {}

    public final DoubleSetting radius = addDouble("radius", "Радиус X-Ray", "Дальность просвечивания руд и сундуков сквозь стены", 22, 10, 36, 2);
    public final BoolSetting diamonds = addBool("diamonds", "Алмазы / Незерит", "Подсвечивать алмазы, древние обломки и изумруды", true);
    public final BoolSetting goldIron = addBool("goldIron", "Золото / Железо", "Подсвечивать золотую и железную руду", true);
    public final BoolSetting redstoneLapis = addBool("redstoneLapis", "Редстоун / Лазурит / Уголь", "Подсвечивать редстоун, лазурит, кварц и уголь", false);
    public final BoolSetting chestsSpawners = addBool("chestsSpawners", "Сундуки / Спавнеры", "Подсвечивать сундуки, бочки, шалкеры и спавнеры", true);
    public final BoolSetting fillBlocks = addBool("fillBlocks", "Цветная заливка", "Полупрозрачная заливка внутри 3D-кубов руды", true);
    public final BoolSetting showLabels = addBool("showLabels", "Подписи руд", "Показывать название и дистанцию для ценных блоков", true);
    public final BoolSetting caveBright = addBool("caveBright", "Яркость пещер", "Включать ночное зрение в шахтах пока активен X-Ray", true);

    private volatile List<XRayBlock> cachedBlocks = new ArrayList<>();
    private int scanTick = 0;
    private int lastScanX = Integer.MIN_VALUE;
    private int lastScanY = Integer.MIN_VALUE;
    private int lastScanZ = Integer.MIN_VALUE;
    private int lastSettingsHash = 0;

    public XRayModule() {
        super("xray", "X-Ray", "Просвечивает 3D-кубы алмазов, незерита, руд, сундуков и спавнеров сквозь стены + яркость пещер", Category.RENDER);
    }

    @Override
    public String getStatusTag() {
        int count = cachedBlocks.size();
        return count > 0 ? (count + " бл.") : (radius.getInt() + "м");
    }

    @Override
    protected void onEnable(Minecraft mc) {
        scanTick = 0;
        lastScanX = Integer.MIN_VALUE;
    }

    @Override
    protected void onDisable(Minecraft mc) {
        cachedBlocks = new ArrayList<>();
        if (mc != null && mc.player != null) {
            FullbrightModule fb = VortexClient.getModules().get(FullbrightModule.class);
            if (fb == null || !fb.isEnabled()) {
                mc.player.removeEffect(MobEffects.NIGHT_VISION);
            }
        }
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null) return;

        if (caveBright.get()) {
            mc.player.addEffect(new MobEffectInstance(MobEffects.NIGHT_VISION, 400, 0, false, false, false));
        }

        BlockPos origin = mc.player.blockPosition();
        int ox = origin.getX();
        int oy = origin.getY();
        int oz = origin.getZ();

        int settingsHash = radius.getInt() * 31
            + (diamonds.get() ? 1 : 0)
            + (goldIron.get() ? 2 : 0)
            + (redstoneLapis.get() ? 4 : 0)
            + (chestsSpawners.get() ? 8 : 0);

        boolean movedEnough = Math.abs(ox - lastScanX) >= 2
            || Math.abs(oy - lastScanY) >= 2
            || Math.abs(oz - lastScanZ) >= 2;
        boolean settingsChanged = settingsHash != lastSettingsHash;

        scanTick++;
        if (!movedEnough && !settingsChanged && scanTick % 12 != 1) {
            return;
        }

        lastScanX = ox;
        lastScanY = oy;
        lastScanZ = oz;
        lastSettingsHash = settingsHash;

        int r = Math.max(8, Math.min(36, radius.getInt()));
        int yRange = Math.min(18, r);
        int rSq = r * r;

        boolean wantDiamonds = diamonds.get();
        boolean wantGoldIron = goldIron.get();
        boolean wantRedLapis = redstoneLapis.get();
        boolean wantChests = chestsSpawners.get();

        List<XRayBlock> found = new ArrayList<>();
        for (int dx = -r; dx <= r; dx++) {
            for (int dz = -r; dz <= r; dz++) {
                int hSq = dx * dx + dz * dz;
                if (hSq > rSq) continue;
                for (int dy = -yRange; dy <= yRange; dy++) {
                    BlockPos pos = new BlockPos(ox + dx, oy + dy, oz + dz);
                    BlockState state = mc.level.getBlockState(pos);
                    if (state == null || state.isAir()) continue;
                    String path = PlayerUtil.getBlockPath(state);
                    XRayBlock blk = classify(pos, path, hSq + dy * dy, wantDiamonds, wantGoldIron, wantRedLapis, wantChests);
                    if (blk != null) {
                        found.add(blk);
                    }
                }
            }
        }

        found.sort((a, b) -> {
            int pCmp = Integer.compare(b.priority(), a.priority());
            if (pCmp != 0) return pCmp;
            return Double.compare(a.distSq(), b.distSq());
        });

        if (found.size() > 110) {
            found = new ArrayList<>(found.subList(0, 110));
        }
        cachedBlocks = found;
    }

    public void renderWorldOverlay(GuiGraphics gg, Minecraft mc, Font font) {
        if (!isEnabled() || !WorldProjection.isFrameValid() || mc.player == null) return;
        List<XRayBlock> list = cachedBlocks;
        if (list == null || list.isEmpty()) return;

        boolean doFill = fillBlocks.get();
        boolean doLabels = showLabels.get();
        double px = mc.player.getX();
        double py = mc.player.getY();
        double pz = mc.player.getZ();

        int drawn = 0;
        int labelsDrawn = 0;
        for (XRayBlock b : list) {
            if (drawn >= 75) break;
            double[] centerProj = WorldProjection.project(b.x() + 0.5, b.y() + 0.5, b.z() + 0.5);
            if (centerProj == null) continue;
            if (centerProj[0] < -80 || centerProj[0] > WorldProjection.getScreenWidth() + 80
                || centerProj[1] < -80 || centerProj[1] > WorldProjection.getScreenHeight() + 80) {
                continue;
            }

            int fill = doFill ? b.fillColor() : 0;
            WorldProjection.drawBox3D(gg,
                b.x() + 0.02, b.y() + 0.02, b.z() + 0.02,
                b.x() + 0.98, b.y() + 0.98, b.z() + 0.98,
                b.edgeColor(), fill);
            drawn++;

            if (doLabels && labelsDrawn < 14 && b.priority() >= 82) {
                double dist = Math.sqrt(
                    (b.x() + 0.5 - px) * (b.x() + 0.5 - px)
                    + (b.y() + 0.5 - py) * (b.y() + 0.5 - py)
                    + (b.z() + 0.5 - pz) * (b.z() + 0.5 - pz));
                if (dist <= 28.0) {
                    String tag = b.shortLabel() + " " + (int) Math.round(dist) + "м";
                    int tw = font.width(tag);
                    int tx = (int) Math.round(centerProj[0] - tw * 0.5);
                    int ty = (int) Math.round(centerProj[1] - 5);
                    if (tx >= 2 && ty >= 2 && tx + tw < WorldProjection.getScreenWidth() - 2
                        && ty + 10 < WorldProjection.getScreenHeight() - 2) {
                        gg.fill(tx - 2, ty - 1, tx + tw + 2, ty + 9, 0xA8050A14);
                        gg.drawString(font, tag, tx, ty, b.edgeColor(), true);
                        labelsDrawn++;
                    }
                }
            }
        }
    }

    private static XRayBlock classify(BlockPos pos, String path, double distSq,
                                      boolean diamonds, boolean goldIron, boolean redLapis, boolean chests) {
        if (diamonds) {
            if (path.equals("ancient_debris")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Незерит", 0xFFFF5E1A, 0x44FF5E1A, 100, distSq);
            }
            if (path.contains("diamond_ore")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Алмаз", 0xFF00E5FF, 0x3D00E5FF, 96, distSq);
            }
            if (path.contains("emerald_ore")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Изумруд", 0xFF00FF88, 0x3800FF88, 92, distSq);
            }
        }
        if (chests) {
            if (path.equals("spawner") || path.equals("trial_spawner")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Спавнер", 0xFFE040FB, 0x3DE040FB, 90, distSq);
            }
            if (path.equals("chest") || path.equals("trapped_chest") || path.equals("ender_chest")
                || path.equals("barrel") || path.endsWith("shulker_box")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Сундук", 0xFFFFA726, 0x38FFA726, 84, distSq);
            }
        }
        if (goldIron) {
            if (path.contains("gold_ore")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Золото", 0xFFFFD700, 0x30FFD700, 72, distSq);
            }
            if (path.contains("iron_ore")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Железо", 0xFFE6C2A3, 0x26E6C2A3, 60, distSq);
            }
        }
        if (redLapis) {
            if (path.contains("redstone_ore")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Редстоун", 0xFFFF3B4E, 0x28FF3B4E, 52, distSq);
            }
            if (path.contains("lapis_ore")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Лазурит", 0xFF3B82F6, 0x283B82F6, 50, distSq);
            }
            if (path.contains("quartz_ore")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Кварц", 0xFFE2E8F0, 0x24E2E8F0, 45, distSq);
            }
            if (path.contains("coal_ore")) {
                return new XRayBlock(pos.getX(), pos.getY(), pos.getZ(), "Уголь", 0xFF94A3B8, 0x2294A3B8, 40, distSq);
            }
        }
        return null;
    }
}
