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
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

public class AutoTorchModule extends PvEModule {
    private final DoubleSetting minLight = addDouble("minLight", "Порог света", "Ставить факел, если освещение <= этого значения", 3, 0, 10, 1);
    private int cooldown = 0;

    public AutoTorchModule() {
        super("auto_torch", "AutoTorch", "Автоматически ставит факел под ноги в тёмных пещерах и шахтах", Category.MINING);
    }

    @Override
    public String getStatusTag() {
        return "Свет<=" + minLight.getInt();
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null || mc.screen != null) return;
        if (cooldown > 0) {
            cooldown--;
            return;
        }
        BlockPos feet = mc.player.blockPosition();
        BlockPos below = feet.below();
        int light = mc.level.getMaxLocalRawBrightness(feet);
        if (light > minLight.getInt()) return;

        BlockState feetState = mc.level.getBlockState(feet);
        BlockState belowState = mc.level.getBlockState(below);
        if (feetState == null || !feetState.isAir() || belowState == null || belowState.isAir()) return;

        int torchSlot = PlayerUtil.findItemInHotbar(mc.player, s -> s.is(Items.TORCH));
        if (torchSlot == -1) return;

        int prev = mc.player.getInventory().getSelectedSlot();
        PlayerUtil.selectHotbarSlot(mc, torchSlot);
        BlockHitResult hit = new BlockHitResult(below.above().getCenter(), Direction.UP, below, false);
        mc.gameMode.useItemOn(mc.player, InteractionHand.MAIN_HAND, hit);
        mc.player.swing(InteractionHand.MAIN_HAND);
        PlayerUtil.selectHotbarSlot(mc, prev);
        SessionStats.incTorch();
        cooldown = 25;
    }
}
