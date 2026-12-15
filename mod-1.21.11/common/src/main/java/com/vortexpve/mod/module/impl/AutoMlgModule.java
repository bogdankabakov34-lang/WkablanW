package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.item.Items;
import net.minecraft.world.phys.BlockHitResult;

public class AutoMlgModule extends PvEModule {
    private boolean placedWater = false;
    private int pickupDelay = 0;
    private int waterSlot = -1;

    public AutoMlgModule() {
        super("auto_mlg", "AutoMLG (Вода)", "Автоматически выливает ведро воды под ноги при падении с высоты и собирает обратно", Category.SURVIVAL);
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null) return;

        if (placedWater) {
            if (pickupDelay > 0) {
                pickupDelay--;
                return;
            }
            if (mc.player.onGround() || mc.player.isInWater()) {
                int bucketSlot = PlayerUtil.findItemInHotbar(mc.player, s -> s.is(Items.BUCKET));
                if (bucketSlot != -1) {
                    PlayerUtil.selectHotbarSlot(mc, bucketSlot);
                    mc.player.setXRot(89.0f);
                    mc.gameMode.useItem(mc.player, InteractionHand.MAIN_HAND);
                }
                placedWater = false;
            }
            return;
        }

        if (!mc.player.onGround() && !mc.player.isInWater() && mc.player.getDeltaMovement().y < -0.58) {
            BlockPos below1 = mc.player.blockPosition().below(1);
            BlockPos below2 = mc.player.blockPosition().below(2);
            BlockPos below3 = mc.player.blockPosition().below(3);
            BlockPos landing = null;
            if (!mc.level.getBlockState(below1).isAir()) landing = below1;
            else if (!mc.level.getBlockState(below2).isAir()) landing = below2;
            else if (!mc.level.getBlockState(below3).isAir()) landing = below3;

            if (landing != null) {
                waterSlot = PlayerUtil.findItemInHotbar(mc.player, s -> s.is(Items.WATER_BUCKET));
                if (waterSlot != -1) {
                    PlayerUtil.selectHotbarSlot(mc, waterSlot);
                    mc.player.setXRot(89.5f);
                    BlockHitResult hit = new BlockHitResult(landing.above().getCenter(), Direction.UP, landing, false);
                    mc.gameMode.useItemOn(mc.player, InteractionHand.MAIN_HAND, hit);
                    mc.gameMode.useItem(mc.player, InteractionHand.MAIN_HAND);
                    placedWater = true;
                    pickupDelay = 10;
                }
            }
        }
    }
}
