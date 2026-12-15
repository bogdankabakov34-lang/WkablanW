package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.CropBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

public class AutoBoneMealModule extends PvEModule {
    private final DoubleSetting radius = addDouble("radius", "Радиус", "Радиус удобрения культур и саженцев", 3.5, 2.0, 4.5, 0.5);
    private int cooldown = 0;

    public AutoBoneMealModule() {
        super("auto_bonemeal", "AutoBoneMeal", "Автоматически удобряет несозревшие культуры и саженцы костной мукой из хотбара", Category.FARMING);
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null || mc.screen != null) return;
        if (cooldown > 0) {
            cooldown--;
            return;
        }
        int bmSlot = PlayerUtil.findItemInHotbar(mc.player, s -> s.is(Items.BONE_MEAL));
        if (bmSlot == -1) return;

        int r = (int) Math.ceil(radius.get());
        double maxSq = radius.get() * radius.get();
        BlockPos origin = mc.player.blockPosition();

        for (int dx = -r; dx <= r; dx++) {
            for (int dz = -r; dz <= r; dz++) {
                for (int dy = -1; dy <= 2; dy++) {
                    BlockPos pos = origin.offset(dx, dy, dz);
                    if (pos.getCenter().distanceToSqr(mc.player.getEyePosition()) > maxSq) continue;
                    BlockState state = mc.level.getBlockState(pos);
                    if (state == null || state.isAir()) continue;
                    String path = PlayerUtil.getBlockPath(state);
                    boolean needsMeal = (state.getBlock() instanceof CropBlock crop && !crop.isMaxAge(state))
                        || path.endsWith("_sapling");
                    if (needsMeal) {
                        int prev = mc.player.getInventory().getSelectedSlot();
                        PlayerUtil.selectHotbarSlot(mc, bmSlot);
                        BlockHitResult hit = new BlockHitResult(pos.getCenter(), Direction.UP, pos, false);
                        mc.gameMode.useItemOn(mc.player, InteractionHand.MAIN_HAND, hit);
                        mc.player.swing(InteractionHand.MAIN_HAND);
                        PlayerUtil.selectHotbarSlot(mc, prev);
                        cooldown = 5;
                        return;
                    }
                }
            }
        }
    }
}
