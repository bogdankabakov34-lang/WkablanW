package com.vortexpve.mod.radar;

import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.level.block.state.BlockState;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

public final class OreRadarScanner {
    public record RadarBlip(int x, int y, int z, String label, int color, int priority, double distance, boolean isMob) {}

    private static List<RadarBlip> cachedOres = new ArrayList<>();
    private static List<RadarBlip> cachedMobs = new ArrayList<>();
    private static RadarBlip nearestValuableOre = null;
    private static int tickCounter = 0;

    private OreRadarScanner() {}

    public static List<RadarBlip> getOres() {
        return cachedOres;
    }

    public static List<RadarBlip> getMobs() {
        return cachedMobs;
    }

    public static RadarBlip getNearestValuableOre() {
        return nearestValuableOre;
    }

    public static void clear() {
        cachedOres = new ArrayList<>();
        cachedMobs = new ArrayList<>();
        nearestValuableOre = null;
    }

    public static void scan(Minecraft mc, int radius, boolean showPrecious, boolean showCommon, boolean showChests, boolean scanMobs) {
        if (mc == null || mc.player == null || mc.level == null) {
            clear();
            return;
        }
        tickCounter++;
        if (scanMobs) {
            List<RadarBlip> mobs = new ArrayList<>();
            double px = mc.player.getX();
            double py = mc.player.getY();
            double pz = mc.player.getZ();
            for (Entity e : mc.level.entitiesForRendering()) {
                if (PlayerUtil.isHostileMob(e)) {
                    double d = Math.sqrt(e.distanceToSqr(px, py, pz));
                    if (d <= radius + 16) {
                        mobs.add(new RadarBlip(
                            (int) Math.floor(e.getX()),
                            (int) Math.floor(e.getY()),
                            (int) Math.floor(e.getZ()),
                            e.getName().getString(),
                            0xFFFF4D6D,
                            90,
                            d,
                            true
                        ));
                    }
                }
            }
            mobs.sort(Comparator.comparingDouble(RadarBlip::distance));
            cachedMobs = mobs;
        } else {
            cachedMobs = new ArrayList<>();
        }

        if (tickCounter % 15 != 1) return;

        int r = Math.max(6, Math.min(28, radius));
        int yRange = Math.min(12, r);
        BlockPos origin = mc.player.blockPosition();
        int ox = origin.getX();
        int oy = origin.getY();
        int oz = origin.getZ();

        List<RadarBlip> found = new ArrayList<>();
        for (int dx = -r; dx <= r; dx++) {
            for (int dz = -r; dz <= r; dz++) {
                if (dx * dx + dz * dz > r * r) continue;
                for (int dy = -yRange; dy <= yRange; dy++) {
                    BlockPos pos = new BlockPos(ox + dx, oy + dy, oz + dz);
                    BlockState state = mc.level.getBlockState(pos);
                    if (state == null || state.isAir()) continue;
                    String path = PlayerUtil.getBlockPath(state);
                    RadarBlip blip = classifyBlock(pos, path, dx, dy, dz, showPrecious, showCommon, showChests);
                    if (blip != null) {
                        found.add(blip);
                    }
                }
            }
        }
        found.sort((a, b) -> {
            int pCmp = Integer.compare(b.priority(), a.priority());
            if (pCmp != 0) return pCmp;
            return Double.compare(a.distance(), b.distance());
        });
        if (found.size() > 64) {
            found = new ArrayList<>(found.subList(0, 64));
        }
        cachedOres = found;
        nearestValuableOre = found.isEmpty() ? null : found.get(0);
    }

    private static RadarBlip classifyBlock(BlockPos pos, String path, int dx, int dy, int dz, boolean precious, boolean common, boolean chests) {
        double dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (precious) {
            if (path.equals("ancient_debris")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Древние обломки", 0xFFFF6B35, 100, dist, false);
            }
            if (path.contains("diamond_ore")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Алмазная руда", 0xFF38BDF8, 95, dist, false);
            }
            if (path.contains("emerald_ore")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Изумрудная руда", 0xFF10B981, 90, dist, false);
            }
        }
        if (chests) {
            if (path.equals("spawner") || path.equals("trial_spawner")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Спавнер", 0xFFD946EF, 88, dist, false);
            }
            if (path.equals("chest") || path.equals("trapped_chest") || path.equals("ender_chest") || path.equals("barrel")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Сундук", 0xFFF59E0B, 82, dist, false);
            }
        }
        if (common) {
            if (path.contains("gold_ore")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Золотая руда", 0xFFFACC15, 70, dist, false);
            }
            if (path.contains("iron_ore")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Железная руда", 0xFFD6B89C, 55, dist, false);
            }
            if (path.contains("lapis_ore")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Лазурит", 0xFF3B82F6, 50, dist, false);
            }
            if (path.contains("redstone_ore")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Редстоун", 0xFFEF4444, 48, dist, false);
            }
            if (path.contains("quartz_ore")) {
                return new RadarBlip(pos.getX(), pos.getY(), pos.getZ(), "Кварц", 0xFFE2E8F0, 42, dist, false);
            }
        }
        return null;
    }
}
