package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.settings.ModeSetting;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;

import java.util.ArrayList;
import java.util.List;

/**
 * AutoBuild (Авто-строительство) — 6 режимов постройки:
 * Мост (Scaffold), Платформа 5x5, Стена 5x3, Дом 5x5, Башня вверх и Лестница.
 */
public class AutoBuildModule extends PvEModule {
    private final ModeSetting mode = addMode("mode", "Режим постройки", "Выберите тип авто-строительства", 0,
        "Мост (Scaffold)", "Платформа 5x5", "Стена 5x3", "Дом 5x5", "Башня вверх", "Лестница");
    private final DoubleSetting delay = addDouble("delay", "Задержка (тики)", "Пауза между установкой блоков (1 = быстро)", 2, 1, 6, 1);
    private final BoolSetting autoBlock = addBool("autoBlock", "Авто-выбор блока", "Автоматически выбирать строительные блоки из хотбара", true);
    private final BoolSetting autoRotate = addBool("autoRotate", "Авто-наведение", "Плавно поворачивать взгляд к грани устанавливаемого блока", true);
    private final BoolSetting autoStop = addBool("autoStop", "Стоп по завершении", "Выключаться после завершения структуры (Платформа/Стена/Дом/Лестница)", true);

    private final List<BlockPos> blueprint = new ArrayList<>();
    private int lastBuiltMode = -1;
    private int placedCount = 0;
    private int totalCount = 0;
    private int tickDelay = 0;

    public AutoBuildModule() {
        super("auto_build", "AutoBuild", "Авто-строительство: мост под ногами (Scaffold), платформа 5x5, стена 5x3, дом 5x5, башня вверх и лестница", Category.MINING);
    }

    @Override
    public String getStatusTag() {
        int m = mode.getIndex();
        if (m == 0) return "Мост";
        if (m == 4) return "Башня";
        if (totalCount > 0) return placedCount + "/" + totalCount;
        return mode.get();
    }

    @Override
    protected void onEnable(Minecraft mc) {
        blueprint.clear();
        lastBuiltMode = -1;
        placedCount = 0;
        totalCount = 0;
        tickDelay = 0;
        if (mc != null && mc.player != null) {
            rebuildBlueprintIfNeeded(mc);
        }
    }

    @Override
    protected void onDisable(Minecraft mc) {
        blueprint.clear();
        lastBuiltMode = -1;
        placedCount = 0;
        totalCount = 0;
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null || mc.screen != null) return;
        if (mc.player.isUsingItem()) return;

        int curMode = mode.getIndex();
        if (curMode != lastBuiltMode) {
            rebuildBlueprintIfNeeded(mc);
        }

        if (tickDelay > 0) {
            tickDelay--;
            return;
        }

        int blockSlot = selectBuildingSlot(mc);
        if (blockSlot == -1) return;

        // Mode 0: Scaffold / Bridge under feet
        if (curMode == 0) {
            BlockPos below = mc.player.blockPosition().below();
            if (isReplaceable(mc, below)) {
                if (tryPlaceBlock(mc, below, false)) {
                    placedCount++;
                    tickDelay = delay.getInt();
                    return;
                }
                // Try placing a support block slightly behind/around below so bridging over air works smoothly
                for (Direction d : new Direction[]{Direction.NORTH, Direction.SOUTH, Direction.EAST, Direction.WEST}) {
                    BlockPos adj = below.relative(d);
                    if (isReplaceable(mc, adj) && tryPlaceBlock(mc, adj, false)) {
                        placedCount++;
                        tickDelay = delay.getInt();
                        return;
                    }
                }
            }
            return;
        }

        // Mode 4: Pillar / Tower straight up
        if (curMode == 4) {
            BlockPos feet = mc.player.blockPosition();
            if (mc.player.onGround()) {
                mc.player.jumpFromGround();
                return;
            }
            BlockPos under = new BlockPos(feet.getX(), (int) Math.floor(mc.player.getY() - 0.9), feet.getZ());
            if (mc.player.getY() >= under.getY() + 0.92 && isReplaceable(mc, under)) {
                if (tryPlaceBlock(mc, under, true)) {
                    placedCount++;
                    tickDelay = Math.max(1, delay.getInt());
                }
            }
            return;
        }

        // Blueprint modes: Platform (1), Wall (2), House (3), Stairs (5)
        if (blueprint.isEmpty()) {
            rebuildBlueprintIfNeeded(mc);
            if (blueprint.isEmpty()) return;
        }

        int remaining = 0;
        int done = 0;
        BlockPos bestPos = null;
        double bestDistSq = Double.MAX_VALUE;
        Vec3 eye = mc.player.getEyePosition();

        for (BlockPos pos : blueprint) {
            if (!isReplaceable(mc, pos)) {
                done++;
                continue;
            }
            remaining++;
            if (intersectsPlayer(mc, pos)) continue;
            double dSq = pos.getCenter().distanceToSqr(eye);
            if (dSq > 20.25) continue; // 4.5 block reach
            if (findSupport(mc, pos) == null) continue;
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                bestPos = pos;
            }
        }

        placedCount = done;
        totalCount = blueprint.size();

        if (remaining == 0) {
            if (autoStop.get()) {
                PlayerUtil.notifyActionBar(mc, "§b⚡ AutoBuild §7» §aПостройка «" + mode.get() + "» завершена (" + totalCount + " бл.)!");
                setEnabled(false, mc);
            }
            return;
        }

        if (bestPos != null && tryPlaceBlock(mc, bestPos, false)) {
            placedCount++;
            tickDelay = delay.getInt();
        }
    }

    private void rebuildBlueprintIfNeeded(Minecraft mc) {
        blueprint.clear();
        placedCount = 0;
        totalCount = 0;
        int curMode = mode.getIndex();
        lastBuiltMode = curMode;
        if (mc == null || mc.player == null) return;

        BlockPos origin = mc.player.blockPosition();
        Direction facing = getHorizontalFacing(mc.player.getYRot());
        int fx = facing.getStepX();
        int fz = facing.getStepZ();
        // Right vector perpendicular to horizontal facing
        int rx = -fz;
        int rz = fx;

        if (curMode == 1) {
            // Platform 5x5 under feet
            for (int dx = -2; dx <= 2; dx++) {
                for (int dz = -2; dz <= 2; dz++) {
                    blueprint.add(origin.offset(dx, -1, dz));
                }
            }
        } else if (curMode == 2) {
            // Wall 5 wide x 3 high, 2 blocks in front of player
            for (int y = 0; y < 3; y++) {
                for (int side = -2; side <= 2; side++) {
                    blueprint.add(origin.offset(fx * 2 + rx * side, y, fz * 2 + rz * side));
                }
            }
        } else if (curMode == 3) {
            // House / Shelter 5x5x4 around player with 1x2 front doorway
            for (int y = 0; y < 3; y++) {
                for (int fwd = -2; fwd <= 2; fwd++) {
                    for (int side = -2; side <= 2; side++) {
                        boolean isBorder = Math.abs(fwd) == 2 || Math.abs(side) == 2;
                        if (!isBorder) continue;
                        // Leave a 1x2 doorway on the front wall (fwd == 2, side == 0, y == 0 or 1)
                        if (fwd == 2 && side == 0 && (y == 0 || y == 1)) continue;
                        blueprint.add(origin.offset(fx * fwd + rx * side, y, fz * fwd + rz * side));
                    }
                }
            }
            // Roof at y = 3
            for (int fwd = -2; fwd <= 2; fwd++) {
                for (int side = -2; side <= 2; side++) {
                    blueprint.add(origin.offset(fx * fwd + rx * side, 3, fz * fwd + rz * side));
                }
            }
        } else if (curMode == 5) {
            // 6-step Staircase forward & upward (2 blocks wide for easy walking)
            for (int step = 1; step <= 6; step++) {
                int y = step - 1;
                blueprint.add(origin.offset(fx * step, y, fz * step));
                blueprint.add(origin.offset(fx * step + rx, y, fz * step + rz));
                if (y > 0) {
                    // Fill support block underneath each step so placement always chains
                    blueprint.add(origin.offset(fx * step, y - 1, fz * step));
                }
            }
        }

        totalCount = blueprint.size();
    }

    private int selectBuildingSlot(Minecraft mc) {
        int cur = mc.player.getInventory().getSelectedSlot();
        if (PlayerUtil.isSolidBuildingBlock(mc.player.getInventory().getItem(cur))) {
            return cur;
        }
        if (!autoBlock.get()) return -1;
        int found = PlayerUtil.findBuildingBlockSlot(mc.player);
        if (found != -1) {
            PlayerUtil.selectHotbarSlot(mc, found);
        }
        return found;
    }

    private boolean isReplaceable(Minecraft mc, BlockPos pos) {
        BlockState state = mc.level.getBlockState(pos);
        if (state == null || state.isAir()) return true;
        String path = PlayerUtil.getBlockPath(state);
        return path.equals("water")
            || path.equals("lava")
            || path.equals("short_grass")
            || path.equals("tall_grass")
            || path.equals("fern")
            || path.equals("large_fern")
            || path.equals("snow")
            || path.equals("vine")
            || path.equals("dead_bush");
    }

    private boolean intersectsPlayer(Minecraft mc, BlockPos pos) {
        double px = mc.player.getX();
        double py = mc.player.getY();
        double pz = mc.player.getZ();
        double hw = Math.max(0.3, mc.player.getBbWidth() * 0.5);
        double h = Math.max(1.0, mc.player.getBbHeight());
        return pos.getX() + 1.0 > px - hw && pos.getX() < px + hw
            && pos.getY() + 1.0 > py && pos.getY() < py + h
            && pos.getZ() + 1.0 > pz - hw && pos.getZ() < pz + hw;
    }

    private record SupportFace(BlockPos neighbor, Direction face) {}

    private SupportFace findSupport(Minecraft mc, BlockPos target) {
        // Prefer placing on top of a block below first, then horizontal faces, then ceiling
        Direction[] order = {Direction.DOWN, Direction.NORTH, Direction.SOUTH, Direction.EAST, Direction.WEST, Direction.UP};
        for (Direction dir : order) {
            BlockPos neighbor = target.relative(dir);
            if (!isReplaceable(mc, neighbor)) {
                return new SupportFace(neighbor, dir.getOpposite());
            }
        }
        return null;
    }

    private boolean tryPlaceBlock(Minecraft mc, BlockPos target, boolean allowNearFeet) {
        if (!allowNearFeet && intersectsPlayer(mc, target)) return false;
        SupportFace sup = findSupport(mc, target);
        if (sup == null) return false;

        Vec3 hitPos = new Vec3(
            sup.neighbor().getX() + 0.5 + sup.face().getStepX() * 0.5,
            sup.neighbor().getY() + 0.5 + sup.face().getStepY() * 0.5,
            sup.neighbor().getZ() + 0.5 + sup.face().getStepZ() * 0.5
        );

        if (autoRotate.get()) {
            PlayerUtil.lookAt(mc.player, hitPos, 0.7f);
        }

        BlockHitResult hit = new BlockHitResult(hitPos, sup.face(), sup.neighbor(), false);
        mc.gameMode.useItemOn(mc.player, InteractionHand.MAIN_HAND, hit);
        mc.player.swing(InteractionHand.MAIN_HAND);
        return true;
    }

    private static Direction getHorizontalFacing(float yaw) {
        float norm = ((yaw % 360.0f) + 360.0f) % 360.0f;
        if (norm >= 45.0f && norm < 135.0f) return Direction.WEST;
        if (norm >= 135.0f && norm < 225.0f) return Direction.NORTH;
        if (norm >= 225.0f && norm < 315.0f) return Direction.EAST;
        return Direction.SOUTH;
    }
}
