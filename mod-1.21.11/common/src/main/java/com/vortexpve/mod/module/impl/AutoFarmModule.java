package com.vortexpve.mod.module.impl;

import com.vortexpve.mod.module.Category;
import com.vortexpve.mod.module.PvEModule;
import com.vortexpve.mod.settings.BoolSetting;
import com.vortexpve.mod.settings.DoubleSetting;
import com.vortexpve.mod.stats.SessionStats;
import com.vortexpve.mod.util.PlayerUtil;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.CropBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;

public class AutoFarmModule extends PvEModule {
    private final DoubleSetting radius = addDouble("radius", "Радиус фермы", "Радиус сбора и посадки культур", 4.0, 2.0, 4.5, 0.5);
    private final BoolSetting autoReplant = addBool("replant", "Авто-пересадка", "Засаживать пустую грядку семенами из хотбара", true);
    private final BoolSetting harvestCane = addBool("cane", "Тростник / Бамбук", "Срезать верхние блоки тростника, бамбука, тыкв и арбузов", true);

    private int cooldown = 0;

    public AutoFarmModule() {
        super("auto_farm", "AutoFarm", "Собирает только созревший урожай (пшеница, морковь, картошка, нарост, тростник) и сразу пересаживает", Category.FARMING);
    }

    @Override
    public String getStatusTag() {
        return radius.getFormatted() + "м";
    }

    @Override
    public void onTick(Minecraft mc) {
        if (mc.player == null || mc.level == null || mc.gameMode == null || mc.screen != null) return;
        if (cooldown > 0) {
            cooldown--;
            return;
        }

        int r = (int) Math.ceil(radius.get());
        double maxSq = radius.get() * radius.get();
        BlockPos origin = mc.player.blockPosition();

        // 1. Harvest mature crops first
        for (int dx = -r; dx <= r; dx++) {
            for (int dz = -r; dz <= r; dz++) {
                for (int dy = -1; dy <= 2; dy++) {
                    BlockPos pos = origin.offset(dx, dy, dz);
                    if (pos.getCenter().distanceToSqr(mc.player.getEyePosition()) > maxSq) continue;
                    BlockState state = mc.level.getBlockState(pos);
                    if (state == null || state.isAir()) continue;

                    boolean readyToHarvest = false;
                    if (state.getBlock() instanceof CropBlock crop && crop.isMaxAge(state)) {
                        readyToHarvest = true;
                    } else if (harvestCane.get()) {
                        String path = PlayerUtil.getBlockPath(state);
                        if (path.equals("melon") || path.equals("pumpkin")) {
                            readyToHarvest = true;
                        } else if ((path.equals("sugar_cane") || path.equals("bamboo"))
                                && PlayerUtil.getBlockPath(mc.level.getBlockState(pos.below())).equals(path)) {
                            readyToHarvest = true;
                        }
                    }

                    if (readyToHarvest) {
                        mc.gameMode.startDestroyBlock(pos, Direction.UP);
                        mc.player.swing(InteractionHand.MAIN_HAND);
                        SessionStats.incHarvested();
                        cooldown = 3;
                        return;
                    }
                }
            }
        }

        // 2. Replant empty farmland / soul sand
        if (!autoReplant.get()) return;
        int seedSlot = PlayerUtil.findItemInHotbar(mc.player, s ->
            s.is(Items.WHEAT_SEEDS) || s.is(Items.CARROT) || s.is(Items.POTATO) || s.is(Items.BEETROOT_SEEDS)
        );
        int wartSlot = PlayerUtil.findItemInHotbar(mc.player, s -> s.is(Items.NETHER_WART));
        if (seedSlot == -1 && wartSlot == -1) return;

        for (int dx = -r; dx <= r; dx++) {
            for (int dz = -r; dz <= r; dz++) {
                for (int dy = -2; dy <= 1; dy++) {
                    BlockPos soil = origin.offset(dx, dy, dz);
                    if (soil.getCenter().distanceToSqr(mc.player.getEyePosition()) > maxSq) continue;
                    BlockState soilState = mc.level.getBlockState(soil);
                    BlockState aboveState = mc.level.getBlockState(soil.above());
                    if (soilState == null || aboveState == null || !aboveState.isAir()) continue;

                    int useSlot = -1;
                    if (soilState.is(Blocks.FARMLAND) && seedSlot != -1) {
                        useSlot = seedSlot;
                    } else if (soilState.is(Blocks.SOUL_SAND) && wartSlot != -1) {
                        useSlot = wartSlot;
                    }

                    if (useSlot != -1) {
                        int prev = mc.player.getInventory().getSelectedSlot();
                        PlayerUtil.selectHotbarSlot(mc, useSlot);
                        BlockHitResult hit = new BlockHitResult(soil.above().getCenter(), Direction.UP, soil, false);
                        mc.gameMode.useItemOn(mc.player, InteractionHand.MAIN_HAND, hit);
                        mc.player.swing(InteractionHand.MAIN_HAND);
                        PlayerUtil.selectHotbarSlot(mc, prev);
                        SessionStats.incPlanted();
                        cooldown = 3;
                        return;
                    }
                }
            }
        }
    }
}
