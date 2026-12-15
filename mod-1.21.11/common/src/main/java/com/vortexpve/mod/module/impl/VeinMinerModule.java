package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;

import java.util.ArrayDeque;
import java.util.HashSet;
import java.util.Queue;
import java.util.Set;

public class VeinMinerModule extends PvEModule {
    private final DoubleSetting maxReach = addDouble("reach", "Дальность жилы", "Радиус авто-докапывания соседней руды", 4.2, 2.0, 4.5, 0.5);

    private BlockPos watchedPos = null;
    private String watchedOrePath = null;
    private final Queue<BlockPos> veinQueue = new ArrayDeque<>();
    private BlockPos activeTarget = null;
    private int ticksOnTarget = 0;

    public VeinMinerModule() {
        super("vein_miner", "VeinMiner (Жилы)", "Ломаете 1 блок руды — мод сам докапывает всю соседнюю жилу вокруг", Category.MINING);
    }

    @Override
    public String getStatusTag() {
        return veinQueue.isEmpty() && activeTarget == null ? "" : "ЖИЛА:" + (veinQueue.size() + (activeTarget != null ? 1 : 0));
    }

    @Override
    protected void onDisable(Minecraft mc) {
        watchedPos = null;
        watchedOrePath = null;
        veinQueue.clear();
        activeTarget = null;
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null || mc.screen != null) return;

        // Track what ore block the player is manually breaking
        if (mc.gameMode.isDestroying() && mc.hitResult != null && mc.hitResult.getType() == HitResult.Type.BLOCK) {
            BlockPos pos = ((BlockHitResult) mc.hitResult).getBlockPos();
            BlockState st = mc.level.getBlockState(pos);
            String path = PlayerUtil.getBlockPath(st);
            if (PlayerUtil.isOreBlock(path)) {
                watchedPos = pos;
                watchedOrePath = path;
            }
        }

        // Did the watched ore block just finish breaking? Queue its connected neighbors!
        if (watchedPos != null && watchedOrePath != null) {
            BlockState st = mc.level.getBlockState(watchedPos);
            if (st == null || st.isAir()) {
                enqueueVein(mc, watchedPos, watchedOrePath);
                watchedPos = null;
                watchedOrePath = null;
            }
        }

        if (activeTarget != null) {
            BlockState st = mc.level.getBlockState(activeTarget);
            double maxSq = maxReach.get() * maxReach.get();
            if (st == null || st.isAir() || activeTarget.getCenter().distanceToSqr(mc.player.getEyePosition()) > maxSq || ticksOnTarget > 100) {
                if (st == null || st.isAir()) SessionStats.incMined();
                activeTarget = null;
                ticksOnTarget = 0;
            } else {
                int tool = PlayerUtil.findBestToolSlot(mc.player, st);
                if (tool != -1) PlayerUtil.selectHotbarSlot(mc, tool);
                mc.gameMode.continueDestroyBlock(activeTarget, Direction.UP);
                mc.player.swing(InteractionHand.MAIN_HAND);
                ticksOnTarget++;
                return;
            }
        }

        while (!veinQueue.isEmpty()) {
            BlockPos next = veinQueue.poll();
            BlockState st = mc.level.getBlockState(next);
            if (st == null || st.isAir()) continue;
            if (next.getCenter().distanceToSqr(mc.player.getEyePosition()) > maxReach.get() * maxReach.get()) continue;
            activeTarget = next;
            ticksOnTarget = 0;
            int tool = PlayerUtil.findBestToolSlot(mc.player, st);
            if (tool != -1) PlayerUtil.selectHotbarSlot(mc, tool);
            mc.gameMode.startDestroyBlock(activeTarget, Direction.UP);
            mc.player.swing(InteractionHand.MAIN_HAND);
            break;
        }
    }

    private void enqueueVein(Minecraft mc, BlockPos seed, String orePath) {
        Set<BlockPos> visited = new HashSet<>();
        Queue<BlockPos> bfs = new ArrayDeque<>();
        bfs.add(seed);
        visited.add(seed);
        double maxSq = maxReach.get() * maxReach.get();

        while (!bfs.isEmpty() && veinQueue.size() < 24) {
            BlockPos cur = bfs.poll();
            for (int dx = -1; dx <= 1; dx++) {
                for (int dy = -1; dy <= 1; dy++) {
                    for (int dz = -1; dz <= 1; dz++) {
                        if (dx == 0 && dy == 0 && dz == 0) continue;
                        BlockPos nb = cur.offset(dx, dy, dz);
                        if (visited.contains(nb)) continue;
                        visited.add(nb);
                        if (nb.getCenter().distanceToSqr(mc.player.getEyePosition()) > maxSq) continue;
                        BlockState st = mc.level.getBlockState(nb);
                        if (st != null && orePath.equals(PlayerUtil.getBlockPath(st))) {
                            veinQueue.add(nb);
                            bfs.add(nb);
                        }
                    }
                }
            }
        }
    }
}
