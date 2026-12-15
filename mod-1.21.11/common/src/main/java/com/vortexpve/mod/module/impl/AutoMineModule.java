package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.settings.ModeSetting;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.level.block.state.BlockState;

public class AutoMineModule extends PvEModule {
    private final ModeSetting mode = addMode("mode", "Режим", "Что именно выкапывать вокруг игрока", 0, "Руды", "Дерево", "Всё вокруг");
    private final DoubleSetting radius = addDouble("radius", "Радиус", "Дальность копания блоков вокруг вас", 3.5, 1.5, 4.5, 0.5);
    private final BoolSetting autoTool = addBool("autoTool", "Авто-инструмент", "Выбирать нужную кирку/топор автоматически", true);
    private final BoolSetting rotate = addBool("rotate", "Поворот к блоку", "Смотреть на добываемый блок", false);

    private BlockPos currentTarget = null;
    private int miningTicks = 0;

    public AutoMineModule() {
        super("auto_mine", "AutoMine (Nuker)", "Автоматически добывает руды, деревья или все блоки вокруг вас", Category.MINING);
    }

    @Override
    public String getStatusTag() {
        return mode.get();
    }

    @Override
    protected void onDisable(Minecraft mc) {
        currentTarget = null;
        miningTicks = 0;
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null || mc.screen != null) return;

        if (currentTarget != null) {
            BlockState st = mc.level.getBlockState(currentTarget);
            double distSq = currentTarget.getCenter().distanceToSqr(mc.player.getEyePosition());
            double maxR = radius.get() + 0.5;
            if (st == null || st.isAir() || distSq > maxR * maxR || miningTicks > 120) {
                if (st == null || st.isAir()) {
                    SessionStats.incMined();
                }
                currentTarget = null;
                miningTicks = 0;
            }
        }

        if (currentTarget == null) {
            currentTarget = findNextBlock(mc);
            if (currentTarget != null) {
                miningTicks = 0;
                BlockState st = mc.level.getBlockState(currentTarget);
                if (autoTool.get()) {
                    int tool = PlayerUtil.findBestToolSlot(mc.player, st);
                    if (tool != -1) PlayerUtil.selectHotbarSlot(mc, tool);
                }
                if (rotate.get()) PlayerUtil.lookAt(mc.player, currentTarget.getCenter(), 0.7f);
                mc.gameMode.startDestroyBlock(currentTarget, Direction.UP);
                mc.player.swing(InteractionHand.MAIN_HAND);
            }
            return;
        }

        BlockState st = mc.level.getBlockState(currentTarget);
        if (autoTool.get()) {
            int tool = PlayerUtil.findBestToolSlot(mc.player, st);
            if (tool != -1) PlayerUtil.selectHotbarSlot(mc, tool);
        }
        if (rotate.get()) PlayerUtil.lookAt(mc.player, currentTarget.getCenter(), 0.6f);
        mc.gameMode.continueDestroyBlock(currentTarget, Direction.UP);
        mc.player.swing(InteractionHand.MAIN_HAND);
        miningTicks++;
    }

    private BlockPos findNextBlock(Minecraft mc) {
        int r = (int) Math.ceil(radius.get());
        double maxSq = radius.get() * radius.get();
        BlockPos origin = mc.player.blockPosition();
        BlockPos best = null;
        double bestDist = Double.MAX_VALUE;
        int modeIdx = mode.getIndex();

        for (int dx = -r; dx <= r; dx++) {
            for (int dz = -r; dz <= r; dz++) {
                for (int dy = -1; dy <= r; dy++) {
                    if (modeIdx == 2 && dy < 0) continue; // Do not dig straight under feet in "All" mode
                    BlockPos pos = origin.offset(dx, dy, dz);
                    BlockState state = mc.level.getBlockState(pos);
                    if (state == null || state.isAir()) continue;
                    float hardness = state.getDestroySpeed(mc.level, pos);
                    if (hardness < 0.0f) continue; // Bedrock / unbreakable
                    String path = PlayerUtil.getBlockPath(state);
                    if (path.contains("water") || path.contains("lava") || path.equals("chest") || path.equals("spawner")) continue;

                    boolean match = switch (modeIdx) {
                        case 0 -> PlayerUtil.isOreBlock(path);
                        case 1 -> PlayerUtil.isLogBlock(path);
                        default -> hardness > 0.0f && !path.contains("torch");
                    };
                    if (!match) continue;

                    double dSq = pos.getCenter().distanceToSqr(mc.player.getEyePosition());
                    if (dSq <= maxSq && dSq < bestDist) {
                        bestDist = dSq;
                        best = pos;
                    }
                }
            }
        }
        return best;
    }
}
